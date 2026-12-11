-- End-to-end workflows: public visibility, inquiries/applications, approval, reviews, notifications
-- (permissions + preferences), messaging, announcements, verification, platform admin, suspension.
begin;
\ir harness/fixtures.sql

create temp table ids (k text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
select private.branch_today('20000000-0000-0000-0000-00000000000a') as today \gset
insert into public.plans (code, name, limits, features, price_minor, currency, is_public)
values ('standard', '{"az":"DEMO Standart"}', '{}', '{}', null, 'AZN', true) on conflict (code) do nothing;

-- ---- 1. Public marketplace visibility -----------------------------------------------------------
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.listings) = 1, 'anon sees only the published listing of an approved, active org');
select pg_temp.check((select count(*) from public.v_public_branches where listing_slug = 'demo-a-main') = 1, 'public branch contact data for the published listing');
select pg_temp.check((select count(*) from public.v_public_teachers) = 1, 'only the consenting teacher is public');
select pg_temp.check(public.listing_availability('81000000-0000-0000-0000-0000000000a1') = 'available', 'availability computed from capacity (14 seats, 3 taken)');
select pg_temp.check(public.listing_availability('81000000-0000-0000-0000-0000000000b1') is null, 'no availability for an unpublished listing');
select pg_temp.check((select count(*) from public.children) = 0, 'anon reads no children');

-- ---- 2. Inquiries, visits, applications ----------------------------------------------------------
insert into ids select 'inq_anon', public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'inquiry', 'DEMO Visitor', '+994500000099', null,
  'DEMO', null, null, null, 'DEMO question', true);
select pg_temp.check((select id from ids where k = 'inq_anon') is not null, 'anonymous visitor submits an inquiry');
select pg_temp.throws($$select public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'inquiry', 'DEMO Visitor', '+994500000099', null,
  null, null, null, null, null, false)$$, 'BH_CONSENT_REQUIRED', 'consent to share contact data is required');
select pg_temp.throws($$select public.submit_inquiry('81000000-0000-0000-0000-0000000000b1', 'inquiry', 'DEMO Visitor', '+994500000099', null,
  null, null, null, null, null, true)$$, 'BH_NOT_FOUND', 'draft listings accept no inquiries');
select pg_temp.throws($$select public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'application', 'DEMO Visitor', '+994500000099', null,
  'DEMO', 'Kid', '2023-02-01', null, null, true)$$, 'BH_UNAUTHENTICATED', 'an enrollment application requires a signed-in parent');
insert into ids select 'inq_visit', public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'visit', 'DEMO Visitor', '+994500000098', 'visitor@demo.test',
  null, null, null, null, null, true, array[tstzrange(now() + interval '2 days', now() + interval '2 days 1 hour')]);
select pg_temp.throws($$select public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'visit', 'DEMO Visitor', '+994500000098', 'v@demo.test',
  null, null, null, null, null, true, array[tstzrange(now() - interval '2 days', now() - interval '1 day')])$$, 'BH_VALIDATION', 'visit slots must be in the future');
reset role;
select pg_temp.check((select count(*) from public.visit_requests where inquiry_id = (select id from ids where k = 'inq_visit')) = 1, 'visit request created with the inquiry');
select pg_temp.check((select count(*) from public.notifications where title_key = 'inquiry.received'
                      and user_id = '00000000-0000-0000-0000-0000000000a6') = 2, 'admissions staff notified of new inquiries');
select pg_temp.check((select count(*) from public.notifications where title_key = 'inquiry.received'
                      and user_id in ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000b1')) = 0,
  'teachers, accountants and other tenants are not notified of inquiries');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');   -- verified parent, no children yet
insert into ids select 'app', public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'application', 'DEMO Applicant Parent', '+994500000077', null,
  'DEMO', 'Applicant', '2023-02-01', current_date + 7, null, true);
select pg_temp.check((select count(*) from public.inquiries) = 1, 'parent sees only their own application');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');   -- teacher
select pg_temp.throws(format($$select public.set_inquiry_status(%L, 'offered')$$, (select id from ids where k = 'app')), 'BH_FORBIDDEN', 'teacher cannot decide applications');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');   -- other tenant
select pg_temp.throws(format($$select public.set_inquiry_status(%L, 'offered')$$, (select id from ids where k = 'app')), 'BH_NOT_FOUND', 'other tenant gets not-found');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');   -- admissions
select public.set_inquiry_status((select id from ids where k = 'app'), 'offered', 'DEMO place offered');
select pg_temp.throws(format($$select public.set_inquiry_status(%L, 'enrolled')$$, (select id from ids where k = 'app')), 'BH_STATUS_INVALID', 'enrolled only via approval');
select pg_temp.throws(format($$select public.approve_application(%L, '40000000-0000-0000-0000-0000000000a1', '90000000-0000-0000-0000-0000000000a1', current_date)$$,
  (select id from ids where k = 'inq_anon')), 'BH_NOT_AN_APPLICATION', 'a plain inquiry cannot be approved into an enrollment');
insert into ids select 'new_child', public.approve_application((select id from ids where k = 'app'), '40000000-0000-0000-0000-0000000000a2',
  '90000000-0000-0000-0000-0000000000a1', current_date);
select pg_temp.throws(format($$select public.approve_application(%L, '40000000-0000-0000-0000-0000000000a2', '90000000-0000-0000-0000-0000000000a1', current_date)$$,
  (select id from ids where k = 'app')), 'BH_INQUIRY_CLOSED', 'an approved application cannot be approved twice');
reset role;
select pg_temp.check((select (status::text, enrollment_id is not null) from public.inquiries where id = (select id from ids where k = 'app')) = ('enrolled'::text, true),
  'application marked enrolled and linked to its enrollment');
select pg_temp.check((select count(*) from public.enrollments where classroom_id = '40000000-0000-0000-0000-0000000000a2' and status = 'active') = 2,
  'enrollment consumes classroom capacity (room 2 now full)');
select pg_temp.check((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000e1' and title_key = 'application.status') = 2,
  'parent notified on each status change (offered, enrolled)');
select pg_temp.check((select count(*) from public.audit_log where action = 'application.approved') = 1, 'approval audited');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from public.children) = 1, 'approved parent sees exactly their own child');
select pg_temp.check((select first_name || ' ' || last_name from public.children) = 'DEMO Applicant', 'child created from the application');
select pg_temp.check((select count(*) from public.classrooms) = 1 and (select count(*) from public.organizations) = 1,
  'parent reads their child''s classroom and provider');
select pg_temp.check((select count(*) from public.children where id = '50000000-0000-0000-0000-0000000000a1') = 0, 'parent never sees another family''s child');
reset role;

-- capacity is enforced on approval
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
insert into ids select 'app2', public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'application', 'DEMO Parent B', '+994500000003', null,
  'DEMO', 'Second', '2023-03-01', null, null, true);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.throws(format($$select public.approve_application(%L, '40000000-0000-0000-0000-0000000000a2', '90000000-0000-0000-0000-0000000000a1', current_date)$$,
  (select id from ids where k = 'app2')), 'BH_CLASSROOM_FULL', 'approval refused when the classroom is full (and rolled back)');
reset role;
select pg_temp.check((select count(*) from public.children where source_inquiry_id = (select id from ids where k = 'app2')) = 0,
  'no orphan child after a refused approval (atomic)');

-- ---- 3. Verified reviews -----------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');   -- parent at B only
select pg_temp.throws($$select public.submit_review('81000000-0000-0000-0000-0000000000a1', 5, 'DEMO review text long enough to pass')$$,
  'BH_REVIEW_NOT_VERIFIED', 'only families enrolled at the provider can review');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into ids select 'rev', public.submit_review('81000000-0000-0000-0000-0000000000a1', 4, 'DEMO verified review text, long enough.');
select pg_temp.throws($$select public.submit_review('81000000-0000-0000-0000-0000000000a1', 2, 'DEMO second review text, long enough.')$$,
  '23505', 'one review per family per listing');
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.reviews) = 0, 'pending reviews are not public');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws(format($$select public.moderate_review(%L, 'published')$$, (select id from ids where k = 'rev')), 'BH_FORBIDDEN', 'org owners cannot moderate reviews');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.moderate_review((select id from ids where k = 'rev'), 'published');
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.reviews) = 1, 'published review is public');
select pg_temp.check((select (rating_count, rating_avg) from public.listings) = (1, 4.00::numeric), 'listing rating recomputed');
reset role;

-- ---- 4. Notifications follow permissions and preferences ----------------------------------------
-- grandmother switches attendance notifications off; mother opts into e-mail for finance
insert into public.notification_preferences (user_id, category, channel, enabled) values
 ('00000000-0000-0000-0000-0000000000c2', 'attendance', 'in_app', false),
 ('00000000-0000-0000-0000-0000000000c1', 'finance', 'email', true);
delete from public.notifications;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');   -- room-1 teacher
insert into public.attendance_records (organization_id, branch_id, classroom_id, child_id, date, status, check_in_at)
values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
        '50000000-0000-0000-0000-0000000000a1', :'today', 'present', now());
update public.attendance_records set check_out_at = now() where child_id = '50000000-0000-0000-0000-0000000000a1' and date = :'today';
insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, summary)
values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
        '50000000-0000-0000-0000-0000000000a1', :'today', 'draft', 'DEMO summary');
reset role;
select pg_temp.check((select count(*) from public.notifications where title_key = 'daily_report.published') = 0, 'drafts notify nobody');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
update public.daily_reports set status = 'published' where child_id = '50000000-0000-0000-0000-0000000000a1' and date = :'today';
reset role;
select pg_temp.check((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000c1' and category = 'attendance') = 2,
  'mother notified of check-in and check-out');
select pg_temp.check((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000c2' and category = 'attendance') = 0,
  'grandmother''s preference (attendance off) respected');
select pg_temp.check((select count(*) from public.notifications where title_key = 'daily_report.published'
                      and user_id in ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2')) = 2,
  'both report-capable guardians notified of the published report');
select pg_temp.check((select published_at is not null and author_id = '00000000-0000-0000-0000-0000000000a2' from public.daily_reports
                      where child_id = '50000000-0000-0000-0000-0000000000a1'), 'publication time and author stamped server-side');
select pg_temp.check((select count(*) from public.notifications where user_id in ('00000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-0000000000e1')) = 0,
  'other families receive nothing');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');   -- accountant
insert into ids select 'inv', (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a1', '2026-12-01', '2026-12-31', (:'today')::date + 2)).id;
select public.add_invoice_line((select id from ids where k = 'inv'), 'tuition', 'DEMO tuition', 1, 40000);
select public.issue_invoice((select id from ids where k = 'inv'));
reset role;
select pg_temp.check((select count(*) from public.notifications where title_key = 'invoice.issued' and user_id = '00000000-0000-0000-0000-0000000000c1') = 1,
  'finance guardian notified of the issued invoice');
select pg_temp.check((select count(*) from public.notifications where title_key = 'invoice.issued' and user_id = '00000000-0000-0000-0000-0000000000c2') = 0,
  'guardian without finance capability is not told about invoices');
select pg_temp.check((select count(*) from public.notification_outbox where recipient_user_id = '00000000-0000-0000-0000-0000000000c1'
                      and event_type = 'invoice.issued' and channel = 'email') = 1, 'opted-in e-mail queued in the outbox');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.throws($$select public.queue_payment_reminders('10000000-0000-0000-0000-00000000000a')$$, 'BH_FORBIDDEN', 'teacher cannot send payment reminders');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check(public.queue_payment_reminders('10000000-0000-0000-0000-00000000000a') = 1, 'reminder queued for the invoice due in 2 days');
select pg_temp.check(public.queue_payment_reminders('10000000-0000-0000-0000-00000000000a') = 0, 'reminders are not duplicated');
select pg_temp.throws($$select public.queue_payment_reminders(null)$$, 'BH_FORBIDDEN', 'only the scheduler may run reminders for every org');
select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
  15000, :'today', 'DEMO-CASH', json_build_array(json_build_object('invoice_id', (select id from ids where k = 'inv'), 'amount_minor', 15000))::jsonb);
reset role;
select pg_temp.check((select balance_minor from public.invoices where id = (select id from ids where k = 'inv')) = 25000, 'partial cash payment updates the balance');
select pg_temp.check((select count(*) from public.notifications where title_key = 'payment.confirmed' and user_id = '00000000-0000-0000-0000-0000000000c1') = 1,
  'payer notified of the confirmed payment');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select outstanding_minor from public.v_child_balances where child_id = '50000000-0000-0000-0000-0000000000a1') = 25000,
  'mother sees the remaining balance');
select pg_temp.check((select count(*) from public.notifications) = (select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000c1'),
  'a user reads only their own notifications');
reset role;

-- ---- 5. Messaging and announcements ---------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.throws($$select public.start_conversation('50000000-0000-0000-0000-0000000000b1', 'DEMO subject', 'hello')$$, 'BH_NOT_FOUND',
  'cannot open a conversation about another family''s child');
insert into ids select 'conv', public.start_conversation('50000000-0000-0000-0000-0000000000a1', 'DEMO pickup', 'DEMO: grandmother picks up today');
reset role;
select pg_temp.check((select array_agg(user_id::text order by user_id) from public.conversation_participants where conversation_id = (select id from ids where k = 'conv'))
  = array['00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2'],
  'participants: guardians who may message + the child''s classroom staff');
select pg_temp.check((select count(*) from public.notifications where title_key = 'message.received' and user_id = '00000000-0000-0000-0000-0000000000a2') = 1,
  'teacher notified of the parent message');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');   -- teacher of another room
select pg_temp.throws($$select public.start_conversation('50000000-0000-0000-0000-0000000000a1', 'DEMO subject', 'hello')$$, 'BH_NOT_FOUND',
  'teacher of another classroom cannot message this family');
select pg_temp.check((select count(*) from public.messages where conversation_id = (select id from ids where k = 'conv')) = 0, 'non-participant reads no messages');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
insert into public.messages (conversation_id, organization_id, sender_id, body)
values ((select id from ids where k = 'conv'), '10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'DEMO: noted');
reset role;
select pg_temp.check((select count(*) from public.notifications where title_key = 'message.received' and user_id = '00000000-0000-0000-0000-0000000000c1') = 1,
  'parent notified of the teacher reply');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');   -- admin
insert into public.announcements (organization_id, title, body, status) values ('10000000-0000-0000-0000-00000000000a', 'DEMO closed Friday', 'DEMO body', 'published');
reset role;
select pg_temp.check((select count(*) from public.notifications where title_key = 'announcement.published'
                      and user_id in ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000e1')) = 3,
  'every family with an active enrollment notified of the announcement');
select pg_temp.check((select count(*) from public.notifications where title_key = 'announcement.published' and user_id = '00000000-0000-0000-0000-0000000000c3') = 0,
  'families of other providers are not notified');

-- ---- 6. Verification and platform administration ---------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
insert into ids select 'org_new', (public.create_organization('demo-new', 'DEMO — New Kindergarten', 'DEMO — Main')).id;
insert into ids select 'branch_new', (select id from public.branches where organization_id = (select id from ids where k = 'org_new'));
with x as (
  insert into public.listings (organization_id, branch_id, slug, status, name, headline, is_demo)
  values ((select id from ids where k = 'org_new'), (select id from ids where k = 'branch_new'), 'demo-new-main', 'draft', 'DEMO New', '{"az":"DEMO"}', true)
  returning id)
insert into ids select 'listing_new', id from x;
select pg_temp.throws(format($$insert into public.listings (organization_id, branch_id, slug, status, name, headline) values (%L, %L, 'demo-x', 'published', 'x', '{}')$$,
  (select id from ids where k = 'org_new'), (select id from ids where k = 'branch_new')), '42501', 'an organization cannot self-publish a listing');
update public.listings set status = 'pending_review' where id = (select id from ids where k = 'listing_new');
insert into ids select 'ver', public.submit_verification((select id from ids where k = 'org_new'), '{"license":true}',
  array[(select id from ids where k = 'org_new')::text || '/0f0e0d0c-0b0a-4909-8807-060504030201.pdf']);
select pg_temp.throws(format($$select public.submit_verification(%L, '{}', null)$$, (select id from ids where k = 'org_new')), 'BH_VERIFICATION_PENDING',
  'one open verification request at a time');
select pg_temp.check(public.can_access_object('verification-documents', (select id from ids where k = 'org_new')::text || '/0f0e0d0c-0b0a-4909-8807-060504030201.pdf'),
  'owner can read their verification document');
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.listings where slug = 'demo-new-main') = 0, 'unverified organization is not public');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.throws(format($$select public.submit_verification(%L, '{}', null)$$, (select id from ids where k = 'org_new')), 'BH_FORBIDDEN', 'non-member cannot submit verification');
select pg_temp.throws(format($$select public.admin_decide_verification(%L, 'approved', null)$$, (select id from ids where k = 'ver')), 'BH_FORBIDDEN', 'org owner cannot approve verification');
select pg_temp.check(not public.can_access_object('verification-documents', (select id from ids where k = 'org_new')::text || '/0f0e0d0c-0b0a-4909-8807-060504030201.pdf'),
  'other organizations cannot read verification documents');
select pg_temp.throws($$select public.admin_platform_stats()$$, 'BH_FORBIDDEN', 'platform stats are for platform admins');
select pg_temp.check((select count(*) from public.audit_log where organization_id = '10000000-0000-0000-0000-00000000000b') = 0, 'org audit readers see only their own org');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.can_access_object('verification-documents', (select id from ids where k = 'org_new')::text || '/0f0e0d0c-0b0a-4909-8807-060504030201.pdf'),
  'platform admin can review verification documents');
select pg_temp.check((select count(*) from public.verification_requests where status = 'submitted') = 1, 'verification queue visible to the admin');
select pg_temp.throws(format($$select public.admin_decide_verification(%L, 'rejected', '')$$, (select id from ids where k = 'ver')), 'BH_REASON_REQUIRED', 'rejection needs a reason');
select public.admin_decide_verification((select id from ids where k = 'ver'), 'approved', 'DEMO documents checked');
select pg_temp.check((select (status::text, verification_status::text) from public.organizations where id = (select id from ids where k = 'org_new')) = ('active'::text,'approved'::text),
  'approval activates and verifies the organization');
select pg_temp.check((public.admin_platform_stats()->>'verification_pending')::int = 0, 'platform stats are live');
select pg_temp.check((select count(*) from public.audit_log where action = 'admin.verification.approved') = 1, 'platform admin reads the audit log');
select pg_temp.throws($$select public.admin_set_platform_role('00000000-0000-0000-0000-0000000000f1', null)$$, 'BH_SELF_ROLE_CHANGE', 'admin cannot change their own platform role');
select public.admin_set_subscription('10000000-0000-0000-0000-00000000000a', 'standard', 'active', current_date + 30, 'DEMO');
select public.admin_set_subscription('10000000-0000-0000-0000-00000000000a', 'standard', 'active', current_date + 60, 'DEMO renewal');
reset role;
select pg_temp.check((select count(*) from public.organization_subscriptions where organization_id = '10000000-0000-0000-0000-00000000000a') = 2
                 and (select count(*) from public.organization_subscriptions where organization_id = '10000000-0000-0000-0000-00000000000a' and status = 'active') = 1,
  'subscription changes keep history with one live subscription');
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.listings where slug = 'demo-new-main') = 1, 'approved organization''s submitted listing is now public');
reset role;
select pg_temp.check((select count(*) from public.notifications where title_key = 'verification.approved' and user_id = '00000000-0000-0000-0000-0000000000e1') = 1,
  'owner notified of the verification decision');

-- ---- 7. Org dashboard statistics are permission-gated --------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(public.org_dashboard_stats('10000000-0000-0000-0000-00000000000a') ? 'outstanding_minor', 'owner sees finance figures');
select pg_temp.check((public.org_dashboard_stats('10000000-0000-0000-0000-00000000000a')->>'outstanding_minor')::bigint = 25000, 'outstanding balance is live');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check(not (public.org_dashboard_stats('10000000-0000-0000-0000-00000000000a') ? 'outstanding_minor'), 'admissions sees no finance figures');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws($$select public.org_dashboard_stats('10000000-0000-0000-0000-00000000000a')$$, 'BH_NOT_FOUND', 'other tenant gets not-found');
reset role;

-- ---- 8. Suspension removes public and operational access ------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_organization_status('10000000-0000-0000-0000-00000000000a', 'suspended', 'DEMO suspension');
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.listings where slug = 'demo-a-main') = 0, 'suspended org''s listing disappears');
select pg_temp.check((select count(*) from public.v_public_teachers) = 0 and (select count(*) from public.v_public_branches where listing_slug = 'demo-a-main') = 0
                 and (select count(*) from public.reviews) = 0, 'teachers, branches and reviews disappear too');
select pg_temp.throws($$select public.submit_inquiry('81000000-0000-0000-0000-0000000000a1', 'inquiry', 'DEMO Visitor', '+994500000099', null,
  null, null, null, null, null, true)$$, 'BH_NOT_FOUND', 'suspended org accepts no inquiries');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.throws(format($$select public.set_inquiry_status(%L, 'contacted')$$, (select id from ids where k = 'inq_anon')), 'BH_FORBIDDEN', 'suspended org staff cannot act on inquiries');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.affected($$update public.daily_reports set summary = 'x'$$) = 0, 'suspended org staff cannot edit daily reports');
reset role;

-- ---- 9. Contact form and menus ---------------------------------------------------------------------
select pg_temp.act_anon();
select pg_temp.check(public.submit_contact('kindergarten', 'DEMO Director', 'director@demo.test', 'DEMO Kids', 'DEMO: we would like to join') is not null,
  'anonymous contact message is stored as a ticket');
select pg_temp.throws($$select public.submit_contact('parent', 'X', 'bad', null, 'short')$$, 'BH_VALIDATION', 'contact form validated server-side');
select pg_temp.check((select count(*) from public.support_tickets) = 0, 'anon cannot read tickets');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select count(*) from public.support_tickets where category = 'onboarding') = 1, 'platform support sees the contact ticket');
reset role;
insert into public.menus (organization_id, branch_id, date, meal_type, items) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a', current_date, 'lunch', '["DEMO soup"]'),
 ('10000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-00000000000b', current_date, 'lunch', '["DEMO B soup"]');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from public.menus) = 1, 'guardian reads only their child''s branch menu');
reset role;

rollback;
