-- =============================================================================
-- Presora 2700 — tenant reference integrity (production-readiness audit, 2026-12-11).
--
-- RLS write policies check the caller's permission on the row's OWN organization_id. Several
-- columns reference rows of other tables without pinning that row's organization, so a member of
-- organization A could write a row labelled A that points into organization B. The audit showed
-- these effects:
--   * a program or photo attached to B's public listing (defacing another kindergarten's profile);
--   * a "confirmed visit" attached to B's inquiry, which B's parent would see;
--   * a payment recorded by A for B's child (B's parent could read A's payment and receipt);
--   * a teacher of room 1 publishing a daily report for a child of room 2 (the room-2 parents were
--     notified).
-- This migration closes the whole class:
--   1. private.guard_same_org(): every listed reference must exist and belong to the row's own
--      organization. Rows of global taxonomies (organization_id null) stay usable.
--   2. Daily reports and lesson plans must use the classroom's branch. A daily report must be for a
--      child enrolled in that classroom on that date (as attendance already is, 2100).
--   3. Announcements: the classroom must belong to the stated branch.
--   4. Messages take their organization from the conversation.
--   5. (2800) record_payment / apply_payment_credit: the child, branch, payer and invoices must agree.
-- =============================================================================

-- ---------------------------------------------------------------- 1. generic same-organization guard
-- Arguments come in pairs: (column name, referenced table in schema public).
create or replace function private.guard_same_org() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(new);
  v_org uuid := (v_row->>'organization_id')::uuid;
  v_ref text; v_ref_org uuid; v_found boolean; i int := 0;
begin
  while i < tg_nargs loop
    v_ref := v_row->>tg_argv[i];
    if v_ref is not null then
      v_found := false;
      execute format('select true, organization_id from public.%I where id = $1', tg_argv[i + 1])
        into v_found, v_ref_org using v_ref::uuid;
      if v_found is not true or (v_ref_org is not null and v_ref_org is distinct from v_org) then
        raise exception using errcode = 'P0001', message = 'BH_NOT_FOUND',
          detail = format('%s.%s does not reference a row of the same organization', tg_table_name, tg_argv[i]);
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;
revoke all on function private.guard_same_org() from public;

create trigger guard_same_org before insert or update on public.announcements
  for each row execute function private.guard_same_org('branch_id', 'branches', 'classroom_id', 'classrooms');
create trigger guard_same_org before insert or update on public.attendance_records
  for each row execute function private.guard_same_org('picked_up_by_guardian_id', 'guardians');
create trigger guard_same_org before insert or update on public.children
  for each row execute function private.guard_same_org('source_inquiry_id', 'inquiries');
create trigger guard_same_org before insert or update on public.classrooms
  for each row execute function private.guard_same_org('academic_year_id', 'academic_years', 'age_group_id', 'age_groups');
create trigger guard_same_org before insert or update on public.conversations
  for each row execute function private.guard_same_org('branch_id', 'branches', 'child_id', 'children');
create trigger guard_same_org before insert or update on public.daily_reports
  for each row execute function private.guard_same_org('branch_id', 'branches');
create trigger guard_same_org before insert or update on public.development_observations
  for each row execute function private.guard_same_org('domain_id', 'development_domains');
create trigger guard_same_org before insert or update on public.enrollment_discounts
  for each row execute function private.guard_same_org('enrollment_id', 'enrollments', 'discount_id', 'discounts');
create trigger guard_same_org before insert or update on public.enrollments
  for each row execute function private.guard_same_org('fee_plan_id', 'fee_plans');
create trigger guard_same_org before insert or update on public.inquiries
  for each row execute function private.guard_same_org('listing_id', 'listings', 'enrollment_id', 'enrollments',
                                                       'assigned_member_id', 'organization_members');
create trigger guard_same_org before insert or update on public.invitations
  for each row execute function private.guard_same_org('guardian_id', 'guardians', 'teacher_id', 'teachers', 'branch_id', 'branches');
create trigger guard_same_org before insert or update on public.invoice_lines
  for each row execute function private.guard_same_org('discount_id', 'discounts', 'fee_plan_id', 'fee_plans');
create trigger guard_same_org before insert or update on public.invoices
  for each row execute function private.guard_same_org('enrollment_id', 'enrollments');
create trigger guard_same_org before insert or update on public.kindergarten_media
  for each row execute function private.guard_same_org('category_id', 'media_categories');
create trigger guard_same_org before insert or update on public.lesson_plans
  for each row execute function private.guard_same_org('branch_id', 'branches');
create trigger guard_same_org before insert or update on public.lessons
  for each row execute function private.guard_same_org('lesson_plan_id', 'lesson_plans', 'schedule_id', 'lesson_schedules');
create trigger guard_same_org before insert or update on public.listing_media
  for each row execute function private.guard_same_org('listing_id', 'listings');
create trigger guard_same_org before insert or update on public.listing_programs
  for each row execute function private.guard_same_org('listing_id', 'listings');
create trigger guard_same_org before insert or update on public.media_consents
  for each row execute function private.guard_same_org('child_id', 'children');
create trigger guard_same_org before insert or update on public.payments
  for each row execute function private.guard_same_org('child_id', 'children');
create trigger guard_same_org before insert or update on public.reviews
  for each row execute function private.guard_same_org('listing_id', 'listings', 'verified_enrollment_id', 'enrollments');
create trigger guard_same_org before insert or update on public.visit_requests
  for each row execute function private.guard_same_org('inquiry_id', 'inquiries');

-- ---------------------------------------------------------------- 2. classroom-bound rows
create or replace function private.guard_classroom_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.classrooms;
begin
  select * into c from public.classrooms where id = new.classroom_id;
  if c.id is null or c.organization_id <> new.organization_id or c.branch_id <> new.branch_id then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'classroom does not match organization/branch';
  end if;
  -- a daily report is about one child: that child must be in this classroom on that date
  if tg_table_name = 'daily_reports' and not exists (
       select 1 from public.enrollments e
       where e.child_id = new.child_id and e.classroom_id = new.classroom_id
         and e.status in ('active','paused','ended')
         and e.starts_on <= new.date and (e.ends_on is null or e.ends_on >= new.date)) then
    raise exception using errcode = 'P0001', message = 'BH_CHILD_NOT_IN_CLASSROOM';
  end if;
  return new;
end $$;
revoke all on function private.guard_classroom_row() from public;

create trigger guard_classroom_row before insert or update of child_id, classroom_id, organization_id, branch_id, date
  on public.daily_reports for each row execute function private.guard_classroom_row();
create trigger guard_classroom_row before insert or update of classroom_id, organization_id, branch_id
  on public.lesson_plans for each row execute function private.guard_classroom_row();

-- ---------------------------------------------------------------- 3. announcement scope
create or replace function private.guard_announcement_scope() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid;
begin
  if new.classroom_id is not null then
    select branch_id into v_branch from public.classrooms where id = new.classroom_id;
    if new.branch_id is null then new.branch_id := v_branch;
    elsif new.branch_id <> v_branch then
      raise exception using errcode = 'P0001', message = 'BH_VALIDATION', detail = 'classroom is not in the announcement branch';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.guard_announcement_scope() from public;
-- named so that it runs after guard_same_org (BEFORE triggers fire in name order)
create trigger guard_scope_announcement before insert or update of branch_id, classroom_id
  on public.announcements for each row execute function private.guard_announcement_scope();

-- ---------------------------------------------------------------- 4. messages inherit the conversation's organization
create or replace function private.stamp_message_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select organization_id into new.organization_id from public.conversations where id = new.conversation_id;
  return new;
end $$;
revoke all on function private.stamp_message_org() from public;
create trigger stamp_message_org before insert or update of conversation_id, organization_id
  on public.messages for each row execute function private.stamp_message_org();

-- 5. Payments (child, branch, payer and invoices must agree) are hardened in 2800.
