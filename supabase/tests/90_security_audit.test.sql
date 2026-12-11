-- Regression tests for the production-readiness audit (2026-12-11, migration 2700).
-- Each statement below SUCCEEDED before 2700: a member of one organization could point a row into
-- another organization, and a teacher could write a report for a child outside their classroom.
begin;
\ir harness/fixtures.sql

insert into public.inquiries (id, organization_id, branch_id, listing_id, kind, contact_name, contact_phone, consent_share_at, status)
values ('96000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-00000000000b',
        '81000000-0000-0000-0000-0000000000b1','inquiry','DEMO B parent','+994500000555', now(), 'new');
insert into public.branches (id, organization_id, name) values
 ('20000000-0000-0000-0000-0000000000bb','10000000-0000-0000-0000-00000000000b','DEMO — Branch B2');

-- ---- teacher of room 1 --------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.throws($$insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, summary, entries)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '50000000-0000-0000-0000-0000000000a2', current_date, 'published', 'DEMO', '[]')$$,
  'BH_CHILD_NOT_IN_CLASSROOM', 'teacher cannot publish a report for a child of another classroom via their own classroom');
select pg_temp.check(pg_temp.affected($$insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, summary, entries)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',
          '50000000-0000-0000-0000-0000000000a1', current_date, 'draft', 'DEMO', '[]')$$) = 1, 'teacher still writes reports for their own child');
select pg_temp.throws($$insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, summary, entries)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000c','40000000-0000-0000-0000-0000000000a1',
          '50000000-0000-0000-0000-0000000000a3', current_date, 'draft', 'DEMO', '[]')$$,
  'BH_VALIDATION', 'report branch must be the classroom branch');
select pg_temp.throws($$insert into public.lesson_plans (organization_id, branch_id, classroom_id, date, title, activities, visibility, author_id)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000c','40000000-0000-0000-0000-0000000000a1',
          current_date, 'DEMO plan', '[]', 'guardians', auth.uid())$$, 'BH_VALIDATION', 'lesson plan branch must be the classroom branch');
reset role;

-- ---- owner of A pointing into B -----------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.throws($$insert into public.listing_programs (organization_id, listing_id, title)
  values ('10000000-0000-0000-0000-00000000000a','81000000-0000-0000-0000-0000000000b1','{"az":"DEMO"}')$$,
  'BH_NOT_FOUND', 'cannot attach a program to another organization''s listing');
select pg_temp.throws($$insert into public.listing_media (organization_id, listing_id, storage_path)
  values ('10000000-0000-0000-0000-00000000000a','81000000-0000-0000-0000-0000000000b1','x.jpg')$$,
  'BH_NOT_FOUND', 'cannot attach a photo to another organization''s listing');
select pg_temp.throws($$insert into public.visit_requests (organization_id, branch_id, inquiry_id, preferred_slots, status)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','96000000-0000-0000-0000-0000000000b1',
          array[tstzrange(now() + interval '1 day', now() + interval '25 hours')], 'confirmed')$$,
  'BH_NOT_FOUND', 'cannot attach a confirmed visit to another organization''s inquiry');
select pg_temp.throws($$insert into public.announcements (organization_id, branch_id, title, body, status, author_id)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000b','DEMO','DEMO','draft',auth.uid())$$,
  'BH_NOT_FOUND', 'announcement cannot reference another organization''s branch');
select pg_temp.throws($$insert into public.announcements (organization_id, classroom_id, title, body, status, author_id)
  values ('10000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000b1','DEMO','DEMO','draft',auth.uid())$$,
  'BH_NOT_FOUND', 'announcement cannot reference another organization''s classroom');
select pg_temp.throws($$insert into public.announcements (organization_id, branch_id, classroom_id, title, body, status, author_id)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000c','40000000-0000-0000-0000-0000000000a1','DEMO','DEMO','draft',auth.uid())$$,
  'BH_VALIDATION', 'announcement classroom must be inside its branch');
insert into public.announcements (organization_id, classroom_id, title, body, status, author_id)
values ('10000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','DEMO room','DEMO','draft',auth.uid());
select pg_temp.check((select branch_id from public.announcements where title = 'DEMO room') = '20000000-0000-0000-0000-00000000000a',
  'a classroom announcement takes the classroom''s branch');
select pg_temp.throws($$select public.create_invitation('10000000-0000-0000-0000-00000000000a','staff','x@demo.test',null,'teacher',
  '20000000-0000-0000-0000-00000000000b',null,null)$$, 'BH_NOT_FOUND', 'cannot invite staff scoped to another organization''s branch');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000b',
  '50000000-0000-0000-0000-0000000000b1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date,null,'[]')$$,
  'BH_NOT_FOUND', 'cannot record a payment for another organization''s child');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000b1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date,null,'[]')$$,
  'BH_NOT_FOUND', 'cannot record a payment for another organization''s child under an own branch');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000c',
  '50000000-0000-0000-0000-0000000000a1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date,null,'[]')$$,
  'BH_NOT_FOUND', 'payment branch must be the child''s branch');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c3','70000000-0000-0000-0000-0000000000a1',100,current_date,null,'[]')$$,
  'BH_NOT_FOUND', 'payer must be a guardian of the child');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date + 5,null,'[]')$$,
  'BH_DATE_IN_FUTURE', 'staff cannot record a payment dated in the future');
select pg_temp.throws($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1',null,'70000000-0000-0000-0000-0000000000a1',0,current_date,null,'[]')$$,
  'BH_AMOUNT_MUST_BE_POSITIVE', 'zero payments are refused');
select pg_temp.throws($$insert into public.media_consents (organization_id, child_id, guardian_id, scope, policy_version)
  values ('10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000b1','60000000-0000-0000-0000-0000000000c3','public_marketing','v1')$$,
  '42501', 'media consent cannot be recorded directly (RPC only)');
reset role;

-- ---- message organization follows the conversation ----------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select public.start_conversation('50000000-0000-0000-0000-0000000000a1', 'DEMO subject', 'DEMO hello') as conv \gset
insert into public.messages (conversation_id, organization_id, sender_id, body)
values (:'conv', '10000000-0000-0000-0000-00000000000b', auth.uid(), 'DEMO forged org');
reset role;
select pg_temp.check((select organization_id from public.messages where body = 'DEMO forged org') = '10000000-0000-0000-0000-00000000000a',
  'a message takes its organization from the conversation, not from the client');
select pg_temp.check((select count(*) from public.notifications where link like '/app/10000000-0000-0000-0000-00000000000b%') = 0,
  'no staff notification links into another organization');

-- ---- sibling credit: same family allowed, other family refused ----------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a3', null, null, current_date + 10, null)).id as inv_sib \gset
select public.add_invoice_line(:'inv_sib', 'tuition', 'DEMO', 1, 10000, null, null);
select public.issue_invoice(:'inv_sib');
select (public.create_draft_invoice('50000000-0000-0000-0000-0000000000a2', null, null, current_date + 10, null)).id as inv_other \gset
select public.add_invoice_line(:'inv_other', 'tuition', 'DEMO', 1, 10000, null, null);
select public.issue_invoice(:'inv_other');
select (public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','70000000-0000-0000-0000-0000000000a1',
  20000, current_date, null, '[]')).id as pay \gset
select pg_temp.check((select (public.apply_payment_credit(:'pay', :'inv_sib', 5000)).amount_minor) = 5000,
  'credit of a payment by the mother settles her other child''s invoice');
select pg_temp.throws(format($$select public.apply_payment_credit(%L, %L, 5000)$$, :'pay', :'inv_other'),
  'BH_CREDIT_OTHER_FAMILY', 'credit never moves to another family''s child');
select pg_temp.throws(format($$select public.record_payment('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a',
  '50000000-0000-0000-0000-0000000000a1',null,'70000000-0000-0000-0000-0000000000a1',100,current_date,null,
  jsonb_build_array(jsonb_build_object('invoice_id', %L, 'amount_minor', 100)))$$, :'inv_other'),
  'BH_ALLOCATION_EXCEEDS_BALANCE', 'a payment for one child cannot be allocated to another child''s invoice');
reset role;

rollback;
