-- LSO Recruitment Scheduler — applicant email + notification upgrade
-- Safe to run after supabase-setup.sql / supabase-upgrade-v13-batches.sql /
-- supabase-upgrade-v20-admin-reply.sql.
-- Existing bookings are preserved.

begin;

-- Email address the applicant enters when confirming an interview.
-- The confirmation flow emails a copy of their schedule to this address.
alter table public.recruitment_bookings
  add column if not exists applicant_email text
  check (applicant_email is null or (char_length(applicant_email) <= 254 and position('@' in applicant_email) > 1));

-- Set by the send-booking-emails edge function after both emails go out.
-- Guards against duplicate sends (one confirmation = one pair of emails).
alter table public.recruitment_bookings
  add column if not exists emails_sent_at timestamptz;

commit;

-- RESULT:
-- • applicant_email = personal/school email typed in the booking form.
-- • emails_sent_at  = marks when the applicant copy + admin notification
--                     were delivered (used to prevent duplicate sends).
-- • Next: deploy the edge function — see EMAIL_SETUP_GUIDE.md.
