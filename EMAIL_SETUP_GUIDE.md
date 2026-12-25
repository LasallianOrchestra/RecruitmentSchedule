# LSO Applicant Email Notifications — Setup Guide

When an applicant confirms an interview, the system now sends **up to two emails**:

| # | Recipient | Content |
|---|-----------|---------|
| 1 | The email the applicant typed in the form (personal/school) — **optional field** | A copy of their recruitment schedule (date, time, instrument, batch, their note) |
| 2 | `sna1161@dlsud.edu.ph` (admin — override with the `LSO_ADMIN_EMAIL` secret) | Notification of the newly confirmed schedule, including the applicant's email (or "No email provided") |

Sending is done by a Supabase Edge Function (`send-booking-emails`) using SMTP.
Emails only go out for bookings confirmed within the last 30 minutes, and each
booking is marked so duplicates cannot be sent.

**Optional email:** the applicant email field is **not required**. If the
applicant leaves it blank (or it is invalid), the booking still saves and the
**admin is still notified** — only the applicant copy is skipped. The admin
email shows "No email provided" for the applicant in that case. Likewise, if
the admin email secret is missing/invalid, the applicant copy still goes out.
One missing email never blocks the other. The function response reports
`"skipped": ["applicant_no_email"]` (or `"admin_no_email"`) when this happens.

## Step 1 — Add the two booking columns

**Automatic (recommended):** the same SQL lives at
`supabase/migrations/20261224200000_applicant_email_notifications.sql`.
When the Supabase GitHub integration is connected (it posts the
*Supabase Preview* check), it applies new files in `supabase/migrations/`
on every push — merging the pull request runs this migration for you.

**Manual (also fine — the SQL is idempotent, running it twice is harmless):**

1. Open your Supabase project → **SQL Editor**.
2. Paste the entire contents of `supabase-upgrade-v21-applicant-email.sql`
   (or the migrations file above) and **Run**.
   (Run it after `supabase-setup.sql`, `supabase-upgrade-v13-batches.sql` and
   `supabase-upgrade-v20-admin-reply.sql` if those have not run yet.)

This adds `applicant_email` (where the applicant's address is stored) and
`emails_sent_at` (duplicate-send guard). Existing bookings are untouched.

## Step 2 — SMTP secrets (the sending mailbox)

The function needs an outgoing mailbox. Any SMTP provider works; Gmail is the
simplest:

1. Enable **2-Step Verification** on the Google account that sends the emails
   (a school/personal Gmail both work).
2. Google Account → **Security** → **App passwords** → create one for "Mail".
   Copy the 16-character password.
3. In Supabase: **Project Settings → Edge Functions → Secrets** (or CLI) and set:

   | Secret | Value |
   |--------|-------|
   | `SMTP_HOST` | `smtp.gmail.com` |
   | `SMTP_PORT` | `465` |
   | `SMTP_SECURE` | `true` |
   | `SMTP_USER` | the full Gmail address that sends the emails |
   | `SMTP_PASS` | the 16-character app password |
   | `LSO_ADMIN_EMAIL` | `sna1161@dlsud.edu.ph` *(optional — this is already the default)* |
   | `LSO_EMAIL_FROM_NAME` | `LSO Recruitment` *(optional)* |

   With the Supabase CLI:

   ```sh
   supabase secrets set SMTP_HOST=smtp.gmail.com SMTP_PORT=465 SMTP_SECURE=true \
     SMTP_USER=your.sender@gmail.com SMTP_PASS=xxxxxxxxxxxxxxxx \
     LSO_ADMIN_EMAIL=sna1161@dlsud.edu.ph
   ```

   Other providers (Outlook, school mail, SendGrid, Mailgun) only change
   `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` — look up their SMTP settings.

> **Never** paste these secrets into the website code or a commit — they live
> only in Supabase project secrets.

## Step 3 — Deploy the function

**Automatic (recommended):** with the Supabase GitHub integration connected,
merging to `main` re-runs the *Supabase Preview* check, which bundles and
redeploys the functions in `supabase/functions/`. Watch the check turn green
on the merge commit — no commands needed.

**Manual alternative** — from a clone of this repository (CLI logged in with
`supabase login`):

```sh
supabase functions deploy send-booking-emails --no-verify-jwt
```

- `--no-verify-jwt` is required: the booking page calls the function right after
  a confirmation, possibly before an anonymous session exists. The function
  still protects itself by checking the project `apikey` header, so only your
  site can call it.
- (Or copy the values from `supabase/config.toml`, which sets this for you.)

## Step 4 — Test

**Quick SMTP test** (optional, needs Deno):

```sh
deno run --allow-net --allow-env --allow-read - <<'EOF'
import { createTransport } from "npm:nodemailer@6.9.10";
const t = createTransport({ host: "smtp.gmail.com", port: 465, secure: true,
  auth: { user: Deno.env.get("SMTP_USER")!, pass: Deno.env.get("SMTP_PASS")! } });
console.log(await t.verify());
EOF
```

**End-to-end test:**

1. Open the booking page, fill the form **including the email field**, and
   confirm an interview.
2. The applicant should receive *"Your Recruitment Interview Schedule — …"* and
   the admin address should receive *"New Interview Confirmed — …"*, both within
   a minute.
3. Re-running the same confirmation (same `booking_id`) will be skipped — the
   response reports `"skipped": "already_sent"`.
4. **Without an email:** confirm another interview leaving the email field
   blank. The booking still saves, the admin still receives
   *"New Interview Confirmed — …"* (showing "No email provided"), and no
   applicant copy is sent. The function response reports
   `"skipped": ["applicant_no_email"]`.

## Troubleshooting

| Symptom | Likely cause / fix |
|---------|--------------------|
| Function responds with a `500` and the log says *"SMTP is not configured"* | Step 2 secrets missing (only `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` are required). |
| `Invalid login` / `Authentication failed` | Wrong `SMTP_USER`/`SMTP_PASS`; for Gmail use an **app password**, not the account password (2-Step Verification must be on). |
| `401 Unauthorized` from the function | `apikey` mismatch — the site is running an old cached `supabase-config.js`; hard-refresh the page. |
| `booking_id must be a UUID` / `Booking has no recipient email` | Both the applicant email and the admin email are missing/invalid — nothing to send to. Set `LSO_ADMIN_EMAIL` or confirm with an applicant email. (A missing applicant email alone no longer errors — the admin is still notified.) |
| Response `"skipped": "outside_fresh_window"` | More than 30 minutes passed since confirmation — re-confirm a new slot for testing. |
| Booking succeeds but **no** emails arrive | Check **Edge Functions → Logs** in Supabase for the `[send-booking-emails]` error line, and confirm Step 3 deployed the function. |
| `Supabase Preview` check shows *failed to bundle function* | The function previously used `npm:` imports (`@supabase/supabase-js`, `nodemailer`) which the Supabase platform could not resolve from a bare checkout. The function now uses only Deno built-ins (`fetch` for the Supabase REST API, `connectTls`/`startTls` for SMTP) — no external imports, nothing to download at bundle time. `deno.json` files are kept as documentation but are no longer required for bundling. |
| Column `applicant_email` does not exist | Step 1 has not run yet (integration off, or migration not applied) — run the SQL in Step 1 manually. |
| Emails land in Spam | Use a well-known sender domain, set `LSO_EMAIL_FROM_NAME`, and consider a dedicated sending domain (SendGrid/Mailgun) later. |

## What was changed (for reference)

- `supabase-upgrade-v21-applicant-email.sql` — new columns on `recruitment_bookings`.
- `supabase/functions/send-booking-emails/index.js` — the two-email sender (new).
- `supabase/config.toml` — function deploy config (new).
- `lso-app-v18.js` — **optional** email field in the confirm form (blank is
  allowed; if provided it must be a valid address); stores the address (or
  `null`) on the booking; dispatches the function right after the success
  toast (fire-and-forget — booking behaviour and messages unchanged).
- `supabase/functions/send-booking-emails/index.ts` — each email is sent
  independently: a missing/invalid applicant email only skips the applicant
  copy (admin still notified, showing "No email provided"), and a
  missing/invalid admin email only skips the admin notice (applicant copy
  still sent). Only when **both** are missing does the function return
  `400 Booking has no recipient email`.
- `index.html` — script cache-bust only.
- `supabase/migrations/20261224200000_applicant_email_notifications.sql` — same
  SQL for the GitHub integration's automatic migration step (new).
- `deno.json` (repository root) + `supabase/functions/send-booking-emails/deno.json` —
  kept as documentation (`"nodeModulesDir": "none"`); no longer required for
  bundling since the function has no external imports (new in this fix).
- `supabase/functions/send-booking-emails/index.js` — rewritten to use only
  Deno built-ins (`fetch` for Supabase REST API, `connectTls`/`startTls` for
  SMTP); no `npm:` imports so the *Supabase Preview* bundler can bundle it
  from a bare checkout (fixed).
- `lso-admin-v18.js` / `admin.html` / CSS — **unchanged**.

Rollback: revert the code commits and (optionally) drop the two columns:

```sql
alter table public.recruitment_bookings drop column if exists applicant_email;
alter table public.recruitment_bookings drop column if exists emails_sent_at;
```
