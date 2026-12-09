import crypto from "crypto";
import { getAlertSettings, sendUntouchedReminder } from "@/lib/alerts";
import { findUntouchedLeads, markRemindersSent, initWebsiteLeadsTable } from "@/lib/website-leads-db";
import { logAudit } from "@/lib/audit";

// POST /api/leads/website/reminders — called hourly by the GitHub Actions cron
// (.github/workflows/lead-reminders.yml) with Authorization: Bearer ALERTS_CRON_SECRET.
// Emails ONE digest of every lead still untouched after the configured window,
// and marks each so it is never reminded twice.

function secretOk(presented) {
  const expected = process.env.ALERTS_CRON_SECRET;
  if (!expected || !presented) return false;
  const a = crypto.createHash("sha256").update(presented).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request) {
  if (!process.env.ALERTS_CRON_SECRET) return Response.json({ error: "ALERTS_CRON_SECRET not configured" }, { status: 503 });
  const m = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!secretOk(m ? m[1].trim() : null)) return Response.json({ error: "unauthorized" }, { status: 401 });

  const settings = await getAlertSettings();
  if (!settings.enabled || !settings.reminderEnabled) return Response.json({ ok: true, skipped: "reminders disabled" });

  await initWebsiteLeadsTable();
  const hours = settings.reminderHours || 24;
  const leads = await findUntouchedLeads(hours);
  if (!leads.length) return Response.json({ ok: true, count: 0 });

  try {
    const r = await sendUntouchedReminder(leads, hours);
    if (r.sent) await markRemindersSent(leads.map((l) => l.id));
    await logAudit({ action: "website_reminder_sent", targetType: "website_lead", targetId: leads.map((l) => l.adfId).join(","), details: `${leads.length} untouched lead(s) after ${hours}h -> ${r.to?.length ?? 0} recipient(s)` });
    return Response.json({ ok: true, count: leads.length, to: r.to?.length ?? 0 });
  } catch (e) {
    await logAudit({ action: "website_alert_failed", targetType: "website_lead", targetId: "reminder", details: String(e.message).slice(0, 200) });
    return Response.json({ error: "reminder send failed" }, { status: 502 });
  }
}
