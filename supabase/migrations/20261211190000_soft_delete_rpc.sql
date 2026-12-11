-- =============================================================================
-- Presora 1900 — soft deletion through one audited RPC.
--
-- The restrictive `not_deleted` SELECT policies (1300) hide archived rows from API clients.
-- PostgreSQL also applies SELECT policies to the new row of an UPDATE, so a client UPDATE that
-- sets deleted_at is always refused. Archiving therefore goes through this function, which
-- re-checks exactly the permission the table's own write policy requires, records an audit
-- entry, and never touches other columns. Rows are kept for history, finance and audit links.
-- =============================================================================
create or replace function public.soft_delete_record(p_table text, p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_branch uuid; v_classroom uuid; v_deleted timestamptz; v_ok boolean;
  -- table => permission its write policy requires, and the scope it is checked at
  v_perm text := case p_table
    when 'teachers'         then 'staff.manage'
    when 'subjects'         then 'curriculum.manage'
    when 'lesson_schedules' then 'curriculum.manage'
    when 'lessons'          then 'lesson.write'
    when 'guardians'        then 'guardian.manage'
    when 'classrooms'       then 'classroom.manage'
    when 'announcements'    then 'announcement.manage'
    when 'fee_plans'        then 'finance.settings.manage'
    when 'discounts'        then 'finance.settings.manage'
    when 'children'         then 'child.manage'
  end;
  v_has_branch boolean := p_table in ('teachers','lesson_schedules','classrooms','announcements','children');
begin
  if v_perm is null then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'table does not support archiving';
  end if;
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;

  execute format('select organization_id, %s, %s, deleted_at from public.%I where id = $1 for update',
                 case when v_has_branch then 'branch_id' else 'null::uuid' end,
                 case when p_table = 'lessons' then 'classroom_id' else 'null::uuid' end,
                 p_table)
    into v_org, v_branch, v_classroom, v_deleted using p_id;

  if v_org is null then
    raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
  end if;
  v_ok := case when p_table = 'lessons' then private.has_classroom_perm(v_classroom, v_perm)
               else private.has_perm(v_org, v_perm, v_branch) end;
  if not v_ok then
    -- indistinguishable from a missing row for callers outside the tenant (no IDOR oracle)
    if not private.is_org_member(v_org) then
      raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND';
    end if;
    raise exception using errcode = '42501', message = 'BH_FORBIDDEN';
  end if;
  if v_deleted is not null then
    return;   -- idempotent
  end if;

  execute format('update public.%I set deleted_at = now() where id = $1', p_table) using p_id;
  perform private.audit(v_org, p_table || '.archived', p_table, p_id::text,
                        jsonb_build_object('reason', nullif(trim(coalesce(p_reason, '')), '')));
end $$;

revoke all on function public.soft_delete_record(text, uuid, text) from public, anon;
grant execute on function public.soft_delete_record(text, uuid, text) to authenticated;
