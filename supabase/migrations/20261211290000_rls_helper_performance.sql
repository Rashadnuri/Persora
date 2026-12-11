-- =============================================================================
-- Presora 2900 — RLS helper performance (production-readiness audit, 2026-12-11).
--
-- The authorization helpers used by RLS policies were LANGUAGE sql, SECURITY DEFINER, with a
-- SET search_path clause. Such functions cannot be inlined. When one calls another (has_child_perm
-- -> has_classroom_perm -> has_perm), the inner SQL bodies were planned again on every call.
--
-- Measured on the local test database:
--   * has_child_perm: about 3.7 ms per call;
--   * select count(*) from guardians, as a parent: 84 ms for 4 rows;
--   * parent portal pages: 300–600 ms of SQL per request, growing linearly with rows.
-- The same bodies in PL/pgSQL keep their prepared plans for the session: 200 has_child_perm calls
-- take 2.9 ms instead of 739 ms.
--
-- This migration re-creates each listed helper as PL/pgSQL with an IDENTICAL query body:
--   `begin return (<original body>); end`.
-- Signatures, volatility, SECURITY DEFINER, search_path and grants do not change.
-- =============================================================================
do $$
declare
  f record;
  v_def text;
  v_body text;
begin
  for f in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    where n.nspname = 'private' and l.lanname = 'sql' and not p.proretset
      and p.proname = any (array['has_perm', 'has_classroom_perm', 'has_child_perm', 'guardian_can', 'has_media_perm',
                                 'is_org_member', 'is_participant', 'is_platform_admin', 'org_is_public',
                                 'branch_today', 'org_today', 'org_currency', 'caller_verified', 'caller_rank', 'can_grant',
                                 'child_consent_active', 'child_public_consent_ok', 'media_publishable'])
  loop
    v_def := pg_get_functiondef(f.oid);
    v_body := substring(v_def from '\$function\$(.*)\$function\$');
    if v_body is null then
      raise exception 'cannot read body of private.%', f.proname;
    end if;
    v_body := regexp_replace(btrim(v_body, E' \n\t'), ';\s*$', '');
    v_def := regexp_replace(v_def, E'\n LANGUAGE sql\n', E'\n LANGUAGE plpgsql\n');
    v_def := regexp_replace(v_def, '\$function\$.*\$function\$',
                            '$function$ begin return (' || replace(v_body, '\', '\\') || E'\n); end $function$');
    execute v_def;
  end loop;
end $$;

-- Guard: the converted helpers must still be PL/pgSQL, STABLE and SECURITY DEFINER with a fixed search_path.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
    where n.nspname = 'private' and p.proname in ('has_perm', 'has_classroom_perm', 'has_child_perm', 'guardian_can', 'is_org_member', 'is_platform_admin')
      and (l.lanname <> 'plpgsql' or not p.prosecdef or p.provolatile <> 's' or p.proconfig is null)) then
    raise exception 'RLS helper conversion incomplete';
  end if;
end $$;
