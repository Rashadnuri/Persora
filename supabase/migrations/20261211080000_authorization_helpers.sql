-- Presora migration 0800_authorization_helpers — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 944-1042).
-- 11. Authorization helpers (SECURITY DEFINER, private schema)
-- -----------------------------------------------------------------------------
create or replace function private.is_platform_admin(p_roles public.platform_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and (p_roles is null or pa.role = any(p_roles))
  )
$$;

create or replace function private.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
  )
$$;

-- Non-classroom-scoped permission. p_branch NULL => only org-wide assignments qualify.
-- Write permissions are denied while the organization is suspended/archived.
create or replace function private.has_perm(p_org uuid, p_perm text, p_branch uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_members m
    join public.organizations o   on o.id = m.organization_id
    join public.member_roles r    on r.member_id = m.id
    join public.roles ro          on ro.key = r.role and not ro.classroom_scoped
    join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (r.branch_id is null or r.branch_id = p_branch)
      and (o.status in ('pending_verification','active') or p_perm like '%.read')
  )
$$;

-- Classroom-scoped roles (teacher/assistant) get the permission only in assigned classrooms.
create or replace function private.has_classroom_perm(p_classroom uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.classrooms c
    where c.id = p_classroom
      and (
        private.has_perm(c.organization_id, p_perm, c.branch_id)
        or exists (
          select 1
          from public.classroom_staff cs
          join public.organization_members m on m.id = cs.member_id and m.status = 'active'
          join public.organizations o on o.id = m.organization_id
          join public.member_roles r on r.member_id = m.id
          join public.roles ro on ro.key = r.role and ro.classroom_scoped
          join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
          where cs.classroom_id = c.id and m.user_id = (select auth.uid())
            and (o.status in ('pending_verification','active') or p_perm like '%.read')
        )
      )
  )
$$;

create or replace function private.has_child_perm(p_child uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.children ch
    where ch.id = p_child
      and (
        private.has_perm(ch.organization_id, p_perm, ch.branch_id)
        or exists (
          select 1 from public.enrollments e
          where e.child_id = ch.id and e.status in ('pending','active','paused')
            and private.has_classroom_perm(e.classroom_id, p_perm)
        )
      )
  )
$$;

-- Guardian capability on a child: 'view' | 'reports' | 'finance' | 'message' | 'manage_guardians'
create or replace function private.guardian_can(p_child uuid, p_cap text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.child_guardians cg
    join public.guardians g on g.id = cg.guardian_id
    where cg.child_id = p_child and cg.is_active
      and g.user_id = (select auth.uid())
      and case p_cap
            when 'view'             then true
            when 'reports'          then cg.can_view_reports
            when 'finance'          then cg.can_view_finance
            when 'message'          then cg.can_message
            when 'manage_guardians' then cg.can_manage_guardians
            else false
          end
  )
$$;


-- -----------------------------------------------------------------------------
