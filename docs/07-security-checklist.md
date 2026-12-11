# 07 — Security Checklist

Each item is release-gating for the phase shown (P0 = before pilot with real children's data).
Owner = role accountable; verification = how we know.

## A. Tenant isolation & authorization
| # | Control | Phase | Verification |
|---|---------|-------|--------------|
| A1 | RLS enabled **and forced** on every table in `public`; CI query fails if any table lacks it | P0 | `select … from pg_tables where not rowsecurity` = 0 in CI |
| A2 | No policy targets `public` role; anon policies only on published marketplace data & reference tables | P0 | Lint query over `pg_policies` |
| A3 | Composite FKs `(id, organization_id)` on cross-entity references | P0 | Schema review + pgTAP |
| A4 | Full RLS matrix (table × role × operation) green, incl. cross-tenant and cross-classroom attempts | P0 | pgTAP suite (09 §3) |
| A5 | Every server action uses `createAction` (zod + auth + permission); ESLint rule forbids raw `'use server'` exports elsewhere | P0 | Lint + code review |
| A6 | `SECURITY DEFINER` functions: `search_path = ''`, permission check first, `revoke execute from public, anon` | P0 | SQL lint script |
| A7 | Privilege escalation blocked in `assign_role` (scope ≤ caller; owner-only owner grants; last owner protected) | P0 | pgTAP |
| A8 | Column-level grants prevent self-approval (org status, listing published, review status) | P0 | pgTAP |
| A9 | Suspended membership/org loses write access immediately (no JWT-cached roles) | P0 | pgTAP |
| A10 | IDOR: all IDs are UUIDv4; no sequential identifiers exposed except invoice/receipt *numbers* (scoped per org, still RLS-protected) | P0 | Review |

## B. Authentication & session
| # | Control | Phase |
|---|---------|-------|
| B1 | `auth.getUser()` (server-verified) used for authorization decisions, never `getSession()` alone | P0 |
| B2 | MFA (TOTP) enforced for platform admins and org owners/admins; step-up `aal2` for void, role changes, exports | P0 |
| B3 | CAPTCHA on OTP send/sign-up; OTP rate limits per phone & IP; SMS country allow-list (+994 initially) to prevent SMS pumping | P0 |
| B4 | Invitation tokens: 32 random bytes, SHA-256 stored, single-use, 7-day expiry, recipient match on verified phone/e-mail | P0 |
| B5 | `returnTo` redirect validated (relative, same-origin) | P0 |
| B6 | Refresh token rotation, 1 h access token, sign-out-everywhere, admin session revocation | P0 |
| B7 | Password policy (length ≥ 10, breached-password check enabled in Supabase) | P0 |
| B8 | Account enumeration minimised on sign-in/reset responses | P0 |

## C. Data protection & privacy
| # | Control | Phase |
|---|---------|-------|
| C1 | Health data in separate table/permission; excluded from exports unless explicitly selected (aal2) | P0 |
| C2 | Child photos: private bucket, signed URLs ≤ 1 h, guardian media consent recorded per child, EXIF/GPS stripped | P0 |
| C3 | Marketplace never exposes children, exact capacity/occupancy, staff personal data (teacher highlights opt-in only) | P0 |
| C4 | Enquiry consent captured with timestamp; contact data purged after retention period | P0 |
| C5 | PII scrubbing in Sentry/logs (phone, e-mail, names, child data); no request bodies logged for finance/child routes | P0 |
| C6 | Encryption in transit (TLS everywhere, HSTS preload) and at rest (Supabase managed) | P0 |
| C7 | Data export (org) & account data export/deletion request flows | P1 |
| C8 | Legal review of privacy policy, terms, processing basis, retention and residency **before pilot** — see 08 §6 | P0 (gate) |
| C9 | Column-level encryption (pgsodium/Vault) evaluation for `child_health` | P1 |

## D. Application security
| # | Control | Phase |
|---|---------|-------|
| D1 | CSP with nonces (no `unsafe-inline` scripts), `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` | P0 |
| D2 | Server Actions: Next.js origin check kept enabled; `serverActions.allowedOrigins` explicit | P0 |
| D3 | User-generated rich text: none in MVP (plain text + line breaks); if added, sanitize server-side (allow-list) | P0 |
| D4 | Video URLs validated against host allow-list, rendered via privacy-enhanced embed | P0 |
| D5 | File uploads: bucket MIME allow-list, size limits, randomised paths, never served from app origin with user-controlled content-type | P0 |
| D6 | Rate limiting (Upstash/Redis or Postgres-based) on enquiries, OTP, messages, reviews, exports | P0 |
| D7 | Secrets only in Vercel/Supabase env; service-role key never in client bundles (`server-only` + build-time grep check) | P0 |
| D8 | Dependency scanning (Dependabot/Renovate + `pnpm audit` in CI), lockfile enforced, pinned GitHub Actions SHAs | P0 |
| D9 | Webhooks/cron: HMAC or secret header with constant-time comparison; replay window | P0 |
| D10 | PDF generation isolates user content (no HTML injection into templates) | P0 |
| D11 | SSRF: no server-side fetch of user-supplied URLs (video embeds are client-rendered) | P0 |

## E. Financial integrity
| # | Control | Phase |
|---|---------|-------|
| E1 | Money as integer minor units end-to-end; no floats in TS or SQL | P0 |
| E2 | Only `confirmed` payments affect balances (DB-enforced via recompute function) | P0 |
| E3 | Issued invoices immutable; corrections via void + re-issue / adjustment lines | P0 |
| E4 | No deletes on payments/allocations/issued invoices/audit (trigger-enforced) | P0 |
| E5 | Concurrency: row locks in allocation/confirm; gapless numbering via counter row lock | P0 |
| E6 | Void/reject require reason + aal2; all finance changes audited with actor | P0 |
| E7 | UI never shows "paid/received" for unconfirmed records (copy review + E2E assertion) | P0 |
| E8 | Dual control option (recorder ≠ confirmer) | P1 |

## F. Platform operations
| # | Control | Phase |
|---|---------|-------|
| F1 | Platform admin access requires aal2; admin actions audited; no tenant child/finance data in admin UI | P0 |
| F2 | Production DB access restricted to named engineers, via Supabase SSO/MFA; no shared accounts | P0 |
| F3 | PITR enabled; quarterly restore drill | P0 / ongoing |
| F4 | Separate Supabase projects per environment; production data never copied to lower environments | P0 |
| F5 | Incident response runbook (contact tree, kindergarten notification template, log retention) | P0 |
| F6 | External penetration test before public (non-pilot) launch | P1 |
| F7 | Audit log retention and tamper-evidence (hash chain or export to write-once storage) | P1 |

## G. Abuse & trust
| # | Control | Phase |
|---|---------|-------|
| G1 | Reviews only from verified enrolled guardians; one per user per listing; moderation before publish | P1 |
| G2 | Organisations cannot delete or edit reviews; can reply once and report | P1 |
| G3 | Listing content moderation on first publish and on material changes (name, photos) | P0 |
| G4 | Messaging abuse report + block; staff cannot initiate messages to non-guardians | P1 |
