-- LSO Recruitment Scheduler — applicant email + notification columns
-- Idempotent: safe to run more than once (also matches the manual
-- supabase-upgrade-v21-applicant-email.sql at the repository root).
-- Existing bookings are preserved.

-- Email address the applicant enters when confirming an interview.
-- The confirmation flow emails a copy of their schedule to this address.
alter table public.recruitment_bookings
  add column if not exists applicant_email text
  check (applicant_email is null or (char_length(applicant_email) <= 254 and position('@' in applicant_email) > 1));

-- Set by the send-booking-emails edge function after both emails go out.
-- Guards against duplicate sends (one confirmation = one pair of emails).
alter table public.recruitment_bookings
  add column if not exists emails_sent_at timestamptz;
