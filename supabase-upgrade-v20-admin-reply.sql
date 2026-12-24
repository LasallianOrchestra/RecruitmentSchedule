-- LSO Recruitment Scheduler — applicant note + admin reply upgrade
-- Safe to run after supabase-setup.sql or supabase-upgrade-v13-batches.sql.
-- Existing bookings are preserved. The notes column stays the applicant's
-- note typed in the "Book an Applicant" form and is never edited by admin.html.

begin;

alter table public.recruitment_bookings
  add column if not exists admin_reply text not null default '';

alter table public.recruitment_bookings
  drop constraint if exists recruitment_bookings_admin_reply_check;

alter table public.recruitment_bookings
  add constraint recruitment_bookings_admin_reply_check
  check (char_length(admin_reply) <= 1000);

commit;

-- RESULT:
-- • notes      = note typed by the applicant in the "Add note" field when booking.
-- • admin_reply = comment/reply written from admin.html; it never overwrites notes.
-- • Applicants can read both; only LSO admins can write admin_reply (existing RLS).
