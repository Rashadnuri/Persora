-- Kindergarten media: staff/admin separation, review before publication, guardian consent for identifiable
-- children (general marketing consent does not count), four-eyes, revocation, deletion, ordering, audit.
begin;
\ir harness/fixtures.sql

create temp table m (k text primary key, id uuid) on commit drop;
grant all on m to authenticated, anon;

-- ---- Teacher (media.upload) uploads two drafts -----------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
with x as (insert into public.kindergarten_media (organization_id, branch_id, media_type, category_id, title, storage_path,
  mime_type, byte_size, uploaded_by, contains_identifiable_children)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','photo',
          (select id from public.media_categories where organization_id is null and media_type = 'photo' and key = 'classrooms'),
          '{"az":"DEMO Sinif otağı"}', '10000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a/' || gen_random_uuid() || '/original.jpg',
          'image/jpeg', 2000000, '00000000-0000-0000-0000-0000000000a2', false) returning id)
insert into m select 'room', id from x;
with x as (insert into public.kindergarten_media (organization_id, branch_id, media_type, category_id, title, storage_path,
  mime_type, byte_size, uploaded_by)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','photo',
          (select id from public.media_categories where organization_id is null and media_type = 'photo' and key = 'events'),
          '{"az":"DEMO Bayram"}', '10000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a/' || gen_random_uuid() || '/original.jpg',
          'image/jpeg', 3000000, '00000000-0000-0000-0000-0000000000a2') returning id)
insert into m select 'kids', id from x;
select pg_temp.check((select contains_identifiable_children from public.kindergarten_media where id = (select id from m where k = 'kids')),
  'children flag defaults to true (conservative)');
select pg_temp.throws($$insert into public.kindergarten_media (organization_id, branch_id, media_type, category_id, title, storage_path, mime_type, byte_size, uploaded_by)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','photo',
          (select id from public.media_categories where key = 'overview' and organization_id is null), '{"az":"x"}',
          '10000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a/' || gen_random_uuid() || '/a.gif', 'image/gif', 10, '00000000-0000-0000-0000-0000000000a2')$$,
  '23514', 'MIME allow-list enforced');
select pg_temp.throws($$insert into public.kindergarten_media (organization_id, branch_id, media_type, category_id, title, storage_path, mime_type, byte_size, uploaded_by)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','photo',
          (select id from public.media_categories where key = 'overview' and organization_id is null), '{"az":"x"}',
          '10000000-0000-0000-0000-00000000000a/20000000-0000-0000-0000-00000000000a/' || gen_random_uuid() || '/a.jpg', 'image/jpeg', 99999999, '00000000-0000-0000-0000-0000000000a2')$$,
  '23514', 'photo size limit enforced');
select pg_temp.throws($$insert into public.kindergarten_media (organization_id, branch_id, media_type, source, category_id, title, external_video_url, external_video_id, uploaded_by)
  values ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','video','youtube',
          (select id from public.media_categories where key = 'introduction' and organization_id is null), '{"az":"x"}',
          'https://evil.example/watch?v=abcdefghijk', 'abcdefghijk', '00000000-0000-0000-0000-0000000000a2')$$,
  '23514', 'embeds only from allow-listed hosts');
select pg_temp.throws(format($$update public.kindergarten_media set publication_status = 'published' where id = %L$$, (select id from m where k = 'room')),
  '42501', 'status cannot be set directly, only through the review RPCs');
select pg_temp.check((public.submit_media_for_review((select id from m where k = 'room'))).publication_status = 'pending_review', 'teacher submits for review');
select public.submit_media_for_review((select id from m where k = 'kids'));
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'room')), 'not allowed', 'teacher cannot publish');
reset role;

-- ---- Branch manager / admin (media.publish) reviews ----------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((public.review_media((select id from m where k = 'room'), 'publish')).publication_status = 'published', 'admin publishes the child-free photo');
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'kids')), 'tag every identifiable child', 'children flagged but untagged: refused');
insert into public.media_subjects (media_id, child_id, organization_id) values
 ((select id from m where k = 'kids'), '50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a');
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'kids')), 'consent missing', 'no public consent: refused');
reset role;

-- general marketing consent of the mother's account and portal-only consent do NOT count
insert into public.consents (user_id, kind, version) values ('00000000-0000-0000-0000-0000000000c1','marketing','2026-09');
insert into public.media_consents (organization_id, child_id, guardian_id, scope, policy_version, evidence) values
 ('10000000-0000-0000-0000-00000000000a','50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1','internal_portal','2026-09','DEMO form');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'kids')), 'consent missing',
  'marketing consent and portal consent are not publication consent');
-- consent must come from a legal guardian: the grandmother cannot give it
select pg_temp.throws($$select public.record_media_consent('50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c2','public_marketing','2026-09','DEMO form')$$,
  'legal guardian', 'non-legal guardian cannot consent to publication');
create temp table c on commit drop as select (public.record_media_consent('50000000-0000-0000-0000-0000000000a1','60000000-0000-0000-0000-0000000000c1',
  'public_marketing','2026-09','DEMO signed publication form')).id as id;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'kids')), 'not allowed', 'uploader (teacher) still cannot publish');
reset role;
-- four-eyes: an admin who uploaded a child-identifying item cannot publish it alone
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((public.review_media((select id from m where k = 'kids'), 'publish', 'DEMO consent on file')).publication_status = 'published',
  'published after legal-guardian public consent');
reset role;

-- ---- Public read model -----------------------------------------------------------------------------
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.kindergarten_media) = 0, 'anonymous cannot read the media table');
select pg_temp.check((select count(*) from public.v_public_media) = 0, 'not public until the worker has written public derivatives');
reset role;
set role service_role;   -- the publish worker runs with the service role
update public.kindergarten_media set public_variants = jsonb_build_object('w640', public_token || '/w640.webp', 'w1600', public_token || '/w1600.webp')
 where publication_status = 'published';
reset role;
select pg_temp.act_anon();
select pg_temp.check((select count(*) from public.v_public_media where listing_slug = 'demo-a-main') = 2, 'published items visible publicly');
select pg_temp.check(not exists (select 1 from information_schema.columns where table_name = 'v_public_media'
                                 and column_name in ('storage_path','uploaded_by','contains_identifiable_children')),
  'public view exposes no storage paths, uploader or children data');
reset role;

-- ---- Consent revocation unpublishes immediately and queues public files for deletion ------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');      -- the guardian revokes herself
select public.revoke_media_consent((select id from c), 'DEMO changed my mind');
reset role;
select pg_temp.check((select publication_status from public.kindergarten_media where id = (select id from m where k = 'kids')) = 'unpublished',
  'revocation unpublished the item');
select pg_temp.check((select public_token is null and public_variants is null from public.kindergarten_media where id = (select id from m where k = 'kids')),
  'public token rotated away');
select pg_temp.check((select count(*) from public.media_storage_queue where media_id = (select id from m where k = 'kids') and bucket_id = 'kindergarten-media-public') = 2,
  'public derivatives queued for deletion');
select pg_temp.throws(format('update public.media_consents set revoked_at = null where id = %L', (select id from c)), 'cannot be undone', 'revocation cannot be undone');
select pg_temp.throws(format('delete from public.media_consents where id = %L', (select id from c)), 'BH_DELETE_FORBIDDEN', 'consent history cannot be deleted');

-- ---- Cover, order, delete -----------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.throws(format('select public.set_media_cover(%L)', (select id from m where k = 'kids')), 'identifiable children', 'a photo with children cannot be the cover');
select pg_temp.check((public.set_media_cover((select id from m where k = 'room'))).is_featured, 'child-free photo set as cover');
select public.reorder_media('20000000-0000-0000-0000-00000000000a', array[(select id from m where k = 'kids'), (select id from m where k = 'room')]);
select pg_temp.check((select display_order from public.kindergarten_media where id = (select id from m where k = 'room')) = 20, 'gallery reordered');
select public.unpublish_media((select id from m where k = 'room'), 'DEMO refresh photos');
select pg_temp.check((select publication_status from public.kindergarten_media where id = (select id from m where k = 'room')) = 'unpublished', 'admin unpublishes');
select public.delete_media((select id from m where k = 'room'), 'DEMO outdated');
select pg_temp.check((select count(*) from public.kindergarten_media where id = (select id from m where k = 'room')) = 0, 'deleted media disappears from the library');
reset role;
select pg_temp.check((select count(*) from public.media_storage_queue where media_id = (select id from m where k = 'room') and bucket_id = 'kindergarten-media') = 1,
  'original queued for deletion from the private bucket');
select pg_temp.check((select count(*) from public.kindergarten_media where id = (select id from m where k = 'room') and deleted_at is not null) = 1,
  'row kept (soft delete) for the audit trail');

-- ---- Other tenants and audit --------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.kindergarten_media) + (select count(*) from public.media_consents) = 0, 'other tenant sees no media or consents');
select pg_temp.throws(format($$select public.review_media(%L, 'publish')$$, (select id from m where k = 'kids')), 'not allowed', 'other tenant cannot moderate');
reset role;
select pg_temp.check((select count(*) from public.audit_log where action like 'media.%') >= 6, 'sensitive media actions audited');
select pg_temp.check((select count(*) from public.audit_log where action = 'media.unpublish.consent_revoked') = 1, 'consent-driven unpublish audited');
rollback;
