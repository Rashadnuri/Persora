-- =============================================================================
-- Presora 1600 — kindergarten media gallery, guardian media consent and moderation.
-- Validated on PostgreSQL 16 by scripts/db/test.sh (supabase/tests/40_media.test.sql).
--
-- Principles
--   * Media is private by default. Nothing is public until a reviewer publishes it.
--   * Originals live in a PRIVATE bucket under randomised paths. The public site only
--     ever sees derivatives (resized WebP / transcoded MP4 + poster) that the publish
--     worker copies into the public bucket under a random, per-publication token.
--     Unpublishing rotates the token and queues the public objects for deletion,
--     so an old public URL stops working and cannot be guessed back.
--   * Identifiable children: an item flagged `contains_identifiable_children` can be
--     published only when every tagged child has an active PUBLIC-MARKETING media
--     consent from a legal guardian. General marketing consent (public.consents
--     kind='marketing') and the legacy boolean children.media_consent are NOT consent
--     to publish a child and are never consulted here.
--   * Four-eyes: a child-identifying item cannot be published by the person who uploaded it.
--   * Revoking consent unpublishes every public item showing that child, immediately.
--   * Status transitions happen only through SECURITY DEFINER RPCs, which audit
--     a domain verb; row-level triggers audit every insert/update/delete as well.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
create type public.media_type               as enum ('photo','video');
create type public.media_source             as enum ('upload','youtube','vimeo');
create type public.media_publication_status as enum ('draft','pending_review','published','unpublished','rejected');
create type public.media_consent_scope      as enum ('internal_portal','public_marketing');

-- -----------------------------------------------------------------------------
-- 2. Permissions (separate staff and administrator capabilities)
-- -----------------------------------------------------------------------------
insert into public.permissions (key, description) values
 ('media.read',            'View the media library'),
 ('media.upload',          'Upload media, edit own drafts, submit for review'),
 ('media.publish',         'Review, publish, unpublish, reorder, set cover and delete media'),
 ('media.consent.manage',  'Record and revoke guardian media consent');

insert into public.role_permissions (role, permission) values
 ('owner','media.read'), ('owner','media.upload'), ('owner','media.publish'), ('owner','media.consent.manage'),
 ('admin','media.read'), ('admin','media.upload'), ('admin','media.publish'), ('admin','media.consent.manage'),
 ('branch_manager','media.read'), ('branch_manager','media.upload'), ('branch_manager','media.publish'),
 ('admissions','media.read'), ('admissions','media.upload'),
 ('teacher','media.read'), ('teacher','media.upload'),
 ('assistant','media.read');

comment on column public.children.media_consent is
  'DEPRECATED (0002): not consulted for publication. Public use of a child''s image requires an active public_marketing row in public.media_consents.';

-- -----------------------------------------------------------------------------
-- 3. Tables
-- -----------------------------------------------------------------------------
-- Categories: system categories (organization_id null) + organization-defined ones.
create table public.media_categories (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  media_type      public.media_type not null,
  key             text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  label           jsonb not null check (private.has_az(label)),
  sort            int not null default 100,
  created_at      timestamptz not null default now(),
  unique nulls not distinct (organization_id, media_type, key)
);

create table public.kindergarten_media (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null,
  branch_id              uuid not null,
  media_type             public.media_type not null,
  source                 public.media_source not null default 'upload',
  category_id            uuid not null references public.media_categories(id),
  title                  jsonb not null default '{}'::jsonb,
  description            jsonb not null default '{}'::jsonb,
  alt_text               jsonb not null default '{}'::jsonb,
  -- private bucket object keys: {org}/{branch}/{random uuid}/original.{ext}
  storage_path           text,
  thumbnail_path         text,      -- private poster/thumbnail generated at upload
  external_video_url     text,
  external_video_id      text,
  mime_type              text,
  byte_size              bigint,
  width                  int check (width  is null or width  > 0),
  height                 int check (height is null or height > 0),
  duration_seconds       numeric(8,2) check (duration_seconds is null or duration_seconds > 0),
  -- public delivery, written by the publish worker (service role) only
  public_token           uuid,
  public_variants        jsonb,     -- {"w640": "{token}/w640.webp", "w1600": "...", "poster": "..."}
  display_order          int not null default 0,
  is_featured            boolean not null default false,
  publication_status     public.media_publication_status not null default 'draft',
  contains_identifiable_children boolean not null default true,  -- conservative default: reviewer must clear it
  uploaded_by            uuid references public.profiles(id),
  submitted_at           timestamptz,
  reviewed_by            uuid references public.profiles(id),
  reviewed_at            timestamptz,
  review_note            text,
  published_at           timestamptz,
  unpublished_at         timestamptz,
  deleted_at             timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id) on delete cascade,
  unique (id, organization_id),
  -- source / type consistency
  check (media_type = 'video' or source = 'upload'),
  check ((source = 'upload') = (storage_path is not null)),
  check ((source = 'upload') = (external_video_url is null)),
  check (source = 'upload' or external_video_id ~ '^[A-Za-z0-9_-]{6,20}$'),
  -- embeds only from allow-listed hosts, https only
  check (source <> 'youtube' or external_video_url ~ '^https://(www\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)/'),
  check (source <> 'vimeo'   or external_video_url ~ '^https://(www\.|player\.)?vimeo\.com/'),
  -- private object keys must sit under the owning organization and branch
  check (storage_path is null or storage_path like organization_id::text || '/' || branch_id::text || '/%'),
  check (thumbnail_path is null or thumbnail_path like organization_id::text || '/' || branch_id::text || '/%'),
  -- MIME allow-list and size limits (mirrored by bucket settings and the client validator)
  check (source <> 'upload' or (media_type = 'photo' and mime_type in ('image/jpeg','image/png','image/webp','image/heic','image/heif'))
                            or (media_type = 'video' and mime_type in ('video/mp4','video/webm','video/quicktime'))),
  check (source <> 'upload' or (media_type = 'photo' and byte_size between 1 and 15728640)
                            or (media_type = 'video' and byte_size between 1 and 262144000)),
  check (publication_status <> 'published' or private.has_az(title)),
  check (not is_featured or media_type = 'photo')
);
create index on public.kindergarten_media (branch_id, publication_status, display_order) where deleted_at is null;
create index on public.kindergarten_media (organization_id, publication_status) where deleted_at is null;
create unique index kindergarten_media_one_cover on public.kindergarten_media (branch_id)
  where is_featured and deleted_at is null;
create unique index kindergarten_media_token on public.kindergarten_media (public_token) where public_token is not null;

-- Identifiable children shown in an item (tagged by staff, checked by the reviewer).
create table public.media_subjects (
  media_id        uuid not null,
  child_id        uuid not null,
  organization_id uuid not null,
  tagged_by       uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  primary key (media_id, child_id),
  foreign key (media_id, organization_id) references public.kindergarten_media(id, organization_id) on delete cascade,
  foreign key (child_id, organization_id) references public.children(id, organization_id) on delete cascade
);
create index on public.media_subjects (child_id);

-- Guardian media consent, per child, per guardian, per scope. Append-only; revocation is a timestamp.
create table public.media_consents (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  child_id        uuid not null,
  guardian_id     uuid not null,
  scope           public.media_consent_scope not null,
  policy_version  text not null,
  evidence        text not null check (length(evidence) between 3 and 500),  -- e.g. "signed form, 2026-09-01"
  granted_at      timestamptz not null default now(),
  recorded_by     uuid references public.profiles(id),
  revoked_at      timestamptz,
  revoked_by      uuid references public.profiles(id),
  revoke_reason   text,
  foreign key (child_id, organization_id) references public.children(id, organization_id) on delete cascade,
  foreign key (child_id, guardian_id) references public.child_guardians(child_id, guardian_id) on delete cascade,
  check (revoked_at is null or revoked_at >= granted_at)
);
create unique index media_consents_one_active on public.media_consents (child_id, guardian_id, scope) where revoked_at is null;

-- Objects the storage worker must delete (unpublish => public derivatives; delete => everything).
create table public.media_storage_queue (
  id           bigint generated always as identity primary key,
  media_id     uuid not null,
  bucket_id    text not null,
  object_path  text not null,
  reason       text not null,
  enqueued_at  timestamptz not null default now(),
  processed_at timestamptz
);
create index on public.media_storage_queue (enqueued_at) where processed_at is null;

-- -----------------------------------------------------------------------------
-- 4. Helpers
-- -----------------------------------------------------------------------------
-- Media permission for a branch, including classroom-scoped roles (teachers upload too).
create or replace function private.has_media_perm(p_org uuid, p_branch uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_members m
    join public.organizations o     on o.id = m.organization_id
    join public.member_roles r      on r.member_id = m.id
    join public.role_permissions rp on rp.role = r.role and rp.permission = p_perm
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (r.branch_id is null or r.branch_id = p_branch)
      and (o.status in ('pending_verification','active') or p_perm like '%.read')
  )
$$;

-- A child may appear in PUBLIC media only with an active public_marketing consent from an active legal
-- guardian, and no active legal guardian has revoked (and not re-granted) that consent.
create or replace function private.child_public_consent_ok(p_child uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
           select 1 from public.media_consents c
           join public.child_guardians cg on cg.child_id = c.child_id and cg.guardian_id = c.guardian_id
           where c.child_id = p_child and c.scope = 'public_marketing' and c.revoked_at is null
             and cg.is_active and cg.is_legal_guardian)
     and not exists (
           select 1 from public.media_consents c
           join public.child_guardians cg on cg.child_id = c.child_id and cg.guardian_id = c.guardian_id
           where c.child_id = p_child and c.scope = 'public_marketing' and c.revoked_at is not null
             and cg.is_active and cg.is_legal_guardian
             and not exists (select 1 from public.media_consents c2
                             where c2.child_id = c.child_id and c2.guardian_id = c.guardian_id
                               and c2.scope = 'public_marketing' and c2.revoked_at is null
                               and c2.granted_at > c.revoked_at))
$$;

create or replace function private.media_publishable(p_media uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when not m.contains_identifiable_children then true
              else exists (select 1 from public.media_subjects s where s.media_id = m.id)
                   and not exists (select 1 from public.media_subjects s
                                   where s.media_id = m.id and not private.child_public_consent_ok(s.child_id))
         end
  from public.kindergarten_media m where m.id = p_media
$$;

create or replace function private.media_audit(p_media public.kindergarten_media, p_action text, p_note text)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_user_id, organization_id, action, entity_type, entity_id, after, request_id)
  values ((select auth.uid()), p_media.organization_id, p_action, 'kindergarten_media', p_media.id::text,
          jsonb_build_object('status', p_media.publication_status, 'note', p_note,
                             'contains_identifiable_children', p_media.contains_identifiable_children),
          current_setting('request.headers', true)::jsonb->>'x-request-id')
$$;

-- Queue removal of the public derivatives of an item and forget its public token.
create or replace function private.media_withdraw_public(p_media public.kindergarten_media, p_reason text)
returns void language sql security definer set search_path = '' as $$
  insert into public.media_storage_queue (media_id, bucket_id, object_path, reason)
  select p_media.id, 'kindergarten-media-public', v.value, p_reason
  from jsonb_each_text(coalesce(p_media.public_variants, '{}'::jsonb)) v
$$;

-- -----------------------------------------------------------------------------
-- 5. Guards (triggers)
-- -----------------------------------------------------------------------------
-- Status changes and public-delivery columns are reserved for the RPCs below / the service role.
create or replace function private.guard_media() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_rpc boolean := coalesce(current_setting('presora.media_rpc', true), '') = 'on';
        v_service boolean := coalesce((select auth.jwt())->>'role', '') = 'service_role' or current_setting('role', true) = 'service_role';
begin
  if tg_op = 'INSERT' then
    if new.publication_status not in ('draft','pending_review') and not v_service then
      raise exception 'media must start as draft or pending_review' using errcode = 'insufficient_privilege';
    end if;
    if (new.public_token is not null or new.public_variants is not null or new.is_featured) and not v_service then
      raise exception 'public delivery fields are set by the publish worker' using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if new.publication_status is distinct from old.publication_status and not (v_rpc or v_service) then
    raise exception 'use submit_media_for_review / review_media / unpublish_media / delete_media'
      using errcode = 'insufficient_privilege';
  end if;
  if (new.public_variants is distinct from old.public_variants or new.public_token is distinct from old.public_token)
     and not (v_rpc or v_service) then
    raise exception 'public delivery fields are set by the publish worker' using errcode = 'insufficient_privilege';
  end if;
  if (new.is_featured is distinct from old.is_featured or new.display_order is distinct from old.display_order
      or new.deleted_at is distinct from old.deleted_at) and not (v_rpc or v_service) then
    raise exception 'use set_media_cover / reorder_media / delete_media' using errcode = 'insufficient_privilege';
  end if;
  if old.deleted_at is not null and not v_service then
    raise exception 'deleted media cannot be modified' using errcode = 'insufficient_privilege';
  end if;
  -- Once child-identifying, an item stays so: clearing the flag requires a fresh review.
  if old.contains_identifiable_children and not new.contains_identifiable_children
     and new.publication_status = 'published' then
    raise exception 'clear the children flag before publication, not on a published item';
  end if;
  -- The source file cannot be swapped under a published item.
  if old.publication_status = 'published' and (new.storage_path is distinct from old.storage_path
      or new.external_video_url is distinct from old.external_video_url) then
    raise exception 'replace media by uploading a new item';
  end if;
  -- Last line of defence for consent, whatever path set the status.
  if new.publication_status = 'published' and new.contains_identifiable_children and not exists (
       select 1 from public.media_subjects s where s.media_id = new.id) then
    raise exception 'tag every identifiable child before publishing';
  end if;
  if new.publication_status = 'published' and new.contains_identifiable_children and exists (
       select 1 from public.media_subjects s where s.media_id = new.id and not private.child_public_consent_ok(s.child_id)) then
    raise exception 'a tagged child has no active public media consent';
  end if;
  return new;
end $$;
create trigger guard before insert or update on public.kindergarten_media
  for each row execute function private.guard_media();
create trigger touch before update on public.kindergarten_media
  for each row execute function private.touch_updated_at();

-- Tagging a child on a published item without consent withdraws the item at once.
create or replace function private.on_media_subject() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media;
begin
  select * into v from public.kindergarten_media where id = new.media_id;
  if v.publication_status = 'published' and not private.child_public_consent_ok(new.child_id) then
    perform set_config('presora.media_rpc', 'on', true);
    perform private.media_withdraw_public(v, 'child tagged without consent');
    update public.kindergarten_media
       set publication_status = 'unpublished', unpublished_at = now(), public_token = null, public_variants = null,
           contains_identifiable_children = true, review_note = 'Unpublished: child tagged without public consent'
     where id = v.id returning * into v;
    perform set_config('presora.media_rpc', 'off', true);
    perform private.media_audit(v, 'media.unpublish.auto', 'child tagged without public consent');
  end if;
  return new;
end $$;
create trigger subject_consent after insert on public.media_subjects
  for each row execute function private.on_media_subject();

-- Consent rows: guardian must be linked to the child; revocation withdraws public media immediately.
create or replace function private.on_media_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media;
begin
  if tg_op = 'UPDATE' and (new.child_id, new.guardian_id, new.scope, new.granted_at, new.evidence)
       is distinct from (old.child_id, old.guardian_id, old.scope, old.granted_at, old.evidence) then
    raise exception 'consent records are append-only; revoke and record a new one';
  end if;
  if tg_op = 'UPDATE' and old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'a revocation cannot be undone; record a new consent';
  end if;
  if new.scope = 'public_marketing' and not private.child_public_consent_ok(new.child_id) then
    perform set_config('presora.media_rpc', 'on', true);
    for v in
      select m.* from public.kindergarten_media m
      join public.media_subjects s on s.media_id = m.id
      where s.child_id = new.child_id and m.publication_status = 'published'
    loop
      perform private.media_withdraw_public(v, 'consent revoked');
      update public.kindergarten_media
         set publication_status = 'unpublished', unpublished_at = now(), public_token = null, public_variants = null,
             is_featured = false, review_note = 'Unpublished: guardian consent revoked'
       where id = v.id returning * into v;
      perform private.media_audit(v, 'media.unpublish.consent_revoked', null);
    end loop;
    perform set_config('presora.media_rpc', 'off', true);
  end if;
  return new;
end $$;
create trigger consent_effects after insert or update on public.media_consents
  for each row execute function private.on_media_consent();

create trigger audit after insert or update or delete on public.kindergarten_media
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.media_subjects
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.media_consents
  for each row execute function private.audit_row();
create trigger audit after insert or update or delete on public.media_categories
  for each row execute function private.audit_row();
create trigger no_delete before delete on public.media_consents
  for each row execute function private.block_delete();

-- -----------------------------------------------------------------------------
-- 6. Workflow RPCs
-- -----------------------------------------------------------------------------
create or replace function private.media_for_update(p_id uuid)
returns public.kindergarten_media language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media;
begin
  select * into v from public.kindergarten_media where id = p_id and deleted_at is null for update;
  if not found then raise exception 'media not found' using errcode = 'no_data_found'; end if;
  return v;
end $$;

create or replace function public.submit_media_for_review(p_id uuid)
returns public.kindergarten_media language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media := private.media_for_update(p_id);
begin
  if not (private.has_media_perm(v.organization_id, v.branch_id, 'media.publish')
          or (v.uploaded_by = (select auth.uid()) and private.has_media_perm(v.organization_id, v.branch_id, 'media.upload'))) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.publication_status not in ('draft','rejected','unpublished') then
    raise exception 'only drafts, rejected or unpublished items can be submitted';
  end if;
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media set publication_status = 'pending_review', submitted_at = now(), review_note = null
   where id = v.id returning * into v;
  perform set_config('presora.media_rpc', 'off', true);
  perform private.media_audit(v, 'media.submit', null);
  return v;
end $$;

-- p_decision: 'publish' | 'reject'. Publishing sets status; the publish worker then writes derivatives.
create or replace function public.review_media(p_id uuid, p_decision text, p_note text default null)
returns public.kindergarten_media language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media := private.media_for_update(p_id);
begin
  if not private.has_media_perm(v.organization_id, v.branch_id, 'media.publish') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.publication_status <> 'pending_review' then
    raise exception 'only items pending review can be reviewed';
  end if;
  if p_decision = 'reject' then
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'a rejection needs a note'; end if;
    perform set_config('presora.media_rpc', 'on', true);
    update public.kindergarten_media set publication_status = 'rejected', reviewed_by = (select auth.uid()),
           reviewed_at = now(), review_note = p_note where id = v.id returning * into v;
    perform set_config('presora.media_rpc', 'off', true);
    perform private.media_audit(v, 'media.reject', p_note);
    return v;
  elsif p_decision <> 'publish' then
    raise exception 'decision must be publish or reject';
  end if;
  if v.contains_identifiable_children and v.uploaded_by = (select auth.uid()) then
    raise exception 'child-identifying media must be published by a different reviewer' using errcode = 'insufficient_privilege';
  end if;
  if v.contains_identifiable_children and not exists (select 1 from public.media_subjects s where s.media_id = v.id) then
    raise exception 'tag every identifiable child before publishing';
  end if;
  if not private.media_publishable(v.id) then
    raise exception 'consent missing for at least one tagged child';
  end if;
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media
     set publication_status = 'published', reviewed_by = (select auth.uid()), reviewed_at = now(),
         review_note = p_note, published_at = now(), unpublished_at = null, public_token = gen_random_uuid()
   where id = v.id returning * into v;
  perform set_config('presora.media_rpc', 'off', true);
  perform private.media_audit(v, 'media.publish', p_note);
  return v;
end $$;

create or replace function public.unpublish_media(p_id uuid, p_reason text)
returns public.kindergarten_media language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media := private.media_for_update(p_id);
begin
  if not private.has_media_perm(v.organization_id, v.branch_id, 'media.publish') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.publication_status <> 'published' then raise exception 'item is not published'; end if;
  perform private.media_withdraw_public(v, 'unpublished');
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media
     set publication_status = 'unpublished', unpublished_at = now(), public_token = null, public_variants = null,
         is_featured = false, review_note = p_reason
   where id = v.id returning * into v;
  perform set_config('presora.media_rpc', 'off', true);
  perform private.media_audit(v, 'media.unpublish', p_reason);
  return v;
end $$;

-- Soft delete: row kept for the audit trail, every stored object queued for removal.
create or replace function public.delete_media(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media := private.media_for_update(p_id);
begin
  if not (private.has_media_perm(v.organization_id, v.branch_id, 'media.publish')
          or (v.uploaded_by = (select auth.uid()) and v.publication_status in ('draft','rejected')
              and private.has_media_perm(v.organization_id, v.branch_id, 'media.upload'))) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform private.media_withdraw_public(v, 'deleted');
  insert into public.media_storage_queue (media_id, bucket_id, object_path, reason)
  select v.id, 'kindergarten-media', p, 'deleted' from unnest(array[v.storage_path, v.thumbnail_path]) p where p is not null;
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media
     set deleted_at = now(), publication_status = case when publication_status = 'published' then 'unpublished'
                                                       else publication_status end,
         public_token = null, public_variants = null, is_featured = false, review_note = p_reason
   where id = v.id returning * into v;
  perform set_config('presora.media_rpc', 'off', true);
  perform private.media_audit(v, 'media.delete', p_reason);
end $$;

create or replace function public.reorder_media(p_branch uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.branches where id = p_branch;
  if v_org is null or not private.has_media_perm(v_org, p_branch, 'media.publish') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from unnest(p_ids) i where not exists (
       select 1 from public.kindergarten_media m where m.id = i and m.branch_id = p_branch and m.deleted_at is null)) then
    raise exception 'every id must belong to this branch';
  end if;
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media m set display_order = o.n * 10
    from unnest(p_ids) with ordinality as o(id, n) where m.id = o.id;
  perform set_config('presora.media_rpc', 'off', true);
  insert into public.audit_log (actor_user_id, organization_id, action, entity_type, entity_id, after)
  values ((select auth.uid()), v_org, 'media.reorder', 'branches', p_branch::text, to_jsonb(p_ids));
end $$;

create or replace function public.set_media_cover(p_id uuid)
returns public.kindergarten_media language plpgsql security definer set search_path = '' as $$
declare v public.kindergarten_media := private.media_for_update(p_id);
begin
  if not private.has_media_perm(v.organization_id, v.branch_id, 'media.publish') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if v.media_type <> 'photo' then raise exception 'only a photo can be the cover'; end if;
  if v.contains_identifiable_children then raise exception 'the cover must not show identifiable children'; end if;
  perform set_config('presora.media_rpc', 'on', true);
  update public.kindergarten_media set is_featured = false
   where branch_id = v.branch_id and is_featured and id <> v.id;
  update public.kindergarten_media set is_featured = true where id = v.id returning * into v;
  perform set_config('presora.media_rpc', 'off', true);
  perform private.media_audit(v, 'media.cover', null);
  return v;
end $$;

-- Consent: recorded by an administrator (with evidence) and revocable by staff or by the guardian.
create or replace function public.record_media_consent(p_child uuid, p_guardian uuid, p_scope public.media_consent_scope,
                                                       p_policy_version text, p_evidence text)
returns public.media_consents language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_branch uuid; r public.media_consents;
begin
  select organization_id, branch_id into v_org, v_branch from public.children where id = p_child;
  if v_org is null or not private.has_media_perm(v_org, v_branch, 'media.consent.manage') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_scope = 'public_marketing' and not exists (
       select 1 from public.child_guardians where child_id = p_child and guardian_id = p_guardian
         and is_active and is_legal_guardian) then
    raise exception 'public media consent must come from an active legal guardian';
  end if;
  insert into public.media_consents (organization_id, child_id, guardian_id, scope, policy_version, evidence, recorded_by)
  values (v_org, p_child, p_guardian, p_scope, p_policy_version, p_evidence, (select auth.uid()))
  returning * into r;
  return r;
end $$;

create or replace function public.revoke_media_consent(p_consent uuid, p_reason text)
returns public.media_consents language plpgsql security definer set search_path = '' as $$
declare r public.media_consents;
begin
  select * into r from public.media_consents where id = p_consent and revoked_at is null for update;
  if not found then raise exception 'active consent not found'; end if;
  if not (private.has_media_perm(r.organization_id,
            (select branch_id from public.children where id = r.child_id), 'media.consent.manage')
          or exists (select 1 from public.guardians g where g.id = r.guardian_id and g.user_id = (select auth.uid()))) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  update public.media_consents set revoked_at = now(), revoked_by = (select auth.uid()), revoke_reason = p_reason
   where id = r.id returning * into r;
  return r;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Row-level security
-- -----------------------------------------------------------------------------
alter table public.media_categories    enable row level security;
alter table public.kindergarten_media  enable row level security;
alter table public.media_subjects      enable row level security;
alter table public.media_consents      enable row level security;
alter table public.media_storage_queue enable row level security;   -- service role only: no policies
alter table public.media_categories    force row level security;
alter table public.kindergarten_media  force row level security;
alter table public.media_subjects      force row level security;
alter table public.media_consents      force row level security;
alter table public.media_storage_queue force row level security;

create policy media_categories_read on public.media_categories for select to anon, authenticated
  using (organization_id is null or (select private.is_org_member(organization_id)));
create policy media_categories_write on public.media_categories for all to authenticated
  using (organization_id is not null and (select private.has_perm(organization_id, 'media.publish')))
  with check (organization_id is not null and (select private.has_perm(organization_id, 'media.publish')));

-- No public policy on the base table: the public reads the curated view in section 9.
create policy media_org_read on public.kindergarten_media for select to authenticated
  using (deleted_at is null and (select private.has_media_perm(organization_id, branch_id, 'media.read')));
create policy media_insert on public.kindergarten_media for insert to authenticated
  with check (uploaded_by = (select auth.uid())
              and (select private.has_media_perm(organization_id, branch_id, 'media.upload')));
create policy media_update_publisher on public.kindergarten_media for update to authenticated
  using ((select private.has_media_perm(organization_id, branch_id, 'media.publish')))
  with check ((select private.has_media_perm(organization_id, branch_id, 'media.publish')));
create policy media_update_own_draft on public.kindergarten_media for update to authenticated
  using (uploaded_by = (select auth.uid()) and publication_status in ('draft','rejected')
         and (select private.has_media_perm(organization_id, branch_id, 'media.upload')))
  with check (uploaded_by = (select auth.uid()) and publication_status in ('draft','rejected'));

create policy media_subjects_read on public.media_subjects for select to authenticated
  using (exists (select 1 from public.kindergarten_media m where m.id = media_id
                 and (select private.has_media_perm(m.organization_id, m.branch_id, 'media.read'))));
create policy media_subjects_write on public.media_subjects for insert to authenticated
  with check (exists (select 1 from public.kindergarten_media m where m.id = media_id and m.deleted_at is null
                      and ((select private.has_media_perm(m.organization_id, m.branch_id, 'media.publish'))
                           or (m.uploaded_by = (select auth.uid()) and m.publication_status in ('draft','rejected')))));
create policy media_subjects_delete on public.media_subjects for delete to authenticated
  using (exists (select 1 from public.kindergarten_media m where m.id = media_id and m.publication_status <> 'published'
                 and ((select private.has_media_perm(m.organization_id, m.branch_id, 'media.publish'))
                      or (m.uploaded_by = (select auth.uid()) and m.publication_status in ('draft','rejected')))));

-- Consent is visible to consent managers and to the guardian it belongs to. Writes go through the RPCs.
create policy media_consents_read on public.media_consents for select to authenticated
  using ((select private.has_perm(organization_id, 'media.consent.manage'))
         or exists (select 1 from public.guardians g where g.id = guardian_id and g.user_id = (select auth.uid())));

revoke insert, update, delete on public.media_consents from anon, authenticated;
revoke all on public.media_storage_queue from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Storage (Supabase Storage)
-- -----------------------------------------------------------------------------
-- Private originals + private thumbnails. Never public; read via short-lived signed URLs (staff UI).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('kindergarten-media', 'kindergarten-media', false, 262144000,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/webm','video/quicktime']),
-- Public derivatives only, written by the publish worker with the service role, path {public_token}/{variant}.
 ('kindergarten-media-public', 'kindergarten-media-public', true, 52428800,
  array['image/webp','image/jpeg','video/mp4']);

-- Path layout in the private bucket: {organization_id}/{branch_id}/{random uuid}/{file}
create or replace function private.media_path_allowed(p_name text, p_perm text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare f text[] := storage.foldername(p_name); v_org uuid; v_branch uuid;
begin
  if array_length(f, 1) <> 3 or f[3] !~ '^[0-9a-f-]{36}$' then return false; end if;
  begin v_org := f[1]::uuid; v_branch := f[2]::uuid; exception when others then return false; end;
  if not exists (select 1 from public.branches b where b.id = v_branch and b.organization_id = v_org) then
    return false;
  end if;
  return private.has_media_perm(v_org, v_branch, p_perm);
end $$;

create policy media_private_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'kindergarten-media' and (select private.media_path_allowed(name, 'media.upload')));
create policy media_private_read on storage.objects for select to authenticated
  using (bucket_id = 'kindergarten-media' and (select private.media_path_allowed(name, 'media.read')));
create policy media_private_delete on storage.objects for delete to authenticated
  using (bucket_id = 'kindergarten-media' and (select private.media_path_allowed(name, 'media.publish')));
-- No insert/update/delete policies for 'kindergarten-media-public': only the service role writes there.

-- -----------------------------------------------------------------------------
-- 9. Public read model
-- -----------------------------------------------------------------------------
-- Only published, delivered items of published listings. No storage paths, no uploader, no children data.
create view public.v_public_media with (security_barrier = true) as
select m.id, l.slug as listing_slug, m.media_type, m.source,
       c.key as category_key, c.label as category_label,
       m.title, m.description, m.alt_text,
       m.public_variants, m.external_video_id,
       m.width, m.height, m.duration_seconds, m.display_order, m.is_featured, m.published_at
from public.kindergarten_media m
join public.listings l          on l.branch_id = m.branch_id and l.status = 'published'
join public.media_categories c  on c.id = m.category_id
where m.publication_status = 'published' and m.deleted_at is null
  and (m.source <> 'upload' or m.public_variants is not null);
revoke all on public.v_public_media from public, anon, authenticated;
grant select on public.v_public_media to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. Function privileges
-- -----------------------------------------------------------------------------
revoke all on function private.has_media_perm(uuid,uuid,text), private.child_public_consent_ok(uuid),
  private.media_publishable(uuid), private.media_audit(public.kindergarten_media,text,text),
  private.media_withdraw_public(public.kindergarten_media,text), private.media_for_update(uuid),
  private.media_path_allowed(text,text) from public, anon, authenticated;
grant execute on function private.has_media_perm(uuid,uuid,text), private.media_path_allowed(text,text),
  private.child_public_consent_ok(uuid) to authenticated;
revoke execute on function public.submit_media_for_review(uuid), public.review_media(uuid,text,text),
  public.unpublish_media(uuid,text), public.delete_media(uuid,text), public.reorder_media(uuid,uuid[]),
  public.set_media_cover(uuid), public.record_media_consent(uuid,uuid,public.media_consent_scope,text,text),
  public.revoke_media_consent(uuid,text) from public, anon;
grant execute on function public.submit_media_for_review(uuid), public.review_media(uuid,text,text),
  public.unpublish_media(uuid,text), public.delete_media(uuid,text), public.reorder_media(uuid,uuid[]),
  public.set_media_cover(uuid), public.record_media_consent(uuid,uuid,public.media_consent_scope,text,text),
  public.revoke_media_consent(uuid,text) to authenticated;

-- -----------------------------------------------------------------------------
-- 11. Seed: system categories (platform taxonomy, not demo data)
-- -----------------------------------------------------------------------------
insert into public.media_categories (organization_id, media_type, key, label, sort) values
 (null,'photo','overview',    '{"az":"Ümumi görünüş","ru":"Общий вид","en":"Overview"}', 10),
 (null,'photo','classrooms',  '{"az":"Siniflər və interyer","ru":"Классы и интерьер","en":"Classrooms & interiors"}', 20),
 (null,'photo','outdoor',     '{"az":"Açıq meydança","ru":"Игровая площадка","en":"Outdoor playground"}', 30),
 (null,'photo','learning',    '{"az":"Təhsil məkanları","ru":"Учебные пространства","en":"Educational spaces"}', 40),
 (null,'photo','dining',      '{"az":"Yeməkxana və mətbəx","ru":"Столовая и кухня","en":"Dining & kitchen"}', 50),
 (null,'photo','activity',    '{"az":"Fəaliyyət otaqları","ru":"Кабинеты занятий","en":"Activity rooms"}', 60),
 (null,'photo','facilities',  '{"az":"İmkanlar və şərait","ru":"Удобства","en":"Facilities & amenities"}', 70),
 (null,'photo','events',      '{"az":"Tədbirlər","ru":"Мероприятия","en":"Events & activities"}', 80),
 (null,'video','introduction','{"az":"Tanıtım","ru":"Знакомство","en":"Introduction"}', 10),
 (null,'video','virtual_tour','{"az":"Virtual tur","ru":"Виртуальный тур","en":"Virtual tour"}', 20),
 (null,'video','classroom_tour','{"az":"Sinif turu","ru":"Тур по классу","en":"Classroom tour"}', 30),
 (null,'video','learning',    '{"az":"Təhsil fəaliyyəti","ru":"Обучение","en":"Educational activities"}', 40),
 (null,'video','events',      '{"az":"Tədbirlər və xüsusi proqramlar","ru":"События и программы","en":"Events & special programmes"}', 50);

-- Legacy listing photos become reviewed, child-free overview items only after a human re-review:
-- they are copied as drafts flagged contains_identifiable_children (the conservative default).
insert into public.kindergarten_media (organization_id, branch_id, media_type, source, category_id, title, alt_text,
                                       storage_path, mime_type, byte_size, display_order, publication_status)
select lm.organization_id, l.branch_id, 'photo', 'upload',
       (select id from public.media_categories where organization_id is null and media_type = 'photo' and key = 'overview'),
       lm.alt_text, lm.alt_text, lm.organization_id || '/' || l.branch_id || '/' || gen_random_uuid() || '/legacy-' || lm.id,
       'image/jpeg', 1, lm.sort, 'draft'
from public.listing_media lm join public.listings l on l.id = lm.listing_id;
-- (A one-off copy job moves the objects to the new keys before listing_media is dropped in a later migration.)
