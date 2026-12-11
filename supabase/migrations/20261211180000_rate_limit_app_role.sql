-- =============================================================================
-- Presora 1800 — rate limiting and the application server's database role.
--
-- presora_app is the LOGIN role the Next.js server connects with. It owns nothing, has no
-- table privileges and no BYPASSRLS: for every request the server opens a transaction and
-- `SET LOCAL ROLE authenticated` (or anon) with the claims of a JWT it has verified, so all
-- data access goes through the same RLS policies as any Supabase client.
-- The password is set out of band (Supabase SQL editor / secrets manager), never in a migration:
--   alter role presora_app with password '<from secrets manager>';
-- =============================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'presora_app') then
    create role presora_app login noinherit nobypassrls;
  end if;
end $$;
grant anon, authenticated to presora_app;
grant usage on schema private to presora_app;

-- Fixed-window counters. Keys are built by the server, e.g. 'auth.sign_in:ip:203.0.113.4'.
create table private.rate_limits (
  key               text primary key check (length(key) <= 200),
  window_started_at timestamptz not null,
  hits              int not null
);

create or replace function private.rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns table (allowed boolean, remaining int, retry_after_seconds int)
language plpgsql security definer set search_path = '' as $$
declare v_hits int; v_started timestamptz;
begin
  if p_limit < 1 or p_window_seconds < 1 then raise exception 'invalid rate limit'; end if;
  insert into private.rate_limits as r (key, window_started_at, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_started_at < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_started_at = case when r.window_started_at < now() - make_interval(secs => p_window_seconds)
                             then now() else r.window_started_at end
  returning r.hits, r.window_started_at into v_hits, v_started;
  -- opportunistic cleanup of stale windows
  if random() < 0.01 then
    delete from private.rate_limits where window_started_at < now() - interval '1 day';
  end if;
  return query select v_hits <= p_limit, greatest(p_limit - v_hits, 0),
    case when v_hits <= p_limit then 0
         else greatest(1, ceil(extract(epoch from (v_started + make_interval(secs => p_window_seconds) - now())))::int) end;
end $$;

revoke all on table private.rate_limits from public, anon, authenticated;
revoke all on function private.rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function private.rate_limit_hit(text, int, int) to presora_app;

-- service_role (Supabase's trusted server key; bypasses RLS) must be able to evaluate the private
-- helpers used in CHECK constraints and triggers when background workers write rows.
grant usage on schema private to service_role;
grant execute on all functions in schema private to service_role;
revoke execute on function private.rate_limit_hit(text, int, int) from service_role;
