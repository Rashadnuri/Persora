-- =============================================================================
-- Presora 1700 — secure file storage (Supabase Storage)
--
-- Bucket                 public  Path                                             Who
-- listing-media          yes     {org}/{listing}/{uuid}.{ext}                      brand/logo images only (write: listing.manage)
-- teacher-documents      no      {org}/{teacher}/{uuid}.{ext}                      staff.manage; the teacher themself
-- child-documents        no      {org}/{child}/{uuid}.{ext}                        child.manage staff; the child's guardians
-- daily-media            no      {org}/{child}/{yyyy-mm-dd}/{uuid}.{ext}           report authors; guardians only once the
--                                                                                  report referencing the file is published
-- finance-documents      no      {org}/{evidence|receipts|invoices}/{id}/{file}    finance.read; the paying guardian
-- kindergarten-media(+public)    see 1600 (moderated gallery)
--
-- Private files are delivered only through short-lived signed URLs created for a user whose
-- JWT passes these policies. Paths always start with a random or opaque id component, and
-- private buckets never serve anonymous requests, so a guessed path yields nothing.
-- Children's photographs belong in daily-media (private) or the moderated gallery (1600), never
-- in listing-media.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('listing-media',     'listing-media',     true,  5242880,  array['image/jpeg','image/png','image/webp','image/svg+xml']),
 ('teacher-documents', 'teacher-documents', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']),
 ('child-documents',   'child-documents',   false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']),
 ('daily-media',       'daily-media',       false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','video/mp4']),
 ('finance-documents', 'finance-documents', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']);

-- Active consent of the given scope from an active guardian (any scope check for internal use).
create or replace function private.child_consent_active(p_child uuid, p_scope public.media_consent_scope)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.media_consents c
                 join public.child_guardians cg on cg.child_id = c.child_id and cg.guardian_id = c.guardian_id and cg.is_active
                 where c.child_id = p_child and c.scope = p_scope and c.revoked_at is null)
$$;

create or replace function private.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin return p::uuid; exception when others then return null; end $$;

-- p_action: 'read' | 'write' | 'delete'
create or replace function private.storage_allowed(p_bucket text, p_name text, p_action text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  f text[] := storage.foldername(p_name);
  v_org uuid := private.try_uuid(f[1]);
  v_id uuid;
  t public.teachers; ch public.children; p public.payments; i public.invoices;
begin
  if v_org is null or (select auth.uid()) is null then return false; end if;
  -- the file name itself must be opaque (uuid-prefixed) to keep paths unguessable
  if storage.filename(p_name) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' then return false; end if;

  if p_bucket = 'listing-media' then
    v_id := private.try_uuid(f[2]);
    if array_length(f, 1) <> 2 or not exists (select 1 from public.listings l where l.id = v_id and l.organization_id = v_org) then
      return false;
    end if;
    return p_action = 'read' or private.has_perm(v_org, 'listing.manage');

  elsif p_bucket = 'teacher-documents' then
    v_id := private.try_uuid(f[2]);
    select * into t from public.teachers where id = v_id and organization_id = v_org and deleted_at is null;
    if array_length(f, 1) <> 2 or t.id is null then return false; end if;
    return private.has_perm(v_org, 'staff.manage', t.branch_id)
        or (p_action in ('read','write') and exists (select 1 from public.organization_members m
                                                     where m.id = t.member_id and m.user_id = (select auth.uid()) and m.status = 'active'));

  elsif p_bucket = 'child-documents' then
    v_id := private.try_uuid(f[2]);
    select * into ch from public.children where id = v_id and organization_id = v_org and deleted_at is null;
    if array_length(f, 1) <> 2 or ch.id is null then return false; end if;
    return private.has_perm(v_org, 'child.manage', ch.branch_id)
        or (p_action in ('read','write') and private.guardian_can(ch.id, 'view'));

  elsif p_bucket = 'daily-media' then
    v_id := private.try_uuid(f[2]);
    select * into ch from public.children where id = v_id and organization_id = v_org and deleted_at is null;
    if array_length(f, 1) <> 3 or ch.id is null or f[3] !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    if p_action = 'write' then
      -- privacy by design: no photos of a child without the guardians' internal (portal) media consent
      return private.has_child_perm(ch.id, 'daily_report.write') and private.child_consent_active(ch.id, 'internal_portal');
    elsif p_action = 'delete' then
      return private.has_child_perm(ch.id, 'daily_report.write');
    end if;
    return private.has_child_perm(ch.id, 'daily_report.read')
        or (private.guardian_can(ch.id, 'reports') and exists (
              select 1 from public.daily_reports r where r.child_id = ch.id and r.status = 'published'
                and p_name = any (r.media_paths)));

  elsif p_bucket = 'finance-documents' then
    v_id := private.try_uuid(f[3]);
    if array_length(f, 1) <> 3 or v_id is null then return false; end if;
    if p_action = 'delete' then return false; end if;                     -- financial records are retained
    if f[2] = 'evidence' then
      select * into p from public.payments where id = v_id and organization_id = v_org;
      if p.id is null then return false; end if;
      if p_action = 'write' then
        return (p.reported_by = (select auth.uid()) and p.status = 'pending_confirmation')
            or private.has_perm(v_org, 'finance.payment.record', p.branch_id);
      end if;
      return private.has_perm(v_org, 'finance.read', p.branch_id) or p.reported_by = (select auth.uid())
          or (p.child_id is not null and private.guardian_can(p.child_id, 'finance'));
    elsif f[2] = 'receipts' then
      select * into p from public.payments where id = v_id and organization_id = v_org and status in ('confirmed','voided');
      if p.id is null or p_action <> 'read' then return false; end if;    -- generated by the service, never uploaded
      return private.has_perm(v_org, 'finance.read', p.branch_id)
          or (p.child_id is not null and private.guardian_can(p.child_id, 'finance'));
    elsif f[2] = 'invoices' then
      select * into i from public.invoices where id = v_id and organization_id = v_org and status <> 'draft';
      if i.id is null or p_action <> 'read' then return false; end if;
      return private.has_perm(v_org, 'finance.read', i.branch_id) or private.guardian_can(i.child_id, 'finance');
    end if;
    return false;
  end if;
  return false;
end $$;

-- API pre-check before a signed URL is requested (the storage policies below enforce the same rule).
create or replace function public.can_access_object(p_bucket text, p_name text, p_action text default 'read')
returns boolean language sql stable security definer set search_path = '' as $$
  select p_action in ('read','write','delete') and private.storage_allowed(p_bucket, p_name, p_action)
$$;

create policy app_files_read on storage.objects for select to authenticated
  using (bucket_id in ('listing-media','teacher-documents','child-documents','daily-media','finance-documents')
         and (select private.storage_allowed(bucket_id, name, 'read')));
create policy app_files_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('listing-media','teacher-documents','child-documents','daily-media','finance-documents')
              and (select private.storage_allowed(bucket_id, name, 'write')));
create policy app_files_update on storage.objects for update to authenticated
  using (bucket_id in ('listing-media','teacher-documents','child-documents','daily-media')
         and (select private.storage_allowed(bucket_id, name, 'write')))
  with check (bucket_id in ('listing-media','teacher-documents','child-documents','daily-media')
              and (select private.storage_allowed(bucket_id, name, 'write')));
create policy app_files_delete on storage.objects for delete to authenticated
  using (bucket_id in ('listing-media','teacher-documents','child-documents','daily-media')
         and (select private.storage_allowed(bucket_id, name, 'delete')));
-- listing-media is a public bucket: object URLs are served without a policy, but listing the bucket is not.

revoke all on function private.child_consent_active(uuid, public.media_consent_scope), private.try_uuid(text),
  private.storage_allowed(text, text, text) from public, anon, authenticated;
grant execute on function private.storage_allowed(text, text, text), private.try_uuid(text) to authenticated;
revoke execute on function public.can_access_object(text, text, text) from public, anon;
grant execute on function public.can_access_object(text, text, text) to authenticated;
