-- =============================================================================
-- Presora 2500 — contact messages and guardian menu access.
--  * The public contact form stores a support ticket (anonymous allowed) that platform
--    support handles in the admin console. No message is ever "sent" without being stored.
--  * Guardians read the menus of the branch their child attends.
-- =============================================================================

alter table public.support_tickets
  alter column opened_by drop not null,
  add column contact_name text check (contact_name is null or length(contact_name) between 2 and 120),
  add column contact_email citext check (contact_email is null or length(contact_email) <= 320),
  add constraint support_tickets_contact_present check (opened_by is not null or contact_email is not null);
alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
  check (category in ('complaint','technical','billing','account','safety','other','contact','onboarding'));

create or replace function public.submit_contact(p_role text, p_name text, p_email text, p_organization text, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_role not in ('parent','kindergarten','other') then raise exception using errcode = 'P0001', message = 'BH_VALIDATION'; end if;
  if coalesce(length(trim(p_name)), 0) not between 2 and 120
     or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 320
     or coalesce(length(trim(p_message)), 0) not between 10 and 2000 then
    raise exception using errcode = 'P0001', message = 'BH_VALIDATION';
  end if;
  insert into public.support_tickets (opened_by, category, subject, body, contact_name, contact_email, priority)
  values ((select auth.uid()), case when p_role = 'kindergarten' then 'onboarding' else 'contact' end,
          left(case p_role when 'kindergarten' then 'Bağça: ' when 'parent' then 'Valideyn: ' else 'Əlaqə: ' end
               || coalesce(nullif(trim(p_organization), ''), trim(p_name)), 200),
          trim(p_message), trim(p_name), lower(trim(p_email)), 'normal')
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.submit_contact(text, text, text, text, text) from public;
grant execute on function public.submit_contact(text, text, text, text, text) to anon, authenticated;

create policy menus_guardian_read on public.menus for select to authenticated
  using (exists (select 1 from public.child_guardians cg
                 join public.guardians g on g.id = cg.guardian_id and g.user_id = (select auth.uid())
                 join public.children ch on ch.id = cg.child_id and ch.deleted_at is null
                 where ch.branch_id = menus.branch_id and cg.is_active));
