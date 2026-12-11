-- Presora migration 0100_extensions_enums_utilities — split verbatim from the approved design baseline (docs/sql/schema.sql v0.1, lines 1-70).
-- =============================================================================
-- Presora — draft database schema (design baseline v0.1)
-- Target: Supabase Postgres (15+). Validated locally against PostgreSQL 16 with
-- a minimal `auth` stub (see docs/sql/test-harness.sql).
-- This file is a DESIGN ARTEFACT. In Phase 0 it is split into ordered migrations
-- under supabase/migrations/. Do not apply to production as a single file.
-- Conventions:
--   * uuid PKs (gen_random_uuid), timestamptz for instants, date for calendar facts
--   * every tenant-owned table carries organization_id (+ branch_id where relevant)
--   * money = bigint minor units (qəpik) + currency char(3) default 'AZN'
--   * localized tenant content = jsonb {"az": "...", "ru": "...", "en": "..."}, az required
--   * no hard deletes for finance / child records: status + audit
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists btree_gist;
create extension if not exists citext;

create schema if not exists private;   -- not exposed through PostgREST
revoke all on schema private from public;
grant usage on schema private to authenticated, anon;

-- -----------------------------------------------------------------------------
-- 0. Enums
-- -----------------------------------------------------------------------------
create type public.org_status          as enum ('pending_verification','active','suspended','archived');
create type public.verification_status as enum ('not_submitted','submitted','approved','rejected');
create type public.member_status       as enum ('invited','active','suspended','removed');
create type public.org_role            as enum ('owner','admin','branch_manager','admissions','accountant','teacher','assistant');
create type public.platform_role       as enum ('super_admin','moderator','support');
create type public.listing_status      as enum ('draft','pending_review','published','unpublished','rejected');
create type public.availability_level  as enum ('available','limited','waitlist','not_stated');
create type public.inquiry_status      as enum ('new','contacted','visit_scheduled','offered','waitlisted','enrolled','closed_lost');
create type public.visit_status        as enum ('requested','confirmed','rescheduled','cancelled','completed','no_show');
create type public.child_status        as enum ('applicant','active','graduated','withdrawn');
create type public.enrollment_status   as enum ('pending','active','paused','ended');
create type public.attendance_status   as enum ('present','absent','late','excused','sick');
create type public.publish_status      as enum ('draft','published');
create type public.visibility          as enum ('internal','guardians');
create type public.billing_frequency   as enum ('monthly','quarterly','termly','annual','one_time','custom');
create type public.payment_method_kind as enum ('cash','bank_transfer','card_external','other');
create type public.invoice_status      as enum ('draft','issued','void');
create type public.invoice_line_kind   as enum ('tuition','fee','discount','late_fee','adjustment');
create type public.payment_status      as enum ('pending_confirmation','confirmed','rejected','voided');
create type public.discount_kind       as enum ('percent','fixed');
create type public.review_status       as enum ('pending','published','rejected','hidden');
create type public.invitation_kind     as enum ('staff','guardian');
create type public.invitation_status   as enum ('pending','accepted','revoked','expired');
create type public.notification_channel as enum ('in_app','email','sms','push');
create type public.outbox_status       as enum ('pending','processing','sent','failed','dead');
create type public.ticket_status       as enum ('open','pending','resolved','closed');
create type public.subscription_status as enum ('trialing','active','past_due','cancelled');

-- -----------------------------------------------------------------------------
-- 1. Utility functions
-- -----------------------------------------------------------------------------
create or replace function public.az_fold(t text) returns text
language sql immutable parallel safe as $$
  -- translate BEFORE lower(): lower('İ') can yield 'i' + combining dot depending on collation
  select lower(translate(coalesce(t, ''), 'ƏəIıİÖöÜüŞşÇçĞğ', 'EeiiiOoUuSsCcGg'))
$$;

create or replace function private.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create or replace function private.has_az(content jsonb) returns boolean
language sql immutable as $$ select content ? 'az' and length(trim(content->>'az')) > 0 $$;

-- -----------------------------------------------------------------------------
