-- LSO Recruitment Scheduler — instrument availability upgrade
-- Safe to run after supabase-setup.sql / supabase-upgrade-v13-batches.sql /
-- supabase-upgrade-v20-admin-reply.sql / supabase-upgrade-v21-applicant-email.sql.
-- Existing bookings are preserved (column is nullable for old rows).

begin;

-- Whether the applicant has their instrument for the interview.
-- New bookings must choose one of the two values (enforced in the
-- applicant form and admin editor); old bookings keep NULL.
alter table public.recruitment_bookings
  add column if not exists instrument_availability text
  check (instrument_availability is null or instrument_availability in ('With instrument', 'No instrument'));

commit;

-- RESULT:
-- • instrument_availability = 'With instrument' or 'No instrument'
--   (NULL for bookings created before this upgrade).
