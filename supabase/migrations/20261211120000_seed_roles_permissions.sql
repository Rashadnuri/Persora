-- Presora migration 1200_seed_roles_permissions — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 1597-1657).
-- 15. Seed: roles & permissions (system data, not demo data)
-- -----------------------------------------------------------------------------
insert into public.roles (key, classroom_scoped, label) values
 ('owner',          false, '{"az":"Sahib","ru":"Владелец","en":"Owner"}'),
 ('admin',          false, '{"az":"Administrator","ru":"Администратор","en":"Administrator"}'),
 ('branch_manager', false, '{"az":"Filial müdiri","ru":"Руководитель филиала","en":"Branch manager"}'),
 ('admissions',     false, '{"az":"Qəbul məsulu","ru":"Приём","en":"Admissions"}'),
 ('accountant',     false, '{"az":"Mühasib","ru":"Бухгалтер","en":"Accountant"}'),
 ('teacher',        true,  '{"az":"Müəllim","ru":"Воспитатель","en":"Teacher"}'),
 ('assistant',      true,  '{"az":"Köməkçi müəllim","ru":"Помощник воспитателя","en":"Assistant"}');

insert into public.permissions (key, description) values
 ('org.settings.manage','Edit organization profile & settings'),
 ('org.branches.manage','Create/edit branches'),
 ('org.billing.read','View Presora subscription'),
 ('staff.read','View staff list'), ('staff.manage','Invite/suspend staff, assign roles'),
 ('listing.read','View listing editor'), ('listing.manage','Edit listing & media, submit for review'),
 ('enrollment.read','View enquiries/visits/waitlist'), ('enrollment.manage','Manage enquiries, visits, enrol children'),
 ('classroom.manage','Manage age groups, classrooms, assignments'),
 ('child.read','View child records'), ('child.manage','Create/edit child records'),
 ('child.health.read','View health & allergy data'), ('child.health.manage','Edit health & allergy data'),
 ('guardian.read','View guardians'), ('guardian.manage','Manage guardians & pickup authorisations'),
 ('attendance.read','View attendance'), ('attendance.write','Take attendance'),
 ('daily_report.read','View daily reports'), ('daily_report.write','Write & publish daily reports'),
 ('menu.manage','Manage menus'),
 ('lesson.read','View lesson plans'), ('lesson.write','Write lesson plans'),
 ('development.read','View development records'), ('development.write','Write observations'),
 ('finance.read','View invoices & payments'), ('finance.settings.manage','Fee plans, discounts, methods, policies'),
 ('finance.invoice.manage','Create/edit draft invoices'), ('finance.invoice.issue','Issue invoices'),
 ('finance.invoice.void','Void invoices'),
 ('finance.payment.record','Record payments'), ('finance.payment.confirm','Confirm/reject payments'),
 ('finance.payment.void','Void confirmed payments'),
 ('announcement.manage','Publish announcements'), ('message.staff','Message guardians'),
 ('review.read','View reviews'), ('review.respond','Respond to reviews'),
 ('analytics.read','View analytics'), ('data.export','Export data'), ('audit.read','View audit log');

-- owner & admin: everything (admin cannot manage owners — enforced in assign_role RPC)
insert into public.role_permissions (role, permission) select 'owner', key from public.permissions;
insert into public.role_permissions (role, permission) select 'admin', key from public.permissions where key <> 'org.billing.read';
insert into public.role_permissions (role, permission) select 'branch_manager', key from public.permissions
  where key in ('staff.read','listing.read','listing.manage','enrollment.read','enrollment.manage','classroom.manage',
                'child.read','child.manage','child.health.read','child.health.manage','guardian.read','guardian.manage',
                'attendance.read','attendance.write','daily_report.read','daily_report.write','menu.manage',
                'lesson.read','lesson.write','development.read','development.write','finance.read',
                'finance.payment.record','announcement.manage','message.staff','review.read','review.respond',
                'analytics.read','data.export');
insert into public.role_permissions (role, permission) select 'admissions', key from public.permissions
  where key in ('listing.read','enrollment.read','enrollment.manage','child.read','child.manage','guardian.read',
                'guardian.manage','message.staff','review.read');
insert into public.role_permissions (role, permission) select 'accountant', key from public.permissions
  where key in ('child.read','guardian.read','finance.read','finance.settings.manage','finance.invoice.manage',
                'finance.invoice.issue','finance.invoice.void','finance.payment.record','finance.payment.confirm',
                'finance.payment.void','analytics.read','data.export');
insert into public.role_permissions (role, permission) select 'teacher', key from public.permissions
  where key in ('child.read','child.health.read','guardian.read','attendance.read','attendance.write',
                'daily_report.read','daily_report.write','lesson.read','lesson.write','development.read',
                'development.write','message.staff');
insert into public.role_permissions (role, permission) select 'assistant', key from public.permissions
  where key in ('child.read','child.health.read','guardian.read','attendance.read','attendance.write',
                'daily_report.read','daily_report.write','lesson.read');
