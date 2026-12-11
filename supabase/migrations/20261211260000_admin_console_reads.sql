-- Platform console reads. Super admins manage platform roles and therefore need to see who holds
-- one; every other platform admin still sees only their own row (platform_admins_self).
create policy platform_admins_super_read on public.platform_admins for select to authenticated
  using ((select private.is_platform_admin(array['super_admin']::public.platform_role[])));
