-- Presora migration 0900_row_level_security — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 1043-1345).
-- 12. Row Level Security
-- Every table has RLS enabled. Tables with no policy are deny-all for clients
-- and reachable only through SECURITY DEFINER RPCs or the service role.
-- -----------------------------------------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('alter table public.%I force row level security', t.tablename);
  end loop;
end $$;

-- Profiles: self; co-members can read basic profile of colleagues/guardians via RPC views (P1).
create policy profiles_self_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_admin_select on public.profiles for select to authenticated using ((select private.is_platform_admin()));

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = (select auth.uid()));
create policy consents_self on public.consents for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Reference data: world-readable
create policy cities_read    on public.cities                 for select to anon, authenticated using (true);
create policy districts_read on public.districts              for select to anon, authenticated using (true);
create policy services_read  on public.services               for select to anon, authenticated using (true);
create policy approach_read  on public.educational_approaches for select to anon, authenticated using (true);
create policy langs_read     on public.instruction_languages  for select to anon, authenticated using (true);
create policy roles_read     on public.roles                  for select to authenticated using (true);
create policy perms_read     on public.permissions            for select to authenticated using (true);
create policy role_perms_read on public.role_permissions      for select to authenticated using (true);

-- Organizations
create policy org_member_read on public.organizations for select to authenticated
  using ((select private.is_org_member(id)) or (select private.is_platform_admin()));
create policy org_settings_update on public.organizations for update to authenticated
  using ((select private.has_perm(id, 'org.settings.manage')))
  with check ((select private.has_perm(id, 'org.settings.manage')));
-- status / verification columns are changed only via admin RPC; enforced by column privileges:
revoke update on public.organizations from authenticated;
grant update (display_name, legal_name, tax_id, default_locale, timezone) on public.organizations to authenticated;

-- Branches
create policy branch_member_read on public.branches for select to authenticated
  using ((select private.is_org_member(organization_id)) or (select private.is_platform_admin()));
create policy branch_manage on public.branches for all to authenticated
  using ((select private.has_perm(organization_id, 'org.branches.manage')))
  with check ((select private.has_perm(organization_id, 'org.branches.manage')));

-- Members & roles
create policy members_read on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_perm(organization_id, 'staff.read')) or (select private.is_platform_admin()));
create policy members_manage on public.organization_members for update to authenticated
  using ((select private.has_perm(organization_id, 'staff.manage')))
  with check ((select private.has_perm(organization_id, 'staff.manage')));
create policy member_roles_read on public.member_roles for select to authenticated
  using ((select private.has_perm(organization_id, 'staff.read'))
         or exists (select 1 from public.organization_members m where m.id = member_id and m.user_id = (select auth.uid())));
-- role grants go through RPC assign_role() which forbids escalation (cannot grant 'owner' unless owner, cannot grant above own scope)

create policy invitations_manage on public.invitations for select to authenticated
  using ((select private.has_perm(organization_id, 'staff.manage')) or (select private.has_perm(organization_id, 'guardian.manage', branch_id)));

-- Listings: public sees published, non-demo-in-production (demo handled by app env flag + is_demo filter)
create policy listings_public_read on public.listings for select to anon, authenticated
  using (status = 'published');
create policy listings_org_read on public.listings for select to authenticated
  using ((select private.has_perm(organization_id, 'listing.read', branch_id)));
create policy listings_org_write on public.listings for update to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'listing.manage', branch_id)) and status in ('draft','pending_review','unpublished'));
-- 'published' is set only by platform moderation RPC after org verification.

create policy listing_media_public on public.listing_media for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.status = 'published'));
create policy listing_media_org on public.listing_media for all to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage')))
  with check ((select private.has_perm(organization_id, 'listing.manage')));
create policy listing_programs_public on public.listing_programs for select to anon, authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.status = 'published'));
create policy listing_programs_org on public.listing_programs for all to authenticated
  using ((select private.has_perm(organization_id, 'listing.manage')))
  with check ((select private.has_perm(organization_id, 'listing.manage')));

create policy favorites_self on public.favorites for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Inquiries: created through RPC submit_inquiry (rate-limited, captcha) — no direct insert policy.
create policy inquiries_parent_read on public.inquiries for select to authenticated using (parent_user_id = (select auth.uid()));
create policy inquiries_org_read on public.inquiries for select to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.read', branch_id)));
create policy inquiries_org_update on public.inquiries for update to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)));

create policy visits_parent_read on public.visit_requests for select to authenticated
  using (exists (select 1 from public.inquiries i where i.id = inquiry_id and i.parent_user_id = (select auth.uid())));
create policy visits_org on public.visit_requests for all to authenticated
  using ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'enrollment.manage', branch_id)));

-- Structure
create policy ay_read on public.academic_years for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ay_manage on public.academic_years for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));
create policy ag_read on public.age_groups for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ag_manage on public.age_groups for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));
create policy classrooms_read on public.classrooms for select to authenticated using ((select private.is_org_member(organization_id)));
create policy classrooms_manage on public.classrooms for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'classroom.manage', branch_id)));
create policy classroom_staff_read on public.classroom_staff for select to authenticated using ((select private.is_org_member(organization_id)));
create policy classroom_staff_manage on public.classroom_staff for all to authenticated
  using ((select private.has_perm(organization_id, 'classroom.manage'))) with check ((select private.has_perm(organization_id, 'classroom.manage')));

-- Children
create policy children_staff_read on public.children for select to authenticated
  using ((select private.has_child_perm(id, 'child.read')));
create policy children_guardian_read on public.children for select to authenticated
  using ((select private.guardian_can(id, 'view')));
create policy children_insert on public.children for insert to authenticated
  with check ((select private.has_perm(organization_id, 'child.manage', branch_id)));
create policy children_update on public.children for update to authenticated
  using ((select private.has_perm(organization_id, 'child.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'child.manage', branch_id)));

create policy child_health_staff on public.child_health for select to authenticated
  using ((select private.has_child_perm(child_id, 'child.health.read')));
create policy child_health_guardian on public.child_health for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
create policy child_health_write on public.child_health for all to authenticated
  using ((select private.has_child_perm(child_id, 'child.health.manage')))
  with check ((select private.has_child_perm(child_id, 'child.health.manage')));

create policy guardians_staff on public.guardians for select to authenticated
  using ((select private.has_perm(organization_id, 'guardian.read'))
         or exists (select 1 from public.child_guardians cg where cg.guardian_id = id and (select private.has_child_perm(cg.child_id, 'guardian.read'))));
create policy guardians_self on public.guardians for select to authenticated using (user_id = (select auth.uid()));
create policy guardians_manage on public.guardians for all to authenticated
  using ((select private.has_perm(organization_id, 'guardian.manage')))
  with check ((select private.has_perm(organization_id, 'guardian.manage')));

create policy child_guardians_staff on public.child_guardians for select to authenticated
  using ((select private.has_child_perm(child_id, 'guardian.read')));
create policy child_guardians_cofamily on public.child_guardians for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
create policy child_guardians_manage on public.child_guardians for all to authenticated
  using ((select private.has_child_perm(child_id, 'guardian.manage')))
  with check ((select private.has_child_perm(child_id, 'guardian.manage')));

create policy enrollments_staff on public.enrollments for select to authenticated
  using ((select private.has_child_perm(child_id, 'child.read')));
create policy enrollments_guardian on public.enrollments for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));
-- writes via enroll_child() RPC only

-- Daily operations
create policy attendance_staff_read on public.attendance_records for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'attendance.read')));
create policy attendance_staff_write on public.attendance_records for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'attendance.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'attendance.write')));
create policy attendance_guardian on public.attendance_records for select to authenticated
  using ((select private.guardian_can(child_id, 'view')));

create policy reports_staff_read on public.daily_reports for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'daily_report.read')));
create policy reports_staff_write on public.daily_reports for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'daily_report.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'daily_report.write')));
create policy reports_guardian on public.daily_reports for select to authenticated
  using (status = 'published' and (select private.guardian_can(child_id, 'reports')));

create policy menus_member on public.menus for select to authenticated
  using ((select private.is_org_member(organization_id))
         or exists (select 1 from public.children ch where ch.branch_id = menus.branch_id and (select private.guardian_can(ch.id, 'view'))));
create policy menus_manage on public.menus for all to authenticated
  using ((select private.has_perm(organization_id, 'menu.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'menu.manage', branch_id)));

create policy lessons_staff on public.lesson_plans for select to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.read')));
create policy lessons_write on public.lesson_plans for all to authenticated
  using ((select private.has_classroom_perm(classroom_id, 'lesson.write')))
  with check ((select private.has_classroom_perm(classroom_id, 'lesson.write')));
create policy lessons_guardian on public.lesson_plans for select to authenticated
  using (visibility = 'guardians' and exists (
    select 1 from public.enrollments e
    where e.classroom_id = lesson_plans.classroom_id and e.status = 'active'
      and (select private.guardian_can(e.child_id, 'reports'))));

create policy dev_domains_read on public.development_domains for select to authenticated using ((select private.is_org_member(organization_id)));
create policy dev_obs_staff on public.development_observations for select to authenticated
  using ((select private.has_child_perm(child_id, 'development.read')));
create policy dev_obs_write on public.development_observations for all to authenticated
  using ((select private.has_child_perm(child_id, 'development.write')))
  with check ((select private.has_child_perm(child_id, 'development.write')));
create policy dev_obs_guardian on public.development_observations for select to authenticated
  using (visibility = 'guardians' and (select private.guardian_can(child_id, 'reports')));

-- Finance: reads via policy; ALL state changes via RPC (no insert/update policies for clients)
create policy pm_read on public.payment_methods for select to authenticated
  using ((select private.is_org_member(organization_id))
         or exists (select 1 from public.guardians g where g.organization_id = payment_methods.organization_id and g.user_id = (select auth.uid())));
create policy pm_manage on public.payment_methods for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy fee_plans_read on public.fee_plans for select to authenticated using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy fee_plans_manage on public.fee_plans for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy discounts_read on public.discounts for select to authenticated using ((select private.has_perm(organization_id, 'finance.read')));
create policy discounts_manage on public.discounts for all to authenticated
  using ((select private.has_perm(organization_id, 'finance.settings.manage')))
  with check ((select private.has_perm(organization_id, 'finance.settings.manage')));
create policy enr_disc_read on public.enrollment_discounts for select to authenticated using ((select private.has_perm(organization_id, 'finance.read')));

create policy invoices_staff on public.invoices for select to authenticated
  using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy invoices_guardian on public.invoices for select to authenticated
  using (status <> 'draft' and (select private.guardian_can(child_id, 'finance')));
create policy invoices_draft_edit on public.invoices for update to authenticated
  using (status = 'draft' and (select private.has_perm(organization_id, 'finance.invoice.manage', branch_id)))
  with check (status = 'draft' and (select private.has_perm(organization_id, 'finance.invoice.manage', branch_id)));
create policy invoice_lines_read on public.invoice_lines for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id)); -- inherits invoice visibility via invoices RLS

create policy payments_staff on public.payments for select to authenticated
  using ((select private.has_perm(organization_id, 'finance.read', branch_id)));
create policy payments_guardian on public.payments for select to authenticated
  using (reported_by = (select auth.uid())
         or (child_id is not null and (select private.guardian_can(child_id, 'finance'))));
create policy allocations_read on public.payment_allocations for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id));

-- Communication
create policy ann_staff on public.announcements for select to authenticated using ((select private.is_org_member(organization_id)));
create policy ann_manage on public.announcements for all to authenticated
  using ((select private.has_perm(organization_id, 'announcement.manage', branch_id)))
  with check ((select private.has_perm(organization_id, 'announcement.manage', branch_id)));
create policy ann_guardian on public.announcements for select to authenticated
  using (status = 'published' and exists (
    select 1 from public.children ch
    join public.enrollments e on e.child_id = ch.id and e.status = 'active'
    where ch.organization_id = announcements.organization_id
      and (announcements.branch_id is null or ch.branch_id = announcements.branch_id)
      and (announcements.classroom_id is null or e.classroom_id = announcements.classroom_id)
      and (select private.guardian_can(ch.id, 'view'))));
create policy ann_receipts_self on public.announcement_receipts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- participant check is a definer helper: a policy on conversation_participants that queried
-- conversation_participants directly would recurse infinitely.
create or replace function private.is_participant(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversation_participants p
                 where p.conversation_id = p_conv and p.user_id = (select auth.uid()))
$$;
create policy conv_participant on public.conversations for select to authenticated
  using ((select private.is_participant(id)));
create policy conv_parts_read on public.conversation_participants for select to authenticated
  using ((select private.is_participant(conversation_id)));
create policy messages_read on public.messages for select to authenticated
  using ((select private.is_participant(conversation_id)));
create policy messages_send on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select private.is_participant(conversation_id)));

create policy notif_self_read on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notif_self_mark on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notif_prefs_self on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- notification_outbox: no client policies (dispatcher uses service role)

-- Reviews
create policy reviews_public on public.reviews for select to anon, authenticated using (status = 'published');
create policy reviews_author on public.reviews for select to authenticated using (author_user_id = (select auth.uid()));
create policy reviews_org on public.reviews for select to authenticated using ((select private.has_perm(organization_id, 'review.read')));
create policy reviews_admin on public.reviews for select to authenticated using ((select private.is_platform_admin(array['super_admin','moderator']::public.platform_role[])));
-- submit_review(), respond_to_review(), moderate_review() are RPCs.

create policy reports_insert on public.content_reports for insert to authenticated with check (reporter_id = (select auth.uid()));
create policy reports_admin on public.content_reports for select to authenticated using ((select private.is_platform_admin()));

create policy verif_org on public.verification_requests for select to authenticated
  using ((select private.has_perm(organization_id, 'org.settings.manage')) or (select private.is_platform_admin()));

create policy plans_read on public.plans for select to anon, authenticated using (is_public);
create policy subs_org on public.organization_subscriptions for select to authenticated
  using ((select private.has_perm(organization_id, 'org.billing.read')) or (select private.is_platform_admin()));

create policy tickets_own on public.support_tickets for select to authenticated
  using (opened_by = (select auth.uid()) or (select private.is_platform_admin(array['super_admin','support']::public.platform_role[])));
create policy tickets_create on public.support_tickets for insert to authenticated with check (opened_by = (select auth.uid()));

create policy audit_org on public.audit_log for select to authenticated
  using ((organization_id is not null and (select private.has_perm(organization_id, 'audit.read')))
         or (select private.is_platform_admin(array['super_admin']::public.platform_role[])));
-- no insert/update/delete policies: audit rows are written only by triggers (definer)

-- -----------------------------------------------------------------------------
