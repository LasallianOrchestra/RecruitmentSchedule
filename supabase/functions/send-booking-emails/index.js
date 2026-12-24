// LSO Recruitment Scheduler — confirmation emails
//
// Invoked by the booking page right after an applicant confirms a schedule.
// Sends TWO emails per confirmation:
//   Email 1 → the applicant's personal/school email (copy of their schedule)
//   Email 2 → the LSO admin (notification of the new confirmed schedule)
//
// Reads SMTP_* and LSO_ADMIN_EMAIL secrets (see EMAIL_SETUP_GUIDE.md).
// SUPABASE_URL / SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS are
// injected automatically by the Supabase platform.

import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import nodemailer from "npm:nodemailer@6.9.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-retry-count",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ADMIN_EMAIL = (Deno.env.get("LSO_ADMIN_EMAIL") || "sna1161@dlsud.edu.ph").trim();
const FROM_NAME = Deno.env.get("LSO_EMAIL_FROM_NAME") || "LSO Recruitment";
const FRESH_WINDOW_MS = 30 * 60 * 1000; // only email bookings confirmed in the last 30 minutes

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function fmtHour(h) {
  h = Number(h);
  return `${((h + 11) % 12) + 1}:00 ${h >= 12 ? "PM" : "AM"}`;
}

function fmtDate(iso) {
  return new Intl.DateTimeFormat("en-PH", {
    weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

function wrapPage(title, inner) {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#eef4f0;font-family:Arial,Helvetica,sans-serif;color:#122019;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef4f0;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #dfe8e2;">
        <tr><td style="background:linear-gradient(120deg,#052b1a,#07512e);padding:20px 26px;">
          <p style="margin:0;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#ddc27d;font-weight:bold;">Lasallian Symphony Orchestra</p>
          <h1 style="margin:6px 0 0;font-size:21px;line-height:1.2;color:#ffffff;">${esc(title)}</h1>
        </td></tr>
        <tr><td style="padding:24px 26px;font-size:14px;line-height:1.6;">${inner}</td></tr>
        <tr><td style="padding:16px 26px 24px;border-top:1px solid #eef3f0;">
          <p style="margin:0;font-size:12px;color:#6f7d75;line-height:1.6;">
            Sent by the LSO Recruitment Scheduler.<br>
            Questions or changes? Contact <a href="mailto:${esc(ADMIN_EMAIL)}" style="color:#08713f;">${esc(ADMIN_EMAIL)}</a>.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function detailRow(label, value) {
  return `<tr>
    <td style="padding:9px 12px;border-bottom:1px solid #eef3f0;color:#6f7d75;font-size:12px;width:38%;vertical-align:top;">${esc(label)}</td>
    <td style="padding:9px 12px;border-bottom:1px solid #eef3f0;font-size:13px;font-weight:bold;color:#122019;">${value}</td>
  </tr>`;
}

function buildApplicantEmail(booking, batchName) {
  const rows = [
    detailRow("Applicant", esc(booking.applicant)),
    detailRow("Date", esc(fmtDate(booking.interview_date))),
    detailRow("Time (PHT)", esc(fmtHour(booking.interview_hour)) + " – " + esc(fmtHour(Number(booking.interview_hour) + 1))),
    detailRow("Instrument", esc(booking.instrument || "Not specified")),
  ];
  if (batchName) rows.push(detailRow("Recruitment batch", esc(batchName)));
  if (booking.notes) rows.push(detailRow("Your note", esc(booking.notes)));
  const inner = `
    <p style="margin:0 0 14px;">Hi <strong>${esc(booking.applicant)}</strong>,</p>
    <p style="margin:0 0 16px;">Your recruitment interview has been <strong>confirmed</strong>. Here is a copy of your schedule — please keep this email as confirmation.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dfe8e2;border-radius:12px;overflow:hidden;border-collapse:collapse;">
      ${rows.join("")}
    </table>
    <p style="margin:18px 0 0;font-size:13px;color:#314239;">Please arrive on time for your interview. To cancel or reschedule, reply to <a href="mailto:${esc(ADMIN_EMAIL)}" style="color:#08713f;">${esc(ADMIN_EMAIL)}</a>.</p>`;
  return wrapPage("Your Recruitment Interview Schedule", inner);
}

function buildAdminEmail(booking, batchName) {
  const rows = [
    detailRow("Applicant", esc(booking.applicant)),
    detailRow("Applicant email", `<a href="mailto:${esc(booking.applicant_email)}" style="color:#08713f;">${esc(booking.applicant_email)}</a>`),
    detailRow("Date", esc(fmtDate(booking.interview_date))),
    detailRow("Time (PHT)", esc(fmtHour(booking.interview_hour)) + " – " + esc(fmtHour(Number(booking.interview_hour) + 1))),
    detailRow("Instrument", esc(booking.instrument || "Not specified")),
  ];
  if (batchName) rows.push(detailRow("Recruitment batch", esc(batchName)));
  if (booking.notes) rows.push(detailRow("Applicant note", esc(booking.notes)));
  const inner = `
    <p style="margin:0 0 14px;">A new interview schedule has just been <strong>confirmed</strong> on the applicant portal.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dfe8e2;border-radius:12px;overflow:hidden;border-collapse:collapse;">
      ${rows.join("")}
    </table>
    <p style="margin:18px 0 0;font-size:13px;color:#314239;">The applicant received a copy of this schedule automatically.</p>`;
  return wrapPage("New Confirmed Interview", inner);
}

function createTransport() {
  const host = Deno.env.get("SMTP_HOST");
  const user = Deno.env.get("SMTP_USER");
  const pass = Deno.env.get("SMTP_PASS");
  if (!host || !user || !pass) {
    throw new Error("SMTP is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS secrets (see EMAIL_SETUP_GUIDE.md).");
  }
  const port = Number(Deno.env.get("SMTP_PORT") || 465);
  const secureEnv = Deno.env.get("SMTP_SECURE");
  const secure = secureEnv != null && secureEnv !== "" ? secureEnv === "true" : port === 465;
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 12000,
    greetingTimeout: 8000,
  });
}

function serviceClient() {
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const serviceKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) throw new Error("Service role key is not available to this function.");
  return createClient(Deno.env.get("SUPABASE_URL"), serviceKey, { auth: { persistSession: false } });
}

export default {
  async fetch(req) {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }
    if (req.method !== "POST") {
      return json(405, { error: "Method not allowed" });
    }

    // Light origin check: only requests carrying this project's publishable key.
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const expectedKey = publishableKeys.default || "";
    const providedKey = req.headers.get("apikey") || "";
    if (expectedKey && providedKey !== expectedKey) {
      return json(401, { error: "Unauthorized" });
    }

    let bookingId;
    try {
      const body = await req.json();
      bookingId = String(body?.booking_id || "");
    } catch (_) {
      return json(400, { error: "Invalid JSON body" });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return json(400, { error: "booking_id must be a UUID" });
    }

    try {
      const db = serviceClient();

      const { data: booking, error: bookingError } = await db
        .from("recruitment_bookings")
        .select("id,applicant,instrument,notes,applicant_email,emails_sent_at,interview_date,interview_hour,batch_id,created_at")
        .eq("id", bookingId)
        .maybeSingle();
      if (bookingError) throw bookingError;
      if (!booking) return json(404, { error: "Booking not found" });
      if (!booking.applicant_email) return json(400, { error: "Booking has no applicant email" });
      if (booking.emails_sent_at) return json(200, { ok: true, skipped: "already_sent" });

      const createdAt = Date.parse(booking.created_at || "");
      if (Number.isFinite(createdAt) && Date.now() - createdAt > FRESH_WINDOW_MS) {
        return json(200, { ok: true, skipped: "outside_fresh_window" });
      }

      let batchName = "";
      if (booking.batch_id) {
        const { data: batch } = await db
          .from("recruitment_batches")
          .select("batch_name")
          .eq("id", booking.batch_id)
          .maybeSingle();
        batchName = batch?.batch_name || "";
      }

      const transport = createTransport();
      const from = `${FROM_NAME} <${Deno.env.get("SMTP_USER")}>`;
      const applicantMail = {
        from,
        to: booking.applicant_email,
        subject: `Your Recruitment Interview Schedule — ${fmtDate(booking.interview_date)}, ${fmtHour(booking.interview_hour)}`,
        html: buildApplicantEmail(booking, batchName),
      };
      const adminMail = {
        from,
        to: ADMIN_EMAIL,
        subject: `New Interview Confirmed — ${booking.applicant} · ${fmtDate(booking.interview_date)}, ${fmtHour(booking.interview_hour)}`,
        html: buildAdminEmail(booking, batchName),
      };

      const results = await Promise.allSettled([
        transport.sendMail(applicantMail),
        transport.sendMail(adminMail),
      ]);
      const failed = results.filter((r) => r.status === "rejected");
      if (failed.length) {
        console.error("[send-booking-emails] send failed:", failed.map((f) => String(f.reason)));
        return json(502, { ok: false, error: "One or more emails could not be sent" });
      }

      const { error: markError } = await db
        .from("recruitment_bookings")
        .update({ emails_sent_at: new Date().toISOString() })
        .eq("id", booking.id)
        .eq("emails_sent_at", null);
      if (markError) console.error("[send-booking-emails] could not mark emails_sent_at:", markError);

      console.log(`[send-booking-emails] sent applicant copy → ${booking.applicant_email}; admin notice → ${ADMIN_EMAIL}`);
      return json(200, { ok: true, sent_to: [booking.applicant_email, ADMIN_EMAIL] });
    } catch (error) {
      console.error("[send-booking-emails] error:", error);
      return json(500, { ok: false, error: String(error?.message || error) });
    }
  },
};
