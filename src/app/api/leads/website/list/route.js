import { verifyToken } from "@/lib/auth";
import { listWebsiteLeads, updateWebsiteLead, initWebsiteLeadsTable } from "@/lib/website-leads-db";
import { auditFromRequest } from "@/lib/audit-helper";
import { cookies } from "next/headers";

// Website leads for the CRM UI. Any signed-in user may read and work them;
// PII is decrypted server-side here (the client never sees ciphertext).
// GET  — list all website leads (newest first).
// POST — { id, status?, assignedTo? } update workflow fields only.

async function requireUser() {
  try {
    const c = await cookies();
    const token = c.get("auth-token")?.value;
    if (!token) return null;
    return verifyToken(token) || null;
  } catch {
    return null;
  }
}

export async function GET() {
  const user = await requireUser();
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  await initWebsiteLeadsTable();
  const leads = await listWebsiteLeads();
  return Response.json(
    { leads },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}

export async function POST(request) {
  const user = await requireUser();
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (!body.id) return Response.json({ error: "id required" }, { status: 400 });

  await updateWebsiteLead(body.id, { status: body.status, assignedTo: body.assignedTo });
  await auditFromRequest(request, {
    action: "website_lead_updated",
    targetType: "website_lead",
    targetId: body.id,
    details: `status=${body.status ?? "-"} assigned=${body.assignedTo ?? "-"}`,
  });

  const leads = await listWebsiteLeads();
  return Response.json({ ok: true, leads });
}
