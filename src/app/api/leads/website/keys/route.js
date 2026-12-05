import { verifyToken } from "@/lib/auth";
import { listApiKeys, rotateApiKey, revokeApiKey, initApiKeyTable } from "@/lib/api-keys";
import { logAudit } from "@/lib/audit";
import { cookies } from "next/headers";

// Admin-only management of the website inbound API keys.
// GET  — list key metadata (never the secret).
// POST — { action: "rotate", graceHours? } generate a new key (secret shown once);
//        { action: "revoke", id } kill a key immediately.

async function requireAdmin() {
  try {
    const c = await cookies();
    const token = c.get("auth-token")?.value;
    if (!token) return null;
    const p = verifyToken(token);
    if (!p || p.role !== "admin") return null;
    return p;
  } catch {
    return null;
  }
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  await initApiKeyTable();
  const keys = await listApiKeys();
  return Response.json({ keys });
}

export async function POST(request) {
  const admin = await requireAdmin();
  if (!admin) return Response.json({ error: "Admin access required" }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const action = body.action;

  if (action === "rotate") {
    const graceHours = body.graceHours != null ? Number(body.graceHours) : 24;
    const { secret, fingerprint } = await rotateApiKey(body.label || "website", admin.email, graceHours);
    await logAudit({
      action: "website_key_rotated",
      userName: admin.name, userEmail: admin.email, userRole: "admin",
      targetType: "api_key", targetId: fingerprint,
      details: `new key issued; prior keys expire in ${graceHours}h`,
    });
    // secret returned ONCE — the UI must tell the admin to copy it now.
    return Response.json({ ok: true, secret, fingerprint });
  }

  if (action === "revoke") {
    if (!body.id) return Response.json({ error: "id required" }, { status: 400 });
    await revokeApiKey(body.id);
    await logAudit({
      action: "website_key_revoked",
      userName: admin.name, userEmail: admin.email, userRole: "admin",
      targetType: "api_key", targetId: body.id, details: "key revoked immediately",
    });
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
