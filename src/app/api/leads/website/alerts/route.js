import { verifyToken } from "@/lib/auth";
import { getAlertSettings, saveAlertSettings, resolveRecipients, alertSenderInfo, sendTestAlert } from "@/lib/alerts";
import { logAudit } from "@/lib/audit";
import { cookies } from "next/headers";

// Admin-only lead-alert settings.
// GET  — current settings, sender info, and who would receive alerts right now.
// POST — { action: "save", settings: {...} } or { action: "test" }.

async function requireAdmin() {
  try {
    const c = await cookies();
    const token = c.get("auth-token")?.value;
    if (!token) return null;
    const p = verifyToken(token);
    return p && p.role === "admin" ? p : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const settings = await getAlertSettings();
  const effectiveRecipients = await resolveRecipients(settings);
  return Response.json({ settings, sender: alertSenderInfo(), effectiveRecipients });
}

export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const body = await request.json().catch(() => ({}));

  if (body.action === "save") {
    const settings = await saveAlertSettings(body.settings || {}, admin.email);
    await logAudit({
      action: "website_alerts_updated",
      userName: admin.name, userEmail: admin.email, userRole: "admin",
      targetType: "settings", targetId: "lead_alerts",
      details: `enabled=${settings.enabled} reminders=${settings.reminderEnabled} recipients=${settings.recipients.length || "all-approved"}`,
    });
    const effectiveRecipients = await resolveRecipients(settings);
    return Response.json({ ok: true, settings, effectiveRecipients });
  }

  if (body.action === "test") {
    try {
      const { to } = await sendTestAlert();
      await logAudit({ action: "website_alert_test", userName: admin.name, userEmail: admin.email, userRole: "admin", targetType: "settings", targetId: "lead_alerts", details: `test sent to ${to.length}` });
      return Response.json({ ok: true, to });
    } catch (e) {
      return Response.json({ error: "Test failed: " + e.message }, { status: 502 });
    }
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
