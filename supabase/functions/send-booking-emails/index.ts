// LSO Recruitment Scheduler — confirmation emails
//
// Invoked by the booking page right after an applicant confirms a schedule.
// Sends up to TWO emails per confirmation:
//   Email 1 → the applicant's personal/school email (copy of their schedule)
//             — only if the applicant provided a valid email (optional field)
//   Email 2 → the LSO admin (notification of the new confirmed schedule)
//             — only if an admin email is configured
// A missing/invalid email on one side never blocks the other side: if the
// applicant left the email blank, the admin is still notified (the admin
// email shows "No email provided" for the applicant).
//
// Reads SMTP_* and LSO_ADMIN_EMAIL secrets (see EMAIL_SETUP_GUIDE.md).
// SUPABASE_URL / SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS are
// injected automatically by the Supabase platform.
//
// NO external npm imports — uses only Deno built-ins (fetch, connectTls)
// so the Supabase platform can bundle it from a bare checkout.

type Booking = {
  id: string;
  applicant: string;
  instrument: string;
  notes: string | null;
  applicant_email: string | null;
  emails_sent_at: string | null;
  interview_date: string;
  interview_hour: number | string;
  batch_id: string | null;
  created_at: string;
};

type Batch = {
  batch_name: string;
};

type SmtpMail = {
  to: string;
  subject: string;
  html: string;
};

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-retry-count",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ADMIN_EMAIL = (Deno.env.get("LSO_ADMIN_EMAIL") || "sna1161@dlsud.edu.ph").trim();
const FROM_NAME = Deno.env.get("LSO_EMAIL_FROM_NAME") || "LSO Recruitment";
const FRESH_WINDOW_MS = 30 * 60 * 1000; // only email bookings confirmed in the last 30 minutes

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function esc(value: string) {
  return value.replace(/[&<>"']/g, (c) => entities[c]);
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeEmail(value: string | null | undefined) {
  const trimmed = String(value || "").trim();
  return isValidEmail(trimmed) ? trimmed : "";
}

function fmtHour(h: number | string) {
  h = Number(h);
  return `${((h + 11) % 12) + 1}:00 ${h >= 12 ? "PM" : "AM"}`;
}

function fmtDate(iso: string) {
  return new Intl.DateTimeFormat("en-PH", {
    weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

function wrapPage(title: string, inner: string) {
  const adminEmail = normalizeEmail(ADMIN_EMAIL);
  const contactLine = adminEmail
    ? `Questions or changes? Contact <a href="mailto:${esc(adminEmail)}" style="color:#08713f;">${esc(adminEmail)}</a>.`
    : "Questions or changes? Contact the LSO recruitment team.";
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
            ${contactLine}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function detailRow(label: string, value: string) {
  return `<tr>
    <td style="padding:9px 12px;border-bottom:1px solid #eef3f0;color:#6f7d75;font-size:12px;width:38%;vertical-align:top;">${esc(label)}</td>
    <td style="padding:9px 12px;border-bottom:1px solid #eef3f0;font-size:13px;font-weight:bold;color:#122019;">${esc(value)}</td>
  </tr>`;
}

function buildApplicantEmail(booking: Booking, batchName: string) {
  const rows: string[] = [
    detailRow("Applicant", esc(booking.applicant)),
    detailRow("Date", esc(fmtDate(booking.interview_date))),
    detailRow("Time (PHT)", esc(fmtHour(booking.interview_hour)) + " – " + esc(fmtHour(Number(booking.interview_hour) + 1))),
    detailRow("Instrument", esc(booking.instrument || "Not specified")),
  ];
  if (batchName) rows.push(detailRow("Recruitment batch", esc(batchName)));
  if (booking.notes) rows.push(detailRow("Your note", esc(booking.notes)));
  const adminEmail = normalizeEmail(ADMIN_EMAIL);
  const rescheduleLine = adminEmail
    ? `To cancel or reschedule, reply to <a href="mailto:${esc(adminEmail)}" style="color:#08713f;">${esc(adminEmail)}</a>.`
    : "To cancel or reschedule, contact the LSO recruitment team.";
  const inner = `
    <p style="margin:0 0 14px;">Hi <strong>${esc(booking.applicant)}</strong>,</p>
    <p style="margin:0 0 16px;">Your recruitment interview has been <strong>confirmed</strong>. Here is a copy of your schedule — please keep this email as confirmation.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dfe8e2;border-radius:12px;overflow:hidden;border-collapse:collapse;">
      ${rows.join("")}
    </table>
    <p style="margin:18px 0 0;font-size:13px;color:#314239;">Please arrive on time for your interview. ${rescheduleLine}</p>`;
  return wrapPage("Your Recruitment Interview Schedule", inner);
}

function buildAdminEmail(booking: Booking, batchName: string) {
  const applicantEmail = normalizeEmail(booking.applicant_email);
  const applicantEmailDisplay = applicantEmail
    ? `<a href="mailto:${esc(applicantEmail)}" style="color:#08713f;">${esc(applicantEmail)}</a>`
    : "No email provided";
  const rows: string[] = [
    detailRow("Applicant", esc(booking.applicant)),
    detailRow("Applicant email", applicantEmailDisplay),
    detailRow("Date", esc(fmtDate(booking.interview_date))),
    detailRow("Time (PHT)", esc(fmtHour(booking.interview_hour)) + " – " + esc(fmtHour(Number(booking.interview_hour) + 1))),
    detailRow("Instrument", esc(booking.instrument || "Not specified")),
  ];
  if (batchName) rows.push(detailRow("Recruitment batch", esc(batchName)));
  if (booking.notes) rows.push(detailRow("Applicant note", esc(booking.notes)));
  const applicantCopyNote = applicantEmail
    ? "The applicant received a copy of this schedule automatically."
    : "No applicant email was provided, so no copy was sent to the applicant.";
  const inner = `
    <p style="margin:0 0 14px;">A new interview schedule has just been <strong>confirmed</strong> on the applicant portal.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #dfe8e2;border-radius:12px;overflow:hidden;border-collapse:collapse;">
      ${rows.join("")}
    </table>
    <p style="margin:18px 0 0;font-size:13px;color:#314239;">${applicantCopyNote}</p>`;
  return wrapPage("New Confirmed Interview", inner);
}

// ---------------------------------------------------------------------------
// Supabase REST API client — no npm:@supabase/supabase-js dependency
// ---------------------------------------------------------------------------

function supabaseHeaders(): Record<string, string> {
  const secretKeys: Record<string, unknown> = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const serviceKey = (secretKeys.default as string | undefined) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) throw new Error("Service role key is not available to this function.");
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

async function supabaseGet(path: string) {
  const url = `${Deno.env.get("SUPABASE_URL")}/rest/v1${path}`;
  const res = await fetch(url, { headers: supabaseHeaders() });
  if (!res.ok) throw new Error(`Supabase GET ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function supabasePatch(path: string, body: unknown) {
  const url = `${Deno.env.get("SUPABASE_URL")}/rest/v1${path}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: supabaseHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Supabase PATCH ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// SMTP client — no npm:nodemailer dependency
// Uses Deno.connectTls() to speak SMTP directly.
// ---------------------------------------------------------------------------

async function smtpCommand(
  writer: any,
  reader: any,
  cmd: string | null,
  expectPrefix: string = "2",
) {
  if (cmd) {
    const enc = new TextEncoder();
    await writer.write(enc.encode(cmd + "\r\n"));
    await writer.flush();
  }
  const buf = new Uint8Array(4096);
  const result = await reader.read(buf);
  if (result.done) throw new Error("SMTP connection closed unexpectedly");
  const line = new TextDecoder().decode(buf.subarray(0, result.value)).trim();
  if (!line.startsWith(expectPrefix)) throw new Error(`SMTP error: ${line}`);
  return line;
}

async function readSmtpLine(reader: any) {
  const buf = new Uint8Array(4096);
  const result = await reader.read(buf);
  if (result.done) throw new Error("SMTP connection closed unexpectedly");
  return new TextDecoder().decode(buf.subarray(0, result.value)).trim();
}

async function sendSmtpEmail(mail: SmtpMail) {
  const host = Deno.env.get("SMTP_HOST");
  const user = Deno.env.get("SMTP_USER");
  const pass = Deno.env.get("SMTP_PASS");
  if (!host || !user || !pass) {
    throw new Error("SMTP is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS secrets (see EMAIL_SETUP_GUIDE.md).");
  }
  const port = Number(Deno.env.get("SMTP_PORT") || 465);
  const secureEnv = Deno.env.get("SMTP_SECURE");
  const secure = secureEnv != null && secureEnv !== "" ? secureEnv === "true" : port === 465;

  const from = `${FROM_NAME} <${user}>`;

  let conn: any;
  let useStartTls = false;
  if (secure) {
    conn = await Deno.connectTls({ hostname: host, port });
  } else {
    conn = await Deno.connect({ hostname: host, port });
    useStartTls = true;
  }
  let reader = conn.readable.getReader();
  let writer = conn.writable.getWriter();

  try {
    await readSmtpLine(reader); // greeting
    await smtpCommand(writer, reader, `EHLO ${host}`, "2");

    if (useStartTls) {
      await smtpCommand(writer, reader, "STARTTLS", "2");
      conn = await Deno.startTls(conn, { hostname: host });
      writer.releaseLock();
      reader.releaseLock();
      reader = conn.readable.getReader();
      writer = conn.writable.getWriter();
      await smtpCommand(writer, reader, `EHLO ${host}`, "2");
    }

    await smtpCommand(writer, reader, "AUTH LOGIN", "3");
    await smtpCommand(writer, reader, btoa(user), "3");
    await smtpCommand(writer, reader, btoa(pass), "2");
    await smtpCommand(writer, reader, `MAIL FROM:<${user}>`, "2");
    await smtpCommand(writer, reader, `RCPT TO:<${mail.to}>`, "2");
    await smtpCommand(writer, reader, "DATA", "3");

    const data = [
      `From: ${from}`,
      `To: ${mail.to}`,
      `Subject: ${mail.subject}`,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=UTF-8",
      "",
      mail.html,
      ".",
    ].join("\r\n");
    await smtpCommand(writer, reader, data, "2");
    await smtpCommand(writer, reader, "QUIT", "2");
  } finally {
    writer.releaseLock();
    reader.releaseLock();
    conn.close();
  }
}

export default {
  async fetch(req: Request) {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }
    if (req.method !== "POST") {
      return json(405, { error: "Method not allowed" });
    }

    // Light origin check: only requests carrying this project's publishable key.
    const publishableKeys: Record<string, unknown> = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const expectedKey = (publishableKeys.default as string | undefined) || "";
    const providedKey = req.headers.get("apikey") || "";
    if (expectedKey && providedKey !== expectedKey) {
      return json(401, { error: "Unauthorized" });
    }

    let bookingId: string;
    try {
      const body: unknown = await req.json();
      bookingId = String((body as { booking_id?: unknown })?.booking_id || "");
    } catch (_) {
      return json(400, { error: "Invalid JSON body" });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return json(400, { error: "booking_id must be a UUID" });
    }

    try {
      const bookings: unknown = await supabaseGet(
        `/recruitment_bookings?select=id,applicant,instrument,notes,applicant_email,emails_sent_at,interview_date,interview_hour,batch_id,created_at&id=eq.${bookingId}`
      );
      const booking = (bookings as Booking[])?.[0];
      if (!booking) return json(404, { error: "Booking not found" });
      if (booking.emails_sent_at) return json(200, { ok: true, skipped: "already_sent" });

      // Applicant email is optional: a missing/invalid address only skips the
      // applicant copy — the admin notification below still goes out.
      const applicantEmail = normalizeEmail(booking.applicant_email);
      const adminEmail = normalizeEmail(ADMIN_EMAIL);
      if (!applicantEmail && !adminEmail) {
        return json(400, { ok: false, error: "Booking has no recipient email" });
      }

      const createdAt = Date.parse(booking.created_at || "");
      if (Number.isFinite(createdAt) && Date.now() - createdAt > FRESH_WINDOW_MS) {
        return json(200, { ok: true, skipped: "outside_fresh_window" });
      }

      let batchName = "";
      if (booking.batch_id) {
        const batches: unknown = await supabaseGet(`/recruitment_batches?select=batch_name&id=eq.${booking.batch_id}`);
        batchName = (batches as Batch[])?.[0]?.batch_name || "";
      }

      const mails: SmtpMail[] = [];
      if (applicantEmail) {
        mails.push({
          to: applicantEmail,
          subject: `Your Recruitment Interview Schedule — ${fmtDate(booking.interview_date)}, ${fmtHour(booking.interview_hour)}`,
          html: buildApplicantEmail(booking, batchName),
        });
      }
      if (adminEmail) {
        mails.push({
          to: adminEmail,
          subject: `New Interview Confirmed — ${booking.applicant} · ${fmtDate(booking.interview_date)}, ${fmtHour(booking.interview_hour)}`,
          html: buildAdminEmail(booking, batchName),
        });
      }

      // Send each email independently so one failure never blocks the other.
      const sentTo: string[] = [];
      const failures: string[] = [];
      for (const mail of mails) {
        try {
          await sendSmtpEmail(mail);
          sentTo.push(mail.to);
        } catch (sendError) {
          console.error(`[send-booking-emails] failed to send to ${mail.to}:`, sendError);
          failures.push(`${mail.to}: ${String((sendError as Error)?.message || sendError)}`);
        }
      }

      if (sentTo.length === 0) {
        return json(500, { ok: false, error: failures.join("; ") || "No emails could be sent" });
      }

      const now = new Date().toISOString();
      await supabasePatch(
        `/recruitment_bookings?id=eq.${booking.id}&emails_sent_at=is.null`,
        { emails_sent_at: now },
      );

      const skipped: string[] = [];
      if (!applicantEmail) skipped.push("applicant_no_email");
      if (!adminEmail) skipped.push("admin_no_email");
      console.log(`[send-booking-emails] sent to ${sentTo.join(", ")}${skipped.length ? ` (skipped: ${skipped.join(", ")})` : ""}`);
      const body: Record<string, unknown> = { ok: true, sent_to: sentTo };
      if (skipped.length) body.skipped = skipped;
      if (failures.length) body.failures = failures;
      return json(200, body);
    } catch (error) {
      console.error("[send-booking-emails] error:", error);
      return json(500, { ok: false, error: String((error as Error)?.message || error) });
    }
  },
};
