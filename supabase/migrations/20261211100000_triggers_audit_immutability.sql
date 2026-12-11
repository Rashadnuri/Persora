-- Presora migration 1000_triggers_audit_immutability — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 1346-1427).
-- 13. Triggers: updated_at, profiles, audit
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','branches','organization_members','listings','inquiries',
                           'visit_requests','children','guardians','enrollments','invoices','support_tickets',
                           'daily_reports','attendance_records'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
end $$;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, phone, email, full_name, locale)
  values (new.id, new.phone, new.email, new.raw_user_meta_data->>'full_name',
          coalesce(nullif(new.raw_user_meta_data->>'locale',''), 'az'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
begin
  insert into public.audit_log (actor_user_id, organization_id, action, entity_type, entity_id, before, after, request_id)
  values ((select auth.uid()),
          coalesce((v_new->>'organization_id')::uuid, (v_old->>'organization_id')::uuid),
          tg_op, tg_table_name, coalesce(v_new->>'id', v_old->>'id'),
          v_old, v_new, current_setting('request.headers', true)::jsonb->>'x-request-id');
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['organizations','organization_members','member_roles','children','child_health',
                           'child_guardians','enrollments','invoices','invoice_lines','payments',
                           'payment_allocations','fee_plans','discounts','payment_methods','reviews',
                           'platform_admins','listings'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- Finance immutability: issued invoices cannot change amounts; only status->void and paid_minor (via recompute).
create or replace function private.guard_invoice() returns trigger
language plpgsql as $$
begin
  if old.status <> 'draft' then
    if new.total_minor <> old.total_minor or new.subtotal_minor <> old.subtotal_minor
       or new.discount_minor <> old.discount_minor or new.child_id <> old.child_id
       or new.number is distinct from old.number or new.due_date <> old.due_date then
      raise exception using errcode = 'P0001', message = 'BH_INVOICE_IMMUTABLE';
    end if;
    if old.status = 'void' and new.status <> 'void' then
      raise exception using errcode = 'P0001', message = 'BH_INVOICE_VOID_FINAL';
    end if;
  end if;
  return new;
end $$;
create trigger guard_invoice before update on public.invoices for each row execute function private.guard_invoice();

create or replace function private.block_delete() returns trigger
language plpgsql as $$ begin raise exception using errcode = 'P0001', message = 'BH_DELETE_FORBIDDEN'; end $$;
create or replace function private.block_issued_invoice_delete() returns trigger
language plpgsql as $$ begin
  if old.status <> 'draft' then raise exception using errcode = 'P0001', message = 'BH_DELETE_FORBIDDEN'; end if;
  return old;
end $$;
create trigger no_delete before delete on public.invoices for each row execute function private.block_issued_invoice_delete();
do $$
declare t text;
begin
  foreach t in array array['payments','payment_allocations','audit_log'] loop
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.block_delete()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
