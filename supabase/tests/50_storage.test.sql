-- File authorization: storage.objects policies + the shared storage_allowed() check used by the API.
begin;
\ir harness/fixtures.sql

create temp table p (k text primary key, v text) on commit drop;
grant all on p to authenticated, anon;
insert into p values
 ('teacher_doc', '10000000-0000-0000-0000-00000000000a/52000000-0000-0000-0000-0000000000a2/' || gen_random_uuid() || '.pdf'),
 ('child1_doc',  '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.pdf'),
 ('child2_doc',  '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a2/' || gen_random_uuid() || '.pdf'),
 ('daily1',      '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/2026-12-09/' || gen_random_uuid() || '.jpg'),
 ('daily1_unpublished', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/2026-12-10/' || gen_random_uuid() || '.jpg'),
 ('guessable',   '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/passport.pdf'),
 ('logo_a',      '10000000-0000-0000-0000-00000000000a/81000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.png'),
 ('logo_b_in_a', '10000000-0000-0000-0000-00000000000b/81000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.png');

-- objects as uploaded earlier (superuser fixture)
insert into storage.objects (bucket_id, name) select 'child-documents', v from p where k in ('child1_doc','child2_doc');
insert into storage.objects (bucket_id, name) select 'daily-media', v from p where k in ('daily1','daily1_unpublished');
insert into public.daily_reports (organization_id, branch_id, classroom_id, child_id, date, status, media_paths) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-09','published',
  array[(select v from p where k = 'daily1')]),
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','50000000-0000-0000-0000-0000000000a1','2026-12-10','draft',
  array[(select v from p where k = 'daily1_unpublished')]);

-- ---- Teacher documents ---------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.can_access_object('teacher-documents', (select v from p where k = 'teacher_doc')), 'teacher reads own document');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check(not public.can_access_object('teacher-documents', (select v from p where k = 'teacher_doc')), 'colleague cannot read another teacher''s document');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check(public.can_access_object('teacher-documents', (select v from p where k = 'teacher_doc'), 'delete'), 'admin (staff.manage) manages teacher documents');
reset role;

-- ---- Child documents -------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'child-documents') = 1, 'mother lists only her child''s documents');
select pg_temp.check(not public.can_access_object('child-documents', (select v from p where k = 'child2_doc')), 'mother cannot read another child''s document');
select pg_temp.check(not public.can_access_object('child-documents', (select v from p where k = 'child1_doc'), 'delete'), 'guardian cannot delete documents');
select pg_temp.check(not public.can_access_object('child-documents', (select v from p where k = 'guessable')), 'non-opaque (guessable) file names are refused');
insert into storage.objects (bucket_id, name) values ('child-documents',
  '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.pdf');
select pg_temp.check(true, 'guardian uploads a document for her own child');
select pg_temp.throws($$insert into storage.objects (bucket_id, name) values ('child-documents',
  '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a2/' || gen_random_uuid() || '.pdf')$$, '42501', 'guardian cannot upload to another child');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(not public.can_access_object('child-documents', (select v from p where k = 'child1_doc')), 'teacher (no child.manage) cannot read child documents');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from storage.objects) = 0, 'other tenant lists no objects');
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from storage.objects) = 0, 'anonymous lists no objects');
select pg_temp.throws($$insert into storage.objects (bucket_id, name) values ('child-documents',
  '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/' || gen_random_uuid() || '.pdf')$$, '42501', 'anonymous cannot upload');
reset role;

-- ---- Daily activity media: consent to upload, publication to share ------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(not public.can_access_object('daily-media', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/2026-12-11/'
  || gen_random_uuid() || '.jpg', 'write'), 'no upload of a child''s photo without internal media consent');
reset role;
insert into public.media_consents (organization_id, child_id, guardian_id, scope, policy_version, evidence) values
 ('10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','internal_portal','2026-09','DEMO signed form');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.can_access_object('daily-media', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a1/2026-12-11/'
  || gen_random_uuid() || '.jpg', 'write'), 'teacher uploads after consent is recorded');
select pg_temp.check(not public.can_access_object('daily-media', '10000000-0000-0000-0000-00000000000a/50000000-0000-0000-0000-0000000000a2/2026-12-11/'
  || gen_random_uuid() || '.jpg', 'write'), 'teacher cannot upload for a child outside her classroom');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check(public.can_access_object('daily-media', (select v from p where k = 'daily1')), 'mother sees media of a published report');
select pg_temp.check(not public.can_access_object('daily-media', (select v from p where k = 'daily1_unpublished')), 'mother does not see media of a draft report');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check(not public.can_access_object('daily-media', (select v from p where k = 'daily1')), 'another tenant''s guardian cannot read the media');
reset role;

-- ---- Finance documents ------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
create temp table pay on commit drop as select (public.report_payment('50000000-0000-0000-0000-0000000000a1','70000000-0000-0000-0000-0000000000a1',
  1000, current_date, 'DEMO')).id as id;
select pg_temp.check(public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/evidence/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf', 'write'), 'guardian attaches evidence to her pending payment');
select pg_temp.check(not public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/receipts/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf'), 'no receipt before confirmation');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select public.confirm_payment((select id from pay));
select pg_temp.check(not public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/receipts/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf', 'write'), 'receipts are never uploaded by clients');
select pg_temp.check(not public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/evidence/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf', 'delete'), 'financial documents cannot be deleted');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check(public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/receipts/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf'), 'guardian reads the receipt after confirmation');
select pg_temp.check(not public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/evidence/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf', 'write'), 'evidence is closed once the payment is confirmed');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check(not public.can_access_object('finance-documents', '10000000-0000-0000-0000-00000000000a/receipts/' || (select id from pay) || '/'
  || gen_random_uuid() || '.pdf'), 'grandmother without finance right cannot read receipts');
reset role;

-- ---- Listing media (public bucket, brand images only) -------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(public.can_access_object('listing-media', (select v from p where k = 'logo_a'), 'write'), 'owner uploads a logo for own listing');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(not public.can_access_object('listing-media', (select v from p where k = 'logo_a'), 'write'), 'other tenant cannot write to A''s listing folder');
select pg_temp.check(not public.can_access_object('listing-media', (select v from p where k = 'logo_b_in_a'), 'write'), 'cannot pair own org id with another org''s listing');
reset role;

-- ---- Bucket configuration ------------------------------------------------------------------------
select pg_temp.check((select bool_and(not public) from storage.buckets where id in ('teacher-documents','child-documents','daily-media','finance-documents','kindergarten-media')),
  'confidential buckets are private');
select pg_temp.check((select bool_and(file_size_limit is not null and allowed_mime_types is not null) from storage.buckets), 'every bucket has size and MIME limits');
rollback;
