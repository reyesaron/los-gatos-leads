import { validateApiKey } from "@/lib/api-keys";
import { parseAdf } from "@/lib/adf";
import { upsertWebsiteLead, initWebsiteLeadsTable } from "@/lib/website-leads-db";
import { isEncryptionConfigured } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";
import { getClientIP } from "@/lib/auth";

// POST /api/leads/website — receive one ADF XML lead from the Apex website.
// Auth: Authorization: Bearer <website api key>. Body: one ADF 1.0 document.
// 2xx = received (never re-sent); 401 = bad/missing key; 400 = unparseable.

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request) {
  const ip = getClientIP(request);
  const userAgent = request.headers.get("user-agent") || "";

  // 1. Authenticate.
  const auth = request.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const presented = m ? m[1].trim() : null;
  let authorized = false;
  try { authorized = await validateApiKey(presented); } catch { authorized = false; }
  if (!authorized) {
    await logAudit({ action: "website_lead_rejected", ip, targetType: "website_lead", targetId: null, details: "bad or missing api key", userAgent });
    return json({ error: "unauthorized" }, 401);
  }

  // 2. Refuse to store PII unencrypted — fail closed if the key is absent.
  if (!isEncryptionConfigured()) {
    return json({ error: "server not configured for encrypted storage" }, 503);
  }

  // 3. Read + parse the body.
  let xml = "";
  try { xml = await request.text(); } catch { xml = ""; }
  if (!xml.trim()) return json({ error: "empty body" }, 400);

  let lead;
  try { lead = parseAdf(xml); } catch (e) { return json({ error: "unparseable ADF: " + e.message }, 400); }

  // id can be the literal "unsaved"; name + email are always present per spec.
  if (!lead.adfId || !lead.name || !lead.email) {
    return json({ error: "missing required fields (id, name, or email)" }, 400);
  }

  // 4. Store (idempotent on the ADF id).
  try {
    await initWebsiteLeadsTable();
    const res = await upsertWebsiteLead(lead);
    // Audit WITHOUT PII: only the lead id, project type, and the not-a-fit flag.
    await logAudit({
      action: "website_lead_received",
      ip,
      targetType: "website_lead",
      targetId: lead.adfId,
      details: `project=${lead.projectType || "?"} notAFit=${lead.notAFit} dup=${!res.created}`,
      userAgent,
    });
    return json({ ok: true, id: res.id, duplicate: !res.created }, 200);
  } catch (e) {
    // 5xx => the website marks it failed and retries later. Don't leak internals.
    console.error("website lead store error:", e.message);
    return json({ error: "could not store lead" }, 500);
  }
}
