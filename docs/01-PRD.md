# 01 — Product Requirements Document

## 1. Problem & vision

Parents in Azerbaijan find private kindergartens through word of mouth, Instagram pages and phone calls.
Information on price, availability, language of instruction and daily routine is scattered and
unverifiable. Kindergartens, in turn, run operations on paper registers, spreadsheets and messenger
groups: attendance, daily updates, fee tracking and parent communication are manual and error-prone.

**Presora** is one ecosystem with two connected halves:

1. **Marketplace** — trustworthy discovery of private kindergartens, with enquiry and visit booking.
2. **Kindergarten Management System (KMS)** — the daily operating system of the kindergarten, whose
   data powers the parent portal and, with consent, the marketplace (availability, verified reviews).

The flywheel: kindergartens adopt the KMS → parents use the portal daily → enrolled parents leave
*verified* reviews → marketplace becomes the most trusted discovery channel → more kindergartens join.

## 2. Personas

| Persona | Context | Primary jobs-to-be-done |
|---------|---------|-------------------------|
| **Parent / guardian (Aynur, 31, Baku)** | Phone-first, uses WhatsApp/Instagram daily; az or ru speaker | Find a suitable kindergarten near home/work within budget; know how my child's day went; know what I owe and what's been recorded as paid |
| **Second guardian / grandparent** | Often does pickup; may not want an account | Be authorised for pickup; optionally see daily reports |
| **Kindergarten owner (Rauf, 45)** | Owns 1–3 branches; cares about occupancy, cash flow, reputation | Fill places; see who owes what; look professional to parents |
| **Branch manager / director** | Runs one branch day-to-day | Enrolment, staff rota, classrooms, parent issues |
| **Teacher (Səbinə, 26)** | On a shared tablet or own phone, hands busy, intermittent Wi-Fi | Take attendance in seconds; send daily reports with minimal typing |
| **Accountant / administrator** | Part-time or shared across branches | Issue invoices, record & confirm payments, export reports |
| **Admissions / reception** | Answers phones and enquiries | Manage enquiry → visit → enrolment pipeline |
| **Platform admin / moderator / support** | Presora staff | Verify organisations, moderate reviews, handle complaints, manage subscriptions |

## 3. Scope by product area

Priority key: **P0** = MVP (pilot launch), **P1** = v1.1 (within ~2 months of pilot), **P2** = later.

### 3.1 Public marketplace
| ID | Requirement | Pri |
|----|-------------|-----|
| M-1 | Search listings by city, district, monthly price range, child age, language of instruction, services, educational approach (self-declared), with combinable filters reflected in the URL | P0 |
| M-2 | Free-text search tolerant of Azerbaijani diacritics (`bağça` = `bagca`, `Nərimanov` = `Nerimanov`) | P0 |
| M-3 | Sort by relevance, price, newest; map view | P0 sort / P1 map |
| M-4 | Listing page per **branch**: gallery, video embeds, facilities, programmes, daily schedule, price range & what's included, languages, age groups, opening hours, address & map, contact | P0 |
| M-5 | Teacher highlights shown **only** for staff who opted in | P1 |
| M-6 | Availability indicator per age group: *Available / Limited / Waitlist / Not stated* (coarse, never exact child counts) | P0 |
| M-7 | Enquiry form (guest or signed-in), with explicit consent to share contact details with the kindergarten | P0 |
| M-8 | Visit booking request with 1–3 preferred slots; kindergarten confirms | P0 |
| M-9 | Verified reviews (only guardians with ≥ 30 days of enrolment at that branch), moderation, kindergarten public reply | P1 |
| M-10 | Favourites / compare up to 3 listings | P1 |
| M-11 | SEO: city/district landing pages, structured data, sitemap, hreflang | P0 |
| M-12 | "For kindergartens" B2B landing page + sign-up | P0 |

### 3.2 Parent portal
| ID | Requirement | Pri |
|----|-------------|-----|
| P-1 | One account, multiple children, possibly across multiple kindergartens; child switcher | P0 |
| P-2 | Multiple guardians per child with granular permissions (view reports, view finance, message, pickup, manage guardians) | P0 |
| P-3 | Attendance history (calendar + list) incl. check-in/out times and who picked up | P0 |
| P-4 | Daily reports: meals, nap, mood, activities, notes, photos (if media consent given) | P0 |
| P-5 | Weekly menu and daily routine | P0 menu / P1 routine |
| P-6 | Lessons & educational activities (published lesson plans) | P1 |
| P-7 | Teacher feedback & development progress (only items marked "shared with guardians") | P1 |
| P-8 | Invoices, payment records, receipts, outstanding balance per child/kindergarten; "I have paid" report (pending until staff confirms) | P0 |
| P-9 | Announcements (with optional acknowledgement) | P0 |
| P-10 | Secure messaging with classroom teachers / administration | P1 |
| P-11 | Notifications: in-app + SMS/e-mail with per-category preferences | P0 (in-app, SMS for critical, e-mail) |
| P-12 | My enquiries & visit requests status | P0 |
| P-13 | Absence reporting ("my child will be absent tomorrow") | P1 |

### 3.3 Kindergarten management (KMS)
| ID | Requirement | Pri |
|----|-------------|-----|
| K-1 | Organisation profile, branches, settings, timezone (default Asia/Baku) | P0 |
| K-2 | Staff invitation, role assignment (org-wide or branch-scoped), suspension | P0 |
| K-3 | Age groups, classrooms, capacity, staff-to-classroom assignment | P0 |
| K-4 | Children records (incl. restricted health/allergy section), guardians, pickup authorisations | P0 |
| K-5 | Enrolment pipeline: enquiry → visit → offer → enrolled / waitlisted / lost | P0 |
| K-6 | CSV import of children & guardians (onboarding from spreadsheets) | P0 |
| K-7 | Attendance: classroom roll call, check-in/out, absence reasons, late arrivals | P0 |
| K-8 | Daily reports: batch entry for a whole classroom, per-child overrides, photo upload, publish | P0 |
| K-9 | Menus per branch/day | P0 |
| K-10 | Lesson planning & weekly timetable templates | P1 |
| K-11 | Development documentation: org-defined domains/milestones, observations, shared vs internal | P1 |
| K-12 | Finance: payment methods, fee plans, discounts, invoices (single & bulk monthly run), payment recording & confirmation, allocations, partial payments, credits, receipts, voids with reason | P0 |
| K-13 | Late-payment policy configuration; late fee applied by staff action (automation P1) | P0 config / P1 auto |
| K-14 | Announcements to org / branch / classroom | P0 |
| K-15 | Parent messaging inbox | P1 |
| K-16 | Listing editor (public profile, media, programmes, availability override) & submission for review | P0 |
| K-17 | Reviews: view, reply, report | P1 |
| K-18 | Analytics: occupancy, attendance rate, enquiry funnel, invoiced vs collected, ageing of receivables | P0 basic / P1 full |
| K-19 | Exports (CSV/XLSX) for finance & attendance | P0 |
| K-20 | Organisation audit log viewer | P1 |
| K-21 | Staff HR records, rota, staff attendance | P2 |
| K-22 | Custom roles | P2 |

### 3.4 Platform administration
| ID | Requirement | Pri |
|----|-------------|-----|
| A-1 | Organisation verification queue (checklist + evidence documents) | P0 |
| A-2 | Approve / suspend / archive organisations; unpublish listings | P0 |
| A-3 | User lookup, account lock, session revocation (no impersonation in MVP) | P0 |
| A-4 | Review moderation queue, content reports | P1 |
| A-5 | Plans & subscriptions (manually billed), entitlements | P0 manual / P1 entitlements enforcement |
| A-6 | Support tickets & complaints | P1 (P0: shared inbox + ticket table) |
| A-7 | Platform analytics (orgs, listings, enquiries, MAU) | P1 |
| A-8 | Platform audit log | P0 |

## 4. Critical business rule — payments

1. The platform **does not process payments** and has **no mandatory gateway**.
2. Each organisation configures: fee plans (amount, frequency), accepted payment methods
   (cash, bank transfer, card paid externally, custom), discounts, due dates, grace period,
   late-payment policy.
3. A **payment record** has a lifecycle: `pending_confirmation` (reported by a parent, or drafted by
   staff without confirm permission) → `confirmed` (by staff holding `finance.payment.confirm`) or
   `rejected`; a confirmed payment can later be `voided` with a mandatory reason. No hard deletes.
4. Only `confirmed` payments count toward invoice `paid`/`balance`. UI copy never says "paid" or
   "received" for an unconfirmed record; it says "Reported by parent — awaiting confirmation".
5. Partial payments, overpayments (held as guardian credit) and one payment covering several invoices
   are supported through **allocations**.
6. Receipts are generated only for confirmed payments and are titled "Payment confirmation" (*Ödəniş
   təsdiqi*). Whether they may or must be fiscal documents is an **open legal question** (08 §6);
   the platform makes no fiscal claim.
7. Future verified integrations (bank feeds, acquirers) plug in as a new *confirmation source*
   (`confirmed_via = 'integration'`) without changing the ledger model.

## 5. Non-functional requirements

| Area | Requirement |
|------|-------------|
| Security | Tenant isolation enforced by RLS on every table; zero cross-tenant reads in automated test matrix; MFA mandatory for platform admins and org owners |
| Privacy | Child data minimised; health data in a separate, stricter table; child photos only with recorded guardian consent; signed URLs ≤ 1 h |
| Performance | Marketplace LCP < 2.5 s on 4G mid-range Android (p75); dashboard interactions < 200 ms server time p95; search p95 < 300 ms at 2 000 listings |
| Availability | 99.5 % monthly for MVP; RPO ≤ 5 min (PITR), RTO ≤ 4 h |
| Accessibility | WCAG 2.2 AA |
| Localisation | az (default), ru, en; all dates in org timezone; currency AZN via `Intl` |
| Devices | Marketplace & portal mobile-first; dashboard desktop-first with tablet-optimised teacher flows |
| Auditability | All finance, child-record, role and moderation changes captured in append-only audit log |
| Data portability | Organisation can export its data (CSV) at any time |

## 6. Success metrics (to instrument, not to claim)

- Pilot: ≥ 80 % of school days with attendance taken digitally per pilot classroom.
- Parent weekly active rate on portal among invited guardians.
- Median time from enquiry to first kindergarten response.
- Share of invoices with a confirmed payment recorded before due date.
- Marketplace: enquiry conversion rate from listing views.

## 7. Out of scope (explicitly)

Payment processing; payroll; government reporting integrations; native mobile apps (PWA instead);
AI-generated reports; public-school / state kindergarten data; any automated "verified" claims about
licences or certifications.
