-- Organization registration, role assignment without escalation, invitations, enrollment, platform admin.
begin;
\ir harness/fixtures.sql

-- ---- Registration --------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.throws($$select public.create_organization('demo-new','DEMO New','DEMO Main')$$, 'BH_EMAIL_NOT_VERIFIED', 'unverified user cannot register a kindergarten');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((public.create_organization('demo-new','DEMO New','DEMO Main')).status = 'pending_verification', 'verified user registers a kindergarten (pending verification)');
select pg_temp.check((select count(*) from public.member_roles r join public.organization_members m on m.id = r.member_id
                      where m.user_id = '00000000-0000-0000-0000-0000000000e1' and r.role = 'owner') = 1, 'registrant becomes owner');
select pg_temp.throws($$select public.create_organization('demo-a','DEMO dup','DEMO Main')$$, 'BH_SLUG_TAKEN', 'slug must be unique');
select pg_temp.throws($$update public.organizations set status = 'active' where slug = 'demo-new'$$, '42501', 'owner cannot self-verify (status column not writable)');
reset role;

-- ---- Roles: no escalation --------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');   -- admin
select pg_temp.throws($$select public.assign_role('30000000-0000-0000-0000-0000000000a2','owner')$$, 'BH_FORBIDDEN', 'admin cannot grant owner');
select pg_temp.throws($$select public.assign_role('30000000-0000-0000-0000-0000000000a2','admin')$$, 'BH_FORBIDDEN', 'admin cannot grant admin (equal rank)');
select pg_temp.throws($$select * from public.create_invitation('10000000-0000-0000-0000-00000000000a','staff','x@demo.test',null,'owner')$$,
  'BH_FORBIDDEN', 'admin cannot invite an owner');
select pg_temp.check((public.assign_role('30000000-0000-0000-0000-0000000000a2','branch_manager','20000000-0000-0000-0000-00000000000a')).role = 'branch_manager',
  'admin grants branch_manager at a branch');
select pg_temp.throws($$select public.assign_role('30000000-0000-0000-0000-0000000000a5','owner')$$, 'BH_SELF_ROLE_CHANGE', 'nobody changes their own roles');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');   -- teacher, now also branch manager of A1 (no staff.manage)
select pg_temp.throws($$select public.assign_role('30000000-0000-0000-0000-0000000000a3','teacher','20000000-0000-0000-0000-00000000000a')$$,
  'BH_FORBIDDEN', 'branch manager without staff.manage cannot grant roles');
select pg_temp.throws($$insert into public.member_roles (member_id, organization_id, role) values
  ('30000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','owner')$$, '42501', 'direct insert into member_roles is refused');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');   -- owner
select pg_temp.throws($$select public.revoke_role((select id from public.member_roles where role = 'owner'
  and organization_id = '10000000-0000-0000-0000-00000000000a'))$$, 'BH_SELF_ROLE_CHANGE', 'owner cannot remove own owner role');
select pg_temp.check((public.assign_role('30000000-0000-0000-0000-0000000000a5','owner')).role = 'owner', 'owner grants owner to admin');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.revoke_role((select r.id from public.member_roles r where r.member_id = '30000000-0000-0000-0000-0000000000a1' and r.role = 'owner'));
select pg_temp.check(true, 'second owner can revoke the first owner');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.children) = 0, 'former owner (no roles left) loses access immediately');
reset role;

-- ---- Teacher invitation: bound to the invited, verified address ----------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
create temp table inv on commit drop as
  select * from public.create_invitation('10000000-0000-0000-0000-00000000000a','staff','STRANGER@demo.test',null,'teacher',
                                         '20000000-0000-0000-0000-00000000000a', null, '52000000-0000-0000-0000-0000000000a9');
select pg_temp.check(length((select token from inv)) = 64, 'invitation returns a 64-hex token once');
select pg_temp.check((select count(*) from public.invitations where token_hash = sha256(convert_to((select token from inv), 'UTF8'))) = 1,
  'only the SHA-256 of the token is stored');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');   -- wrong person
select pg_temp.throws(format('select * from public.accept_invitation(%L)', (select token from inv)), 'BH_INVITATION_ADDRESS_MISMATCH', 'another user cannot accept the invitation');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.throws($$select * from public.accept_invitation('not-a-token')$$, 'BH_INVITATION_INVALID', 'unknown token rejected');
select pg_temp.check((select kind from public.accept_invitation((select token from inv))) = 'staff', 'invited user accepts');
select pg_temp.throws(format('select * from public.accept_invitation(%L)', (select token from inv)), 'BH_INVITATION_INVALID', 'token is single-use');
select pg_temp.check((select count(*) from public.teachers where id = '52000000-0000-0000-0000-0000000000a9') = 1, 'accepted teacher is linked to the teacher record');
reset role;

-- ---- Guardian invitation (father, not yet registered) ---------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000c4','father.a@demo.test', now());
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');   -- admissions has guardian.manage
create temp table ginv on commit drop as
  select * from public.create_invitation('10000000-0000-0000-0000-00000000000a','guardian','father.a@demo.test',null,null,
                                         '20000000-0000-0000-0000-00000000000a','60000000-0000-0000-0000-0000000000c4');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select count(*) from public.children) = 0, 'father sees nothing before accepting');
select pg_temp.check((select kind from public.accept_invitation((select token from ginv))) = 'guardian', 'father accepts guardian invitation');
select pg_temp.check((select array_agg(id) from public.children) = array['50000000-0000-0000-0000-0000000000a3']::uuid[], 'father now sees exactly his child');
reset role;

-- expired invitation
update public.invitations set expires_at = now() - interval '1 day' where id = (select invitation_id from inv);
update public.invitations set status = 'pending' where id = (select invitation_id from inv);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.throws(format('select * from public.accept_invitation(%L)', (select token from inv)), 'BH_INVITATION_EXPIRED', 'expired invitation rejected');
reset role;

-- ---- Enrollment ---------------------------------------------------------------------------------
insert into public.children (id, organization_id, branch_id, first_name, last_name, birth_date) values
 ('50000000-0000-0000-0000-0000000000a8','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO','Applicant','2023-02-01'),
 ('50000000-0000-0000-0000-0000000000a9','10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000000a','DEMO','Applicant 2','2023-02-01');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check((public.enroll_child('50000000-0000-0000-0000-0000000000a8','40000000-0000-0000-0000-0000000000a2',
                      '90000000-0000-0000-0000-0000000000a1','2026-12-01')).status = 'active', 'admissions enrolls a child');
select pg_temp.throws($$select public.enroll_child('50000000-0000-0000-0000-0000000000a9','40000000-0000-0000-0000-0000000000a2',null,'2026-12-01')$$,
  'BH_CLASSROOM_FULL', 'classroom capacity enforced');
select pg_temp.throws($$select public.enroll_child('50000000-0000-0000-0000-0000000000a8','40000000-0000-0000-0000-0000000000a1',null,'2026-12-15')$$,
  'BH_ENROLLMENT_OVERLAP', 'overlapping enrollments refused');
reset role;

-- ---- Platform administration ------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.throws($$select public.admin_set_organization_status('10000000-0000-0000-0000-00000000000b','suspended','DEMO abuse')$$,
  'BH_FORBIDDEN', 'tenant user cannot use platform admin RPCs');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((public.admin_set_organization_status('10000000-0000-0000-0000-00000000000b','suspended','DEMO policy breach')).status = 'suspended',
  'platform admin suspends an organization');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.throws($$select public.create_draft_invoice('50000000-0000-0000-0000-0000000000b1')$$, 'BH_FORBIDDEN', 'suspended organization cannot write');
select pg_temp.check((select count(*) from public.children) = 1, 'suspended organization can still read');
reset role;

select pg_temp.check((select count(*) from public.audit_log where action in ('role.assign','role.revoke','invitation.create','invitation.accept',
                      'organization.create','admin.organization.status')) >= 7, 'access changes are audited');
rollback;
