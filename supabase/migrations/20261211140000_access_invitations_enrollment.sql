-- =============================================================================
-- Presora 1400 — organization registration, role assignment (no escalation),
-- staff/teacher/guardian invitations, enrollment, platform administration.
-- Roles are never taken from the client: every RPC derives the caller from auth.uid()
-- and checks permissions in the database.
-- =============================================================================

alter table public.invitations add column teacher_id uuid;
alter table public.invitations add foreign key (teacher_id) references public.teachers(id) on delete cascade;
alter table public.invitations add column revoked_by uuid references public.profiles(id);
alter table public.invitations add constraint teacher_invite_role
  check (teacher_id is null or (kind = 'staff' and role in ('teacher','assistant')));
create unique index invitations_one_pending on public.invitations (organization_id, kind, lower(email::text))
  where status = 'pending' and email is not null;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function private.caller_verified() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = (select auth.uid())
                 and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null))
$$;

create or replace function private.role_rank(p_role public.org_role) returns int
language sql immutable as $$
  select case p_role when 'owner' then 50 when 'admin' then 40 when 'branch_manager' then 30
                     when 'admissions' then 20 when 'accountant' then 20 else 10 end
$$;

-- Highest rank the caller holds in p_org that covers p_branch (org-wide roles cover every branch).
create or replace function private.caller_rank(p_org uuid, p_branch uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(private.role_rank(r.role)), 0)
  from public.organization_members m
  join public.member_roles r on r.member_id = m.id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
    and (r.branch_id is null or r.branch_id = p_branch)
$$;

-- May the caller grant p_role at p_branch? Needs staff.manage at that scope and a strictly higher
-- rank; only an owner may grant owner; branch-scoped callers cannot grant organization-wide roles.
create or replace function private.can_grant(p_org uuid, p_role public.org_role, p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_perm(p_org, 'staff.manage', p_branch)
     and (p_branch is not null or private.has_perm(p_org, 'staff.manage', null))
     and case when p_role = 'owner' then private.caller_rank(p_org, null) = 50
              else private.caller_rank(p_org, p_branch) > private.role_rank(p_role) end
$$;

create or replace function private.audit(p_org uuid, p_action text, p_type text, p_id text, p_after jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_user_id, organization_id, action, entity_type, entity_id, after, request_id)
  values ((select auth.uid()), p_org, p_action, p_type, p_id, p_after,
          current_setting('request.headers', true)::jsonb->>'x-request-id')
$$;

-- -----------------------------------------------------------------------------
-- Organization registration (kindergarten sign-up)
-- -----------------------------------------------------------------------------
create or replace function public.create_organization(p_slug text, p_display_name text, p_branch_name text,
                                                      p_city_id int default null, p_district_id int default null)
returns public.organizations language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v public.organizations; v_branch uuid; v_member uuid;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'BH_UNAUTHENTICATED'; end if;
  if not private.caller_verified() then raise exception using errcode = '42501', message = 'BH_EMAIL_NOT_VERIFIED'; end if;
  if (select count(*) from public.organizations where created_by = v_uid and status = 'pending_verification') >= 3 then
    raise exception using errcode = 'P0001', message = 'BH_TOO_MANY_PENDING_ORGANIZATIONS';
  end if;
  insert into public.organizations (slug, display_name, created_by) values (lower(p_slug), p_display_name, v_uid)
  returning * into v;
  insert into public.branches (organization_id, name, city_id, district_id)
  values (v.id, p_branch_name, p_city_id, p_district_id) returning id into v_branch;
  insert into public.organization_members (organization_id, user_id) values (v.id, v_uid) returning id into v_member;
  insert into public.member_roles (member_id, organization_id, role, created_by) values (v_member, v.id, 'owner', v_uid);
  if exists (select 1 from public.plans where code = 'trial') then
    insert into public.organization_subscriptions (organization_id, plan_code, status, current_period_start, current_period_end)
    values (v.id, 'trial', 'trialing', current_date, current_date + 30);
  end if;
  perform private.audit(v.id, 'organization.create', 'organizations', v.id::text, jsonb_build_object('slug', v.slug));
  return v;
exception when unique_violation then
  raise exception using errcode = 'P0001', message = 'BH_SLUG_TAKEN';
end $$;

-- -----------------------------------------------------------------------------
-- Roles
-- -----------------------------------------------------------------------------
create or replace function public.assign_role(p_member uuid, p_role public.org_role, p_branch uuid default null)
returns public.member_roles language plpgsql security definer set search_path = '' as $$
declare m public.organization_members; r public.member_roles;
begin
  select * into m from public.organization_members where id = p_member;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if m.user_id = (select auth.uid()) then raise exception using errcode = '42501', message = 'BH_SELF_ROLE_CHANGE'; end if;
  if not private.can_grant(m.organization_id, p_role, p_branch) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  insert into public.member_roles (member_id, organization_id, role, branch_id, created_by)
  values (m.id, m.organization_id, p_role, p_branch, (select auth.uid()))
  on conflict (member_id, role, branch_id) do update set role = excluded.role
  returning * into r;
  perform private.audit(m.organization_id, 'role.assign', 'member_roles', r.id::text,
                        jsonb_build_object('member', m.id, 'role', p_role, 'branch', p_branch));
  return r;
end $$;

create or replace function public.revoke_role(p_member_role uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.member_roles; m public.organization_members;
begin
  select * into r from public.member_roles where id = p_member_role for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  select * into m from public.organization_members where id = r.member_id;
  if m.user_id = (select auth.uid()) then raise exception using errcode = '42501', message = 'BH_SELF_ROLE_CHANGE'; end if;
  if not private.can_grant(r.organization_id, r.role, r.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if r.role = 'owner' and (select count(*) from public.member_roles x join public.organization_members mm on mm.id = x.member_id
                           where x.organization_id = r.organization_id and x.role = 'owner' and mm.status = 'active') <= 1 then
    raise exception using errcode = 'P0001', message = 'BH_LAST_OWNER';
  end if;
  delete from public.member_roles where id = r.id;
  perform private.audit(r.organization_id, 'role.revoke', 'member_roles', r.id::text,
                        jsonb_build_object('member', r.member_id, 'role', r.role, 'branch', r.branch_id));
end $$;

create or replace function public.remove_member(p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.organization_members; v_top public.org_role;
begin
  select * into m from public.organization_members where id = p_member for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if m.user_id = (select auth.uid()) then raise exception using errcode = '42501', message = 'BH_SELF_ROLE_CHANGE'; end if;
  select role into v_top from public.member_roles where member_id = m.id
   order by private.role_rank(role) desc limit 1;
  if v_top is not null and not private.can_grant(m.organization_id, v_top, null) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v_top is null and not private.has_perm(m.organization_id, 'staff.manage') then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  update public.organization_members set status = 'removed' where id = m.id;
  delete from public.member_roles where member_id = m.id;
  update public.teachers set member_id = null where member_id = m.id;
  perform private.audit(m.organization_id, 'member.remove', 'organization_members', m.id::text, null);
end $$;

-- -----------------------------------------------------------------------------
-- Invitations (staff, teacher = staff invite linked to a teacher record, guardian)
-- The raw token is returned once; only its SHA-256 is stored.
-- -----------------------------------------------------------------------------
create or replace function public.create_invitation(
  p_org uuid, p_kind public.invitation_kind, p_email text, p_phone text default null,
  p_role public.org_role default null, p_branch uuid default null,
  p_guardian uuid default null, p_teacher uuid default null)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_id uuid; v_exp timestamptz;
begin
  if p_kind = 'staff' then
    if p_role is null or not private.can_grant(p_org, p_role, p_branch) then
      raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
    end if;
    if p_teacher is not null and not exists (select 1 from public.teachers t where t.id = p_teacher
                                             and t.organization_id = p_org and t.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
    end if;
  else
    if p_guardian is null or not exists (select 1 from public.guardians g where g.id = p_guardian
                                         and g.organization_id = p_org and g.deleted_at is null) then
      raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
    end if;
    if not private.has_perm(p_org, 'guardian.manage', p_branch) then
      raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
    end if;
    if exists (select 1 from public.guardians g where g.id = p_guardian and g.user_id is not null) then
      raise exception using errcode = 'P0001', message = 'BH_GUARDIAN_ALREADY_LINKED';
    end if;
  end if;
  -- a fresh invitation replaces an earlier pending one for the same address
  update public.invitations set status = 'revoked', revoked_by = (select auth.uid())
   where organization_id = p_org and kind = p_kind and status = 'pending'
     and lower(email::text) = lower(p_email);
  insert into public.invitations (organization_id, kind, email, phone, role, branch_id, guardian_id, teacher_id,
                                  token_hash, invited_by)
  values (p_org, p_kind, nullif(lower(p_email), ''), p_phone, case when p_kind = 'staff' then p_role end, p_branch,
          p_guardian, p_teacher, sha256(convert_to(v_token, 'UTF8')), (select auth.uid()))
  returning id, invitations.expires_at into v_id, v_exp;
  perform private.audit(p_org, 'invitation.create', 'invitations', v_id::text,
                        jsonb_build_object('kind', p_kind, 'role', p_role, 'branch', p_branch));
  return query select v_id, v_token, v_exp;
end $$;

create or replace function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i public.invitations;
begin
  select * into i from public.invitations where id = p_invitation for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not (private.has_perm(i.organization_id, 'staff.manage', i.branch_id)
          or (i.kind = 'guardian' and private.has_perm(i.organization_id, 'guardian.manage', i.branch_id))) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if i.status <> 'pending' then raise exception using errcode = 'P0001', message = 'BH_INVITATION_NOT_PENDING'; end if;
  update public.invitations set status = 'revoked', revoked_by = (select auth.uid()) where id = i.id;
  perform private.audit(i.organization_id, 'invitation.revoke', 'invitations', i.id::text, null);
end $$;

create or replace function public.accept_invitation(p_token text)
returns table (organization_id uuid, kind public.invitation_kind)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare v_uid uuid := (select auth.uid()); i public.invitations; u auth.users; v_member uuid;
begin
  if v_uid is null then raise exception using errcode = '42501', message = 'BH_UNAUTHENTICATED'; end if;
  select * into i from public.invitations where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) for update;
  if not found then raise exception using errcode = 'P0001', message = 'BH_INVITATION_INVALID'; end if;
  if i.status = 'pending' and i.expires_at < now() then
    update public.invitations set status = 'expired' where id = i.id;
    raise exception using errcode = 'P0001', message = 'BH_INVITATION_EXPIRED';
  end if;
  if i.status <> 'pending' then raise exception using errcode = 'P0001', message = 'BH_INVITATION_INVALID'; end if;
  select * into u from auth.users where id = v_uid;
  -- the invitation is bound to an address the caller has verified
  if not ((i.email is not null and u.email_confirmed_at is not null and lower(u.email) = lower(i.email::text))
          or (i.phone is not null and u.phone_confirmed_at is not null and u.phone = i.phone)) then
    raise exception using errcode = '42501', message = 'BH_INVITATION_ADDRESS_MISMATCH';
  end if;

  if i.kind = 'staff' then
    insert into public.organization_members (organization_id, user_id, status)
    values (i.organization_id, v_uid, 'active')
    on conflict (organization_id, user_id) do update set status = 'active'
    returning id into v_member;
    insert into public.member_roles (member_id, organization_id, role, branch_id, created_by)
    values (v_member, i.organization_id, i.role, i.branch_id, i.invited_by)
    on conflict (member_id, role, branch_id) do nothing;
    if i.teacher_id is not null then
      update public.teachers set member_id = v_member where id = i.teacher_id and member_id is null;
    end if;
  else
    update public.guardians set user_id = v_uid where id = i.guardian_id and (user_id is null or user_id = v_uid);
    if not found then raise exception using errcode = 'P0001', message = 'BH_GUARDIAN_ALREADY_LINKED'; end if;
  end if;
  update public.invitations set status = 'accepted', accepted_by = v_uid, accepted_at = now() where id = i.id;
  perform private.audit(i.organization_id, 'invitation.accept', 'invitations', i.id::text,
                        jsonb_build_object('kind', i.kind, 'role', i.role));
  return query select i.organization_id, i.kind;
end $$;

-- -----------------------------------------------------------------------------
-- Enrollment
-- -----------------------------------------------------------------------------
create or replace function public.enroll_child(p_child uuid, p_classroom uuid, p_fee_plan uuid, p_starts_on date)
returns public.enrollments language plpgsql security definer set search_path = '' as $$
declare ch public.children; c public.classrooms; v public.enrollments; v_taken int;
begin
  select * into ch from public.children where id = p_child and deleted_at is null;
  select * into c from public.classrooms where id = p_classroom and deleted_at is null for update;
  if ch.id is null or c.id is null or ch.organization_id <> c.organization_id then
    raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
  end if;
  if not private.has_perm(ch.organization_id, 'enrollment.manage', c.branch_id) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_fee_plan is not null and not exists (select 1 from public.fee_plans f where f.id = p_fee_plan
       and f.organization_id = ch.organization_id and f.is_active and f.deleted_at is null) then
    raise exception using errcode = 'P0001', message = 'BH_FEE_PLAN_INVALID';
  end if;
  select count(*) into v_taken from public.enrollments
   where classroom_id = c.id and status in ('active','pending') and (ends_on is null or ends_on >= p_starts_on);
  if v_taken >= c.capacity then raise exception using errcode = 'P0001', message = 'BH_CLASSROOM_FULL'; end if;
  insert into public.enrollments (organization_id, branch_id, child_id, classroom_id, fee_plan_id, status, starts_on)
  values (ch.organization_id, c.branch_id, ch.id, c.id, p_fee_plan,
          (case when p_starts_on <= current_date then 'active' else 'pending' end)::public.enrollment_status, p_starts_on)
  returning * into v;
  update public.children set status = 'active' where id = ch.id and status = 'applicant';
  return v;
exception when exclusion_violation then
  raise exception using errcode = 'P0001', message = 'BH_ENROLLMENT_OVERLAP';
end $$;

-- -----------------------------------------------------------------------------
-- Platform administration (separate privilege; never implied by tenant roles)
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_organization_status(p_org uuid, p_status public.org_status, p_reason text)
returns public.organizations language plpgsql security definer set search_path = '' as $$
declare v public.organizations;
begin
  if not private.is_platform_admin(array['super_admin']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_status = 'suspended' and coalesce(length(trim(p_reason)), 0) < 5 then
    raise exception using errcode = 'P0001', message = 'BH_REASON_REQUIRED';
  end if;
  update public.organizations set status = p_status,
         suspended_reason = case when p_status = 'suspended' then p_reason end,
         verified_at = case when p_status = 'active' and verified_at is null then now() else verified_at end,
         verification_status = case when p_status = 'active' then 'approved' else verification_status end
   where id = p_org returning * into v;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  perform private.audit(p_org, 'admin.organization.status', 'organizations', p_org::text,
                        jsonb_build_object('status', p_status, 'reason', p_reason));
  return v;
end $$;

create or replace function public.admin_moderate_listing(p_listing uuid, p_status public.listing_status, p_note text)
returns public.listings language plpgsql security definer set search_path = '' as $$
declare v public.listings;
begin
  if not private.is_platform_admin(array['super_admin','moderator']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_status not in ('published','rejected','unpublished') then
    raise exception using errcode = 'P0001', message = 'BH_STATUS_INVALID';
  end if;
  if p_status = 'published' and not exists (select 1 from public.listings l join public.organizations o on o.id = l.organization_id
                                             where l.id = p_listing and o.status = 'active') then
    raise exception using errcode = 'P0001', message = 'BH_ORGANIZATION_NOT_VERIFIED';
  end if;
  update public.listings set status = p_status,
         published_at = case when p_status = 'published' then now() else published_at end
   where id = p_listing returning * into v;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  perform private.audit(v.organization_id, 'admin.listing.moderate', 'listings', v.id::text,
                        jsonb_build_object('status', p_status, 'note', p_note));
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on function private.caller_verified(), private.role_rank(public.org_role), private.caller_rank(uuid, uuid),
  private.can_grant(uuid, public.org_role, uuid), private.audit(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.create_organization(text, text, text, int, int), public.assign_role(uuid, public.org_role, uuid),
  public.revoke_role(uuid), public.remove_member(uuid),
  public.create_invitation(uuid, public.invitation_kind, text, text, public.org_role, uuid, uuid, uuid),
  public.revoke_invitation(uuid), public.accept_invitation(text), public.enroll_child(uuid, uuid, uuid, date),
  public.admin_set_organization_status(uuid, public.org_status, text),
  public.admin_moderate_listing(uuid, public.listing_status, text) from public, anon;
grant execute on function public.create_organization(text, text, text, int, int), public.assign_role(uuid, public.org_role, uuid),
  public.revoke_role(uuid), public.remove_member(uuid),
  public.create_invitation(uuid, public.invitation_kind, text, text, public.org_role, uuid, uuid, uuid),
  public.revoke_invitation(uuid), public.accept_invitation(text), public.enroll_child(uuid, uuid, uuid, date),
  public.admin_set_organization_status(uuid, public.org_status, text),
  public.admin_moderate_listing(uuid, public.listing_status, text) to authenticated;

-- Direct writes to membership tables are closed: changes go through the RPCs above.
drop policy members_manage on public.organization_members;
revoke insert, update, delete on public.organization_members, public.member_roles, public.invitations from anon, authenticated;
