-- =============================================================================
-- Presora 2300 — end-to-end workflows.
--
--  1. Public visibility: only ACTIVE + APPROVED organizations appear publicly (listings, programs,
--     media, reviews, teachers, branch contact data). Suspension hides them immediately.
--  2. Marketplace: availability level, inquiries / enrollment applications / visit requests
--     (anonymous or signed-in), verified reviews + moderation.
--  3. Enrollment application decision: approve = child + guardian (linked to the applying parent)
--     + child_guardians + enrollment (capacity checked) in ONE transaction.
--  4. Messaging, announcements, daily-report publishing, check-in/out.
--  5. Notifications (in-app + e-mail outbox) from database triggers, respecting guardian
--     capabilities and the user's preferences; payment-due reminders.
--  6. Organization verification queue, document storage, platform administration RPCs,
--     analytics and audit-log access for platform admins.
--  7. Guardians can read their provider's organization and their child's classroom name.
-- =============================================================================

-- ---------------------------------------------------------------- 1. public visibility
create or replace function private.org_is_public(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o
                 where o.id = p_org and o.status = 'active' and o.verification_status = 'approved')
$$;
grant execute on function private.org_is_public(uuid) to anon, authenticated, service_role;

drop policy listings_public_read on public.listings;
create policy listings_public_read on public.listings for select to anon, authenticated
  using (status = 'published' and (select private.org_is_public(organization_id)));

drop policy listing_programs_public on public.listing_programs;
create policy listing_programs_public on public.listing_programs for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_programs.listing_id and l.status = 'published')
         and (select private.org_is_public(organization_id)));

drop policy listing_media_public on public.listing_media;
create policy listing_media_public on public.listing_media for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_media.listing_id and l.status = 'published')
         and (select private.org_is_public(organization_id)));

drop policy reviews_public on public.reviews;
create policy reviews_public on public.reviews for select to anon, authenticated
  using (status = 'published' and (select private.org_is_public(organization_id)));

-- organizations create their listing as a draft (publishing stays with moderation)
create policy listings_org_insert on public.listings for insert to authenticated
  with check ((select private.has_perm(organization_id, 'listing.manage', branch_id)) and status = 'draft');

create or replace view public.v_public_teachers with (security_barrier = true) as
select t.id, l.slug as listing_slug, t.full_name, t.position, t.bio, t.qualifications
from public.teachers t
join public.listings l on l.branch_id = t.branch_id and l.status = 'published'
where t.deleted_at is null and t.employment_status = 'active' and t.public_profile_consent_at is not null
  and private.org_is_public(t.organization_id);
revoke all on public.v_public_teachers from public, anon, authenticated;
grant select on public.v_public_teachers to anon, authenticated;

-- Branch contact data for public listings only (no internal fields).
create view public.v_public_branches with (security_barrier = true) as
select b.id, b.organization_id, l.slug as listing_slug, b.name, b.address_line, b.city_id, b.district_id,
       b.phone, b.email::text as email, b.opening_hours, b.latitude, b.longitude
from public.branches b
join public.listings l on l.branch_id = b.id and l.status = 'published'
where b.is_active and private.org_is_public(b.organization_id);
revoke all on public.v_public_branches from public, anon, authenticated;
grant select on public.v_public_branches to anon, authenticated;

-- Availability from live capacity (aggregate only), unless the organization overrides it.
create or replace function public.listing_availability(p_listing uuid) returns public.availability_level
language sql stable security definer set search_path = '' as $$
  with l as (select * from public.listings where id = p_listing and status = 'published'
             and private.org_is_public(organization_id)),
  cap as (
    select coalesce(sum(c.capacity), 0) as capacity,
           coalesce(sum((select count(*) from public.enrollments e
                         where e.classroom_id = c.id and e.status in ('pending','active','paused'))), 0) as taken
    from public.classrooms c, l
    where c.branch_id = l.branch_id and c.is_active and c.deleted_at is null)
  select case
    when not exists (select 1 from l) then null
    when (select availability_override from l) is not null then (select availability_override from l)
    when (select capacity from cap) = 0 then 'not_stated'::public.availability_level
    when (select capacity - taken from cap) <= 0 then 'waitlist'
    when (select capacity - taken from cap) <= 3 then 'limited'
    else 'available' end
$$;
grant execute on function public.listing_availability(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 7. guardian read access
create policy org_guardian_read on public.organizations for select to authenticated
  using (exists (select 1 from public.child_guardians cg join public.guardians g on g.id = cg.guardian_id
                 where cg.organization_id = organizations.id and cg.is_active and g.user_id = (select auth.uid())));
create policy classrooms_guardian_read on public.classrooms for select to authenticated
  using (exists (select 1 from public.enrollments e
                 where e.classroom_id = classrooms.id and e.status in ('pending','active','paused')
                   and (select private.guardian_can(e.child_id, 'view'))));
create policy branches_guardian_read on public.branches for select to authenticated
  using (exists (select 1 from public.child_guardians cg join public.guardians g on g.id = cg.guardian_id
                 join public.children ch on ch.id = cg.child_id
                 where ch.branch_id = branches.id and cg.is_active and g.user_id = (select auth.uid())));

-- ---------------------------------------------------------------- 5. notifications core
create or replace function private.notify(p_user uuid, p_org uuid, p_category text, p_title_key text,
                                          p_params jsonb, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  -- in-app is on unless the user switched it off for this category
  if coalesce((select enabled from public.notification_preferences
               where user_id = p_user and category = p_category and channel = 'in_app'), true) then
    insert into public.notifications (user_id, organization_id, category, title_key, params, link)
    values (p_user, p_org, p_category, p_title_key, coalesce(p_params, '{}'::jsonb), p_link);
  end if;
  -- e-mail only when the user opted in; delivered by the outbox worker
  if coalesce((select enabled from public.notification_preferences
               where user_id = p_user and category = p_category and channel = 'email'), false) then
    insert into public.notification_outbox (event_type, organization_id, recipient_user_id, channel, payload, idempotency_key)
    values (p_title_key, p_org, p_user, 'email', coalesce(p_params, '{}'::jsonb) || jsonb_build_object('link', p_link),
            p_title_key || ':' || p_user || ':' || md5(coalesce(p_params, '{}'::jsonb)::text || clock_timestamp()::text))
    on conflict (idempotency_key) do nothing;
  end if;
end $$;

-- Guardians of a child holding a capability (view / reports / finance / message) who want notifications.
create or replace function private.child_guardian_users(p_child uuid, p_cap text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct g.user_id
  from public.child_guardians cg join public.guardians g on g.id = cg.guardian_id
  where cg.child_id = p_child and cg.is_active and cg.receives_notifications and g.user_id is not null
    and g.deleted_at is null
    and case p_cap when 'view' then true when 'reports' then cg.can_view_reports
                   when 'finance' then cg.can_view_finance when 'message' then cg.can_message else false end
$$;

-- Active staff holding an org-level permission (for staff-facing notifications).
create or replace function private.org_users_with_perm(p_org uuid, p_perm text, p_branch uuid default null)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct m.user_id
  from public.organization_members m
  join public.member_roles r on r.member_id = m.id
  join public.roles ro on ro.key = r.role and not ro.classroom_scoped
  join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
  where m.organization_id = p_org and m.status = 'active' and (r.branch_id is null or r.branch_id = p_branch)
$$;

-- attendance: check-in / check-out
create or replace function private.on_attendance_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if new.check_in_at is not null and (tg_op = 'INSERT' or old.check_in_at is null) then
    for u in select private.child_guardian_users(new.child_id, 'view') loop
      perform private.notify(u, new.organization_id, 'attendance', 'attendance.checked_in',
        jsonb_build_object('child_id', new.child_id, 'at', new.check_in_at), '/valideyn/usaq/' || new.child_id || '/davamiyyet');
    end loop;
  end if;
  if new.check_out_at is not null and (tg_op = 'INSERT' or old.check_out_at is null) then
    for u in select private.child_guardian_users(new.child_id, 'view') loop
      perform private.notify(u, new.organization_id, 'attendance', 'attendance.checked_out',
        jsonb_build_object('child_id', new.child_id, 'at', new.check_out_at), '/valideyn/usaq/' || new.child_id || '/davamiyyet');
    end loop;
  end if;
  return null;
end $$;
create trigger attendance_notify after insert or update of check_in_at, check_out_at on public.attendance_records
  for each row execute function private.on_attendance_notify();

-- daily reports: published_at/author stamped; guardians notified once on publish
create or replace function private.stamp_daily_report() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
  end if;
  if tg_op = 'INSERT' and new.author_id is null then new.author_id := (select auth.uid()); end if;
  new.updated_at := now();
  return new;
end $$;
create trigger stamp_daily_report before insert or update on public.daily_reports
  for each row execute function private.stamp_daily_report();

create or replace function private.on_daily_report_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    for u in select private.child_guardian_users(new.child_id, 'reports') loop
      perform private.notify(u, new.organization_id, 'daily_report', 'daily_report.published',
        jsonb_build_object('child_id', new.child_id, 'date', new.date), '/valideyn/usaq/' || new.child_id || '/gundelik');
    end loop;
  end if;
  return null;
end $$;
create trigger daily_report_notify after insert or update of status on public.daily_reports
  for each row execute function private.on_daily_report_notify();

-- invoices issued
create or replace function private.on_invoice_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if new.status = 'issued' and old.status = 'draft' then
    for u in select private.child_guardian_users(new.child_id, 'finance') loop
      perform private.notify(u, new.organization_id, 'finance', 'invoice.issued',
        jsonb_build_object('invoice_id', new.id, 'number', new.number, 'total_minor', new.total_minor,
                           'currency', new.currency, 'due_date', new.due_date),
        '/valideyn/usaq/' || new.child_id || '/maliyye');
    end loop;
  end if;
  return null;
end $$;
create trigger invoice_notify after update of status on public.invoices
  for each row execute function private.on_invoice_notify();

-- payments confirmed (recorded by staff or a confirmed guardian report)
create or replace function private.on_payment_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    for u in
      select private.child_guardian_users(new.child_id, 'finance') where new.child_id is not null
      union
      select g.user_id from public.guardians g where g.id = new.payer_guardian_id and g.user_id is not null
    loop
      perform private.notify(u, new.organization_id, 'finance', 'payment.confirmed',
        jsonb_build_object('payment_id', new.id, 'amount_minor', new.amount_minor, 'currency', new.currency,
                           'receipt_number', new.receipt_number),
        case when new.child_id is not null then '/valideyn/usaq/' || new.child_id || '/maliyye' else '/valideyn' end);
    end loop;
  end if;
  return null;
end $$;
create trigger payment_notify after insert or update of status on public.payments
  for each row execute function private.on_payment_notify();

-- payment deadline approaching (run daily by pg_cron / scheduler; idempotent per invoice)
create or replace function public.queue_payment_reminders(p_org uuid default null, p_days int default 3)
returns int language plpgsql security definer set search_path = '' as $$
declare inv record; u uuid; n int := 0;
begin
  if p_days not between 1 and 14 then raise exception using errcode = 'P0001', message = 'BH_RANGE_INVALID'; end if;
  if coalesce(current_setting('role', true), '') <> 'service_role' then
    if p_org is null or not private.has_perm(p_org, 'finance.invoice.issue') then
      raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
    end if;
  end if;
  for inv in
    select i.* from public.invoices i
    where i.status = 'issued' and i.balance_minor > 0 and (p_org is null or i.organization_id = p_org)
      and i.due_date between private.branch_today(i.branch_id) and private.branch_today(i.branch_id) + p_days
  loop
    for u in select private.child_guardian_users(inv.child_id, 'finance') loop
      if not exists (select 1 from public.notifications x where x.user_id = u and x.category = 'finance'
                       and x.title_key = 'invoice.due_soon' and x.params->>'invoice_id' = inv.id::text) then
        perform private.notify(u, inv.organization_id, 'finance', 'invoice.due_soon',
          jsonb_build_object('invoice_id', inv.id, 'number', inv.number, 'balance_minor', inv.balance_minor,
                             'currency', inv.currency, 'due_date', inv.due_date),
          '/valideyn/usaq/' || inv.child_id || '/maliyye');
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.queue_payment_reminders(uuid, int) from public, anon;
grant execute on function public.queue_payment_reminders(uuid, int) to authenticated, service_role;

-- ---------------------------------------------------------------- 2. inquiries / applications / visits
alter table public.inquiries
  add column kind text not null default 'inquiry' check (kind in ('inquiry','application','visit')),
  add column child_last_name text check (child_last_name is null or length(child_last_name) <= 80),
  add column decision_note text,
  add column decided_at timestamptz,
  add column enrollment_id uuid references public.enrollments(id);

create or replace function public.submit_inquiry(
  p_listing uuid, p_kind text, p_contact_name text, p_contact_phone text, p_contact_email text,
  p_child_first_name text, p_child_last_name text, p_child_birth_date date, p_desired_start date,
  p_message text, p_consent boolean, p_slots tstzrange[] default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.listings; v_id uuid; u uuid; s tstzrange;
begin
  select * into l from public.listings where id = p_listing and status = 'published';
  if l.id is null or not private.org_is_public(l.organization_id) then
    raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
  end if;
  if p_kind not in ('inquiry','application','visit') then raise exception using errcode = 'P0001', message = 'BH_VALIDATION'; end if;
  if not coalesce(p_consent, false) then
    raise exception using errcode = 'P0001', message = 'BH_CONSENT_REQUIRED';
  end if;
  if coalesce(length(trim(p_contact_name)), 0) < 2 or coalesce(p_contact_phone, '') !~ '^\+?[0-9 ()-]{7,20}$' then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'contact name and phone number required';
  end if;
  if p_kind = 'application' then
    -- an application creates a child record on approval: it must come from a signed-in parent
    if (select auth.uid()) is null then raise exception using errcode = '42501', message = 'BH_UNAUTHENTICATED'; end if;
    if p_child_first_name is null or p_child_last_name is null or p_child_birth_date is null
       or p_child_birth_date > current_date or p_child_birth_date < current_date - interval '8 years' then
      raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'child name and a plausible birth date required';
    end if;
  end if;
  if p_kind = 'visit' then
    if p_slots is null or cardinality(p_slots) not between 1 and 3 then
      raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = '1 to 3 preferred visit slots';
    end if;
    foreach s in array p_slots loop
      if lower(s) < now() or upper(s) - lower(s) > interval '3 hours' then
        raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'visit slots must be in the future and at most 3 hours';
      end if;
    end loop;
  end if;

  insert into public.inquiries (organization_id, branch_id, listing_id, parent_user_id, contact_name, contact_phone,
                                contact_email, child_first_name, child_last_name, child_birth_date, desired_start,
                                message, status, consent_share_at, source, kind)
  values (l.organization_id, l.branch_id, l.id, (select auth.uid()), trim(p_contact_name), p_contact_phone,
          nullif(lower(trim(p_contact_email)), ''), p_child_first_name, p_child_last_name, p_child_birth_date,
          p_desired_start, left(p_message, 2000), 'new', now(), 'marketplace', p_kind)
  returning id into v_id;

  if p_kind = 'visit' then
    insert into public.visit_requests (organization_id, branch_id, inquiry_id, preferred_slots, status)
    values (l.organization_id, l.branch_id, v_id, p_slots, 'requested');
  end if;

  for u in select private.org_users_with_perm(l.organization_id, 'enrollment.manage', l.branch_id) loop
    perform private.notify(u, l.organization_id, 'enrollment', 'inquiry.received',
      jsonb_build_object('inquiry_id', v_id, 'kind', p_kind, 'listing', l.name), '/app/' || l.organization_id || '/muracietler');
  end loop;
  return v_id;
end $$;
revoke all on function public.submit_inquiry(uuid, text, text, text, text, text, text, date, date, text, boolean, tstzrange[]) from public;
grant execute on function public.submit_inquiry(uuid, text, text, text, text, text, text, date, date, text, boolean, tstzrange[]) to anon, authenticated;

-- staff move an inquiry/application through its pipeline (not 'enrolled': use approve_application)
create or replace function public.set_inquiry_status(p_inquiry uuid, p_status public.inquiry_status, p_note text default null)
returns public.inquiries language plpgsql security definer set search_path = '' as $$
declare v public.inquiries;
begin
  select * into v from public.inquiries where id = p_inquiry for update;
  if v.id is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not private.has_perm(v.organization_id, 'enrollment.manage', v.branch_id) then
    if not private.is_org_member(v.organization_id) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_status = 'enrolled' then raise exception using errcode = 'P0001', message = 'BH_STATUS_INVALID'; end if;
  if v.status in ('enrolled','closed_lost') then raise exception using errcode = 'P0001', message = 'BH_INQUIRY_CLOSED'; end if;
  update public.inquiries set status = p_status, decision_note = coalesce(p_note, decision_note),
         decided_at = case when p_status in ('offered','waitlisted','closed_lost') then now() else decided_at end,
         updated_at = now()
   where id = p_inquiry returning * into v;
  perform private.audit(v.organization_id, 'inquiry.status', 'inquiries', v.id::text, jsonb_build_object('status', p_status, 'note', p_note));
  return v;
end $$;

create or replace function private.on_inquiry_status_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.parent_user_id is not null then
    perform private.notify(new.parent_user_id, new.organization_id, 'enrollment', 'application.status',
      jsonb_build_object('inquiry_id', new.id, 'status', new.status, 'kind', new.kind, 'note', new.decision_note),
      '/valideyn/muracietler');
  end if;
  return null;
end $$;
create trigger inquiry_status_notify after update of status on public.inquiries
  for each row execute function private.on_inquiry_status_notify();

-- 3. approve an application: child + guardian + link + enrollment, atomically
create or replace function public.approve_application(p_inquiry uuid, p_classroom uuid, p_fee_plan uuid,
                                                      p_starts_on date, p_relationship text default 'parent')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.inquiries; c public.classrooms; v_child uuid; v_guardian uuid; e public.enrollments;
begin
  select * into v from public.inquiries where id = p_inquiry for update;
  if v.id is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if not (private.has_perm(v.organization_id, 'enrollment.manage', v.branch_id)
          and private.has_perm(v.organization_id, 'child.manage', v.branch_id)
          and private.has_perm(v.organization_id, 'guardian.manage', v.branch_id)) then
    if not private.is_org_member(v.organization_id) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v.kind <> 'application' or v.parent_user_id is null then
    raise exception using errcode = 'P0001', message = 'BH_NOT_AN_APPLICATION';
  end if;
  if v.status in ('enrolled','closed_lost') then raise exception using errcode = 'P0001', message = 'BH_INQUIRY_CLOSED'; end if;
  select * into c from public.classrooms where id = p_classroom and deleted_at is null;
  if c.id is null or c.organization_id <> v.organization_id then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;

  insert into public.children (organization_id, branch_id, first_name, last_name, birth_date, status, source_inquiry_id)
  values (v.organization_id, c.branch_id, v.child_first_name, v.child_last_name, v.child_birth_date, 'applicant', v.id)
  returning id into v_child;

  select id into v_guardian from public.guardians
   where organization_id = v.organization_id and user_id = v.parent_user_id and deleted_at is null limit 1;
  if v_guardian is null then
    insert into public.guardians (organization_id, user_id, full_name, phone, email)
    values (v.organization_id, v.parent_user_id, v.contact_name, v.contact_phone, v.contact_email)
    returning id into v_guardian;
  end if;
  insert into public.child_guardians (child_id, guardian_id, organization_id, relationship, is_primary, is_legal_guardian,
                                      can_pickup, can_view_reports, can_view_finance, can_message, can_manage_guardians)
  values (v_child, v_guardian, v.organization_id, coalesce(nullif(trim(p_relationship), ''), 'parent'), true, true,
          true, true, true, true, true);

  e := public.enroll_child(v_child, p_classroom, p_fee_plan, p_starts_on);   -- capacity + overlap checks

  update public.inquiries set status = 'enrolled', decided_at = now(), enrollment_id = e.id, updated_at = now()
   where id = v.id;
  perform private.audit(v.organization_id, 'application.approved', 'inquiries', v.id::text,
    jsonb_build_object('child_id', v_child, 'guardian_id', v_guardian, 'enrollment_id', e.id, 'classroom_id', p_classroom));
  return v_child;
end $$;

revoke all on function public.set_inquiry_status(uuid, public.inquiry_status, text),
  public.approve_application(uuid, uuid, uuid, date, text) from public, anon;
grant execute on function public.set_inquiry_status(uuid, public.inquiry_status, text),
  public.approve_application(uuid, uuid, uuid, date, text) to authenticated;

-- ---------------------------------------------------------------- reviews (verified only)
create or replace function private.recompute_listing_rating(p_listing uuid) returns void
language sql security definer set search_path = '' as $$
  update public.listings set
    rating_avg = (select round(avg(rating)::numeric, 2) from public.reviews where listing_id = p_listing and status = 'published'),
    rating_count = (select count(*) from public.reviews where listing_id = p_listing and status = 'published')
  where id = p_listing
$$;

create or replace function public.submit_review(p_listing uuid, p_rating int, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.listings; v_enrollment uuid; v_id uuid;
begin
  if (select auth.uid()) is null then raise exception using errcode = '42501', message = 'BH_UNAUTHENTICATED'; end if;
  select * into l from public.listings where id = p_listing and status = 'published';
  if l.id is null or not private.org_is_public(l.organization_id) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if p_rating not between 1 and 5 or coalesce(length(trim(p_body)), 0) not between 20 and 3000 then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'rating 1-5 and 20-3000 characters';
  end if;
  -- verified: the author is a linked guardian of a child with a real enrollment at this organization
  select e.id into v_enrollment
  from public.enrollments e
  join public.child_guardians cg on cg.child_id = e.child_id and cg.is_active
  join public.guardians g on g.id = cg.guardian_id and g.user_id = (select auth.uid())
  where e.organization_id = l.organization_id and e.status in ('active','paused','ended')
  order by e.starts_on desc limit 1;
  if v_enrollment is null then raise exception using errcode = '42501', message = 'BH_REVIEW_NOT_VERIFIED'; end if;
  insert into public.reviews (organization_id, listing_id, author_user_id, verified_enrollment_id, rating, body, status)
  values (l.organization_id, l.id, (select auth.uid()), v_enrollment, p_rating, trim(p_body), 'pending')
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.moderate_review(p_review uuid, p_status public.review_status, p_note text default null)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare v public.reviews;
begin
  if not private.is_platform_admin(array['super_admin','moderator']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_status not in ('published','rejected','hidden') then raise exception using errcode = 'P0001', message = 'BH_STATUS_INVALID'; end if;
  update public.reviews set status = p_status, moderation_note = p_note, moderated_by = (select auth.uid())
   where id = p_review returning * into v;
  if v.id is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  perform private.recompute_listing_rating(v.listing_id);
  perform private.audit(v.organization_id, 'admin.review.moderate', 'reviews', v.id::text, jsonb_build_object('status', p_status, 'note', p_note));
  if p_status = 'published' then
    perform private.notify(v.author_user_id, v.organization_id, 'reviews', 'review.published', jsonb_build_object('review_id', v.id), '/valideyn');
  end if;
  return v;
end $$;

create or replace function public.respond_review(p_review uuid, p_response text)
returns public.reviews language plpgsql security definer set search_path = '' as $$
declare v public.reviews;
begin
  select * into v from public.reviews where id = p_review;
  if v.id is null or not private.has_perm(v.organization_id, 'review.respond') then
    raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
  end if;
  update public.reviews set org_response = left(trim(p_response), 2000), org_response_at = now()
   where id = p_review returning * into v;
  return v;
end $$;
revoke all on function public.submit_review(uuid, int, text), public.moderate_review(uuid, public.review_status, text),
  public.respond_review(uuid, text) from public, anon;
grant execute on function public.submit_review(uuid, int, text), public.moderate_review(uuid, public.review_status, text),
  public.respond_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 4. messaging
create or replace function public.start_conversation(p_child uuid, p_subject text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare ch public.children; v_conv uuid; v_me uuid := (select auth.uid()); v_staff boolean; v_guardian boolean;
begin
  select * into ch from public.children where id = p_child and deleted_at is null;
  if ch.id is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  v_guardian := private.guardian_can(p_child, 'message');
  v_staff := private.has_child_perm(p_child, 'message.staff');
  if not (v_guardian or v_staff) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if coalesce(length(trim(p_body)), 0) not between 1 and 4000 or coalesce(length(trim(p_subject)), 0) not between 2 and 200 then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION';
  end if;

  insert into public.conversations (organization_id, branch_id, child_id, subject, created_by, last_message_at)
  values (ch.organization_id, ch.branch_id, ch.id, trim(p_subject), v_me, now()) returning id into v_conv;

  -- guardians who may message about this child
  insert into public.conversation_participants (conversation_id, user_id, side)
  select v_conv, u, 'guardian' from private.child_guardian_users(p_child, 'message') u
  on conflict do nothing;
  -- staff of the child's current classroom(s)
  insert into public.conversation_participants (conversation_id, user_id, side)
  select distinct v_conv, m.user_id, 'staff'
  from public.enrollments e
  join public.classroom_staff cs on cs.classroom_id = e.classroom_id
  join public.organization_members m on m.id = cs.member_id and m.status = 'active'
  where e.child_id = p_child and e.status in ('active','paused')
  on conflict do nothing;
  -- the author always participates
  insert into public.conversation_participants (conversation_id, user_id, side)
  values (v_conv, v_me, case when v_staff then 'staff' else 'guardian' end)
  on conflict do nothing;

  insert into public.messages (conversation_id, organization_id, sender_id, body)
  values (v_conv, ch.organization_id, v_me, trim(p_body));
  return v_conv;
end $$;
revoke all on function public.start_conversation(uuid, text, text) from public, anon;
grant execute on function public.start_conversation(uuid, text, text) to authenticated;

create or replace function private.on_message_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record; v_child uuid; v_subject text;
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id
  returning child_id, subject into v_child, v_subject;
  update public.conversation_participants set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  for p in select user_id, side from public.conversation_participants
           where conversation_id = new.conversation_id and user_id <> new.sender_id and not muted loop
    perform private.notify(p.user_id, new.organization_id, 'messages', 'message.received',
      jsonb_build_object('conversation_id', new.conversation_id, 'subject', v_subject),
      case when p.side = 'guardian' then '/valideyn/mesajlar/' || new.conversation_id
           else '/app/' || new.organization_id || '/mesajlar/' || new.conversation_id end);
  end loop;
  return null;
end $$;
create trigger message_notify after insert on public.messages for each row execute function private.on_message_notify();

create policy conv_parts_self_update on public.conversation_participants for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- announcements: stamp + notify guardians in scope when published
create or replace function private.stamp_announcement() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then new.published_at := now(); end if;
  if tg_op = 'INSERT' and new.author_id is null then new.author_id := (select auth.uid()); end if;
  return new;
end $$;
create trigger stamp_announcement before insert or update on public.announcements
  for each row execute function private.stamp_announcement();

create or replace function private.on_announcement_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    for u in
      select distinct gu
      from public.enrollments e
      join public.children ch on ch.id = e.child_id
      cross join lateral private.child_guardian_users(e.child_id, 'view') gu
      where e.organization_id = new.organization_id and e.status in ('active','paused')
        and (new.branch_id is null or ch.branch_id = new.branch_id)
        and (new.classroom_id is null or e.classroom_id = new.classroom_id)
    loop
      perform private.notify(u, new.organization_id, 'announcements', 'announcement.published',
        jsonb_build_object('announcement_id', new.id, 'title', new.title, 'urgent', new.is_urgent), '/valideyn/elanlar');
    end loop;
  end if;
  return null;
end $$;
create trigger announcement_notify after insert or update of status on public.announcements
  for each row execute function private.on_announcement_notify();

-- ---------------------------------------------------------------- 6. verification + platform admin
create or replace function public.submit_verification(p_org uuid, p_checklist jsonb, p_documents text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; u uuid; d text;
begin
  if not private.has_perm(p_org, 'org.settings.manage') then raise exception using errcode = '42501', message = 'BH_FORBIDDEN'; end if;
  if exists (select 1 from public.verification_requests where organization_id = p_org and status = 'submitted') then
    raise exception using errcode = 'P0001', message = 'BH_VERIFICATION_PENDING';
  end if;
  foreach d in array coalesce(p_documents, '{}') loop
    if split_part(d, '/', 1) <> p_org::text then raise exception using errcode = 'P0001', message = 'BH_VALIDATION'; end if;
  end loop;
  insert into public.verification_requests (organization_id, submitted_by, checklist, document_paths, status)
  values (p_org, (select auth.uid()), coalesce(p_checklist, '{}'::jsonb), coalesce(p_documents, '{}'), 'submitted')
  returning id into v_id;
  update public.organizations set verification_status = 'submitted' where id = p_org and verification_status <> 'approved';
  perform private.audit(p_org, 'verification.submitted', 'verification_requests', v_id::text, jsonb_build_object('documents', cardinality(coalesce(p_documents, '{}'))));
  for u in select pa.user_id from public.platform_admins pa where pa.role in ('super_admin','moderator') loop
    perform private.notify(u, p_org, 'platform', 'verification.submitted', jsonb_build_object('request_id', v_id), '/admin/yoxlama');
  end loop;
  return v_id;
end $$;

create or replace function public.admin_decide_verification(p_request uuid, p_decision public.verification_status, p_note text)
returns public.verification_requests language plpgsql security definer set search_path = '' as $$
declare v public.verification_requests; u uuid;
begin
  if not private.is_platform_admin(array['super_admin']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_decision not in ('approved','rejected') then raise exception using errcode = 'P0001', message = 'BH_STATUS_INVALID'; end if;
  if p_decision = 'rejected' and coalesce(length(trim(p_note)), 0) < 5 then
    raise exception using errcode = 'P0001', message = 'BH_REASON_REQUIRED';
  end if;
  update public.verification_requests set status = p_decision, reviewer_id = (select auth.uid()), decision_note = p_note, decided_at = now()
   where id = p_request and status = 'submitted' returning * into v;
  if v.id is null then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  if p_decision = 'approved' then
    update public.organizations set verification_status = 'approved', verified_at = now(),
           status = case when status = 'pending_verification' then 'active' else status end
     where id = v.organization_id;
    -- listings the organization submitted for review go live with the approval
    update public.listings set status = 'published', published_at = now()
     where organization_id = v.organization_id and status = 'pending_review';
  else
    update public.organizations set verification_status = 'rejected' where id = v.organization_id;
  end if;
  perform private.audit(v.organization_id, 'admin.verification.' || p_decision, 'verification_requests', v.id::text,
                        jsonb_build_object('note', p_note));
  for u in select private.org_users_with_perm(v.organization_id, 'org.settings.manage') loop
    perform private.notify(u, v.organization_id, 'platform', 'verification.' || p_decision, jsonb_build_object('note', p_note),
                           '/app/' || v.organization_id || '/ayarlar');
  end loop;
  return v;
end $$;

create or replace function public.admin_set_subscription(p_org uuid, p_plan text, p_status public.subscription_status,
                                                         p_period_end date, p_notes text)
returns public.organization_subscriptions language plpgsql security definer set search_path = '' as $$
declare v public.organization_subscriptions;
begin
  if not private.is_platform_admin(array['super_admin']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if not exists (select 1 from public.plans where code = p_plan) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  -- history is kept: the live subscription is closed and a new row opened
  update public.organization_subscriptions set status = 'cancelled', current_period_end = least(coalesce(current_period_end, current_date), current_date)
   where organization_id = p_org and status in ('trialing','active','past_due');
  insert into public.organization_subscriptions (organization_id, plan_code, status, current_period_start, current_period_end, notes)
  values (p_org, p_plan, p_status, current_date, p_period_end, p_notes) returning * into v;
  perform private.audit(p_org, 'admin.subscription.set', 'organization_subscriptions', v.id::text,
                        jsonb_build_object('plan', p_plan, 'status', p_status, 'period_end', p_period_end));
  return v;
end $$;

create or replace function public.admin_set_ticket_status(p_kind text, p_id uuid, p_status public.ticket_status)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin(array['super_admin','moderator','support']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_kind = 'report' then
    update public.content_reports set status = p_status,
           resolved_by = case when p_status in ('resolved','closed') then (select auth.uid()) end where id = p_id;
  elsif p_kind = 'ticket' then
    update public.support_tickets set status = p_status, assigned_to = coalesce(assigned_to, (select auth.uid())), updated_at = now()
     where id = p_id;
  else
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION';
  end if;
  if not found then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  perform private.audit(null, 'admin.' || p_kind || '.status', p_kind, p_id::text, jsonb_build_object('status', p_status));
end $$;

create or replace function public.admin_set_platform_role(p_user uuid, p_role public.platform_role)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin(array['super_admin']::public.platform_role[]) then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if p_user = (select auth.uid()) then raise exception using errcode = '42501', message = 'BH_SELF_ROLE_CHANGE'; end if;
  if p_role is null then
    delete from public.platform_admins where user_id = p_user;
  else
    insert into public.platform_admins (user_id, role, created_by) values (p_user, p_role, (select auth.uid()))
    on conflict (user_id) do update set role = excluded.role;
  end if;
  perform private.audit(null, 'admin.platform_role', 'platform_admins', p_user::text, jsonb_build_object('role', p_role));
end $$;

create or replace function public.admin_platform_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception using errcode = '42501', message = 'BH_FORBIDDEN'; end if;
  return jsonb_build_object(
    'organizations', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                      from (select status::text, count(*) n from public.organizations where not is_demo group by status) s),
    'organizations_demo', (select count(*) from public.organizations where is_demo),
    'verification_pending', (select count(*) from public.verification_requests where status = 'submitted'),
    'listings_published', (select count(*) from public.listings where status = 'published'),
    'users', (select count(*) from public.profiles),
    'children_active', (select count(*) from public.children where status = 'active' and deleted_at is null),
    'enrollments_active', (select count(*) from public.enrollments where status = 'active'),
    'inquiries_30d', (select count(*) from public.inquiries where created_at > now() - interval '30 days'),
    'reviews_pending', (select count(*) from public.reviews where status = 'pending'),
    'reports_open', (select count(*) from public.content_reports where status in ('open','pending')),
    'tickets_open', (select count(*) from public.support_tickets where status in ('open','pending')),
    'generated_at', now());
end $$;

create policy audit_platform_admin on public.audit_log for select to authenticated
  using ((select private.is_platform_admin(array['super_admin','support']::public.platform_role[])));
create policy members_platform_admin_roles on public.member_roles for select to authenticated
  using ((select private.is_platform_admin()));
create policy listings_platform_admin on public.listings for select to authenticated
  using ((select private.is_platform_admin()));
create policy inquiries_platform_admin on public.inquiries for select to authenticated
  using ((select private.is_platform_admin(array['super_admin','support']::public.platform_role[])));

revoke all on function public.submit_verification(uuid, jsonb, text[]),
  public.admin_decide_verification(uuid, public.verification_status, text),
  public.admin_set_subscription(uuid, text, public.subscription_status, date, text),
  public.admin_set_ticket_status(text, uuid, public.ticket_status),
  public.admin_set_platform_role(uuid, public.platform_role),
  public.admin_platform_stats() from public, anon;
grant execute on function public.submit_verification(uuid, jsonb, text[]),
  public.admin_decide_verification(uuid, public.verification_status, text),
  public.admin_set_subscription(uuid, text, public.subscription_status, date, text),
  public.admin_set_ticket_status(text, uuid, public.ticket_status),
  public.admin_set_platform_role(uuid, public.platform_role),
  public.admin_platform_stats() to authenticated;

-- ---------------------------------------------------------------- organization dashboard stats (live)
create or replace function public.org_dashboard_stats(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date; r jsonb;
begin
  if not private.is_org_member(p_org) then raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND'; end if;
  v_today := private.org_today(p_org);
  r := jsonb_build_object('today', v_today);
  if private.has_perm(p_org, 'child.read') then
    r := r || jsonb_build_object(
      'children_active', (select count(*) from public.children where organization_id = p_org and status = 'active' and deleted_at is null),
      'capacity', (select coalesce(sum(capacity), 0) from public.classrooms where organization_id = p_org and is_active and deleted_at is null),
      'enrolled', (select count(*) from public.enrollments where organization_id = p_org and status in ('active','paused')));
  end if;
  if private.has_perm(p_org, 'attendance.read') then
    r := r || jsonb_build_object(
      'attendance_today', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                           from (select status::text, count(*) n from public.attendance_records
                                 where organization_id = p_org and date = v_today group by status) s),
      'attendance_rate_30d', (select round(100.0 * count(*) filter (where status in ('present','late')) / nullif(count(*), 0), 1)
                              from public.attendance_records where organization_id = p_org and date > v_today - 30));
  end if;
  if private.has_perm(p_org, 'finance.read') then
    r := r || jsonb_build_object(
      'outstanding_minor', (select coalesce(sum(balance_minor), 0) from public.invoices where organization_id = p_org and status = 'issued'),
      'overdue_minor', (select coalesce(sum(balance_minor), 0) from public.invoices
                        where organization_id = p_org and status = 'issued' and balance_minor > 0 and due_date < v_today),
      'collected_30d_minor', (select coalesce(sum(amount_minor), 0) from public.payments
                              where organization_id = p_org and status = 'confirmed' and paid_on > v_today - 30),
      'pending_confirmation', (select count(*) from public.payments where organization_id = p_org and status = 'pending_confirmation'));
  end if;
  if private.has_perm(p_org, 'enrollment.read') then
    r := r || jsonb_build_object(
      'inquiries_open', (select count(*) from public.inquiries where organization_id = p_org and status not in ('enrolled','closed_lost')));
  end if;
  return r;
end $$;
revoke all on function public.org_dashboard_stats(uuid) from public, anon;
grant execute on function public.org_dashboard_stats(uuid) to authenticated;

-- ---------------------------------------------------------------- verification documents bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('verification-documents', 'verification-documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;

create or replace function private.storage_allowed_v2(p_bucket text, p_name text, p_action text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare f text[] := storage.foldername(p_name); v_org uuid := private.try_uuid(f[1]);
begin
  if p_bucket = 'verification-documents' then
    if v_org is null or (select auth.uid()) is null or array_length(f, 1) <> 1
       or storage.filename(p_name) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' then
      return false;
    end if;
    if p_action = 'delete' then return false; end if;
    if p_action = 'write' then return private.has_perm(v_org, 'org.settings.manage'); end if;
    return private.has_perm(v_org, 'org.settings.manage')
        or private.is_platform_admin(array['super_admin','moderator']::public.platform_role[]);
  end if;
  return private.storage_allowed(p_bucket, p_name, p_action);
end $$;

create or replace function public.can_access_object(p_bucket text, p_name text, p_action text default 'read')
returns boolean language sql stable security definer set search_path = '' as $$
  select p_action in ('read','write','delete') and private.storage_allowed_v2(p_bucket, p_name, p_action)
$$;

do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
                                                and policyname like 'app_files_%' loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;
create policy app_files_read on storage.objects for select to authenticated
  using (bucket_id <> 'listing-media' and (select private.storage_allowed_v2(bucket_id, name, 'read')));
create policy app_files_insert on storage.objects for insert to authenticated
  with check ((select private.storage_allowed_v2(bucket_id, name, 'write')));
create policy app_files_update on storage.objects for update to authenticated
  using ((select private.storage_allowed_v2(bucket_id, name, 'write')))
  with check ((select private.storage_allowed_v2(bucket_id, name, 'write')));
create policy app_files_delete on storage.objects for delete to authenticated
  using ((select private.storage_allowed_v2(bucket_id, name, 'delete')));

-- ---------------------------------------------------------------- realtime (Supabase only)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.notifications, public.messages';
  end if;
end $$;
