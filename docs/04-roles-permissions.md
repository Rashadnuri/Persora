# 04 — Roles & Permission Matrix

## 1. Principles
1. **Permissions, not roles, are checked in code.** Code asks `has_perm(org, 'finance.payment.confirm', branch)`;
   roles are just seeded bundles of permissions (`role_permissions`). Custom roles (P2) become a data change.
2. **Scope is part of the assignment**: `member_roles(member, role, branch_id | NULL)`.
   `NULL` = organisation-wide. A person can be *Branch manager* in Branch 1 and *Teacher* in Branch 2.
3. **Classroom-scoped roles** (`teacher`, `assistant`) receive their permissions only inside classrooms they are
   assigned to via `classroom_staff`.
4. **Guardian rights are per child**, stored as flags on `child_guardians`, not as roles.
5. **Platform roles** are separate (`platform_admins`) and never grant tenant data by implication — admin
   access to tenant data is limited to what the admin console needs (organisation metadata, listings,
   reviews, verification docs, tickets) and every admin action is audited.
6. **No escalation**: `assign_role()` RPC refuses to grant a role the caller doesn't hold at equal or wider scope;
   only an owner can grant/revoke `owner`; an organisation must always retain ≥ 1 active owner.
7. **Separation of duties (configurable)**: orgs may require that the staff member who *recorded* a payment
   cannot *confirm* it (setting `finance.require_dual_control`, P1).

## 2. Role catalogue

| Role | Scope | Typical holder |
|------|-------|----------------|
| `owner` | Organisation | Founder / legal representative |
| `admin` | Organisation or branch | Operations director |
| `branch_manager` | Branch | Branch director (müdir) |
| `admissions` | Organisation or branch | Reception, enrolment officer |
| `accountant` | Organisation or branch | Bookkeeper |
| `teacher` | Classroom (via assignment) | Lead teacher (tərbiyəçi) |
| `assistant` | Classroom (via assignment) | Assistant / nanny |
| Guardian (per-child flags) | Child | Parent, grandparent, legal guardian |
| Pickup-only contact | Child | No account; appears on pickup list |
| `super_admin` | Platform | Presora engineering/ops leads |
| `moderator` | Platform | Trust & safety |
| `support` | Platform | Customer support |
| Visitor | — | Anonymous marketplace user |

## 3. Kindergarten permission matrix

Legend: ✅ = granted at the role's scope · **C** = only in assigned classrooms · — = not granted

| Permission | Owner | Admin | Branch mgr | Admissions | Accountant | Teacher | Assistant |
|------------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `org.settings.manage` | ✅ | ✅ | — | — | — | — | — |
| `org.branches.manage` | ✅ | ✅ | — | — | — | — | — |
| `org.billing.read` (Presora plan) | ✅ | — | — | — | — | — | — |
| `staff.read` | ✅ | ✅ | ✅ | — | — | — | — |
| `staff.manage` (invite, roles, suspend) | ✅ | ✅ ¹ | — | — | — | — | — |
| `listing.read` / `listing.manage` | ✅ | ✅ | ✅ | read | — | — | — |
| `enrollment.read` / `enrollment.manage` | ✅ | ✅ | ✅ | ✅ | — | — | — |
| `classroom.manage` | ✅ | ✅ | ✅ | — | — | — | — |
| `child.read` | ✅ | ✅ | ✅ | ✅ | ✅ | C | C |
| `child.manage` | ✅ | ✅ | ✅ | ✅ | — | — | — |
| `child.health.read` | ✅ | ✅ | ✅ | — | — | C | C |
| `child.health.manage` | ✅ | ✅ | ✅ | — | — | — | — |
| `guardian.read` | ✅ | ✅ | ✅ | ✅ | ✅ | C | C |
| `guardian.manage` (incl. pickup list) | ✅ | ✅ | ✅ | ✅ | — | — | — |
| `attendance.read` / `attendance.write` | ✅ | ✅ | ✅ | — | — | C | C |
| `daily_report.read` / `.write` (publish) | ✅ | ✅ | ✅ | — | — | C | C |
| `menu.manage` | ✅ | ✅ | ✅ | — | — | — | — |
| `lesson.read` / `lesson.write` | ✅ | ✅ | ✅ | — | — | C | read C |
| `development.read` / `.write` | ✅ | ✅ | ✅ | — | — | C | — |
| `finance.read` | ✅ | ✅ | ✅ | — | ✅ | — | — |
| `finance.settings.manage` (fee plans, discounts, methods, late policy) | ✅ | ✅ | — | — | ✅ | — | — |
| `finance.invoice.manage` (drafts) | ✅ | ✅ | — | — | ✅ | — | — |
| `finance.invoice.issue` | ✅ | ✅ | — | — | ✅ | — | — |
| `finance.invoice.void` ² | ✅ | ✅ | — | — | ✅ | — | — |
| `finance.payment.record` | ✅ | ✅ | ✅ ³ | — | ✅ | — | — |
| `finance.payment.confirm` | ✅ | ✅ | — | — | ✅ | — | — |
| `finance.payment.void` ² | ✅ | ✅ | — | — | ✅ | — | — |
| `announcement.manage` | ✅ | ✅ | ✅ | — | — | — ⁴ | — |
| `message.staff` (message guardians) | ✅ | ✅ | ✅ | ✅ | — | C | — |
| `review.read` / `review.respond` | ✅ | ✅ | ✅ | read | — | — | — |
| `analytics.read` | ✅ | ✅ | ✅ | — | ✅ | — | — |
| `data.export` ² | ✅ | ✅ | ✅ | — | ✅ | — | — |
| `audit.read` | ✅ | ✅ | — | — | — | — | — |

¹ Admin cannot grant/revoke `owner` or manage other admins at wider scope.
² Requires MFA step-up (`aal2`) at the moment of action.
³ Branch manager records cash at the desk → lands as `pending_confirmation` because they lack `confirm`.
⁴ Classroom announcements by teachers: P1 permission `announcement.classroom` (C).

## 4. Guardian capability matrix (per child)

| Capability | Flag | Default primary | Default secondary | Pickup-only |
|------------|------|:-:|:-:|:-:|
| See child profile, attendance, menu, announcements | always (active link) | ✅ | ✅ | no account |
| Health & allergy info (read) | always | ✅ | ✅ | — |
| Daily reports, photos, shared development notes, lessons | `can_view_reports` (+ media consent for photos) | ✅ | ✅ | — |
| Invoices, payments, balance; report a payment | `can_view_finance` | ✅ | — | — |
| Message staff | `can_message` | ✅ | ✅ | — |
| Pick up child | `can_pickup` | ✅ | configurable | ✅ |
| Invite / manage other guardians | `can_manage_guardians` | ✅ | — | — |
| Receive notifications | `receives_notifications` | ✅ | ✅ | SMS optional (P2) |
| Write a verified review of the branch | ≥ 30 days enrolment, one per user per listing | ✅ | ✅ | — |

Legal-guardian status (`is_legal_guardian`) is recorded as declared by the kindergarten; the platform does
not verify custody. Custody-restriction handling (e.g. a parent who must not pick up) is represented by
`can_pickup = false` plus a staff-visible note; a stronger "restricted person" alert is P1.

## 5. Platform role matrix

| Capability | Super admin | Moderator | Support |
|------------|:-:|:-:|:-:|
| View organisations & listings (incl. unpublished) | ✅ | ✅ | ✅ |
| Approve / reject verification | ✅ | ✅ | — |
| Publish / unpublish listing | ✅ | ✅ | — |
| Suspend / reinstate organisation | ✅ | — | — |
| Moderate reviews & content reports | ✅ | ✅ | — |
| User lookup, lock account, revoke sessions | ✅ | — | ✅ (lock only) |
| Manage plans & subscriptions | ✅ | — | — |
| Support tickets | ✅ | ✅ | ✅ |
| Read tenant child / finance data | — ⁵ | — | — |
| Platform audit log | ✅ | — | — |
| Manage platform admins | ✅ (two-person rule, P1) | — | — |

⁵ Break-glass access (P2) only: time-boxed, reason required, owner notified, fully audited.

## 6. Public visitor

| Action | Allowed |
|--------|---------|
| Browse published listings, programmes, published reviews | ✅ |
| Submit enquiry / visit request as guest | ✅ (captcha, rate limit, consent) |
| Favourites, review, portal | requires account |
