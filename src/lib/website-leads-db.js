import { neon } from "@neondatabase/serverless";
import crypto from "crypto";
import { encryptField, decryptField } from "./crypto.js";

// Website leads live in their own Neon table, fully separate from the permit/
// scrape leads (which stay in blob storage). Contact methods and the message
// are encrypted at rest; name stays plaintext so the CRM can search by it.

function db() {
  return neon(process.env.DATABASE_URL);
}

export async function initWebsiteLeadsTable() {
  const sql = db();
  await sql`CREATE TABLE IF NOT EXISTS website_leads (
    id text PRIMARY KEY,
    adf_id text NOT NULL,
    request_date timestamptz,
    received_at timestamptz NOT NULL DEFAULT now(),
    name text,
    email_enc text,
    phone_enc text,
    message_enc text,
    project_type text,
    stage text,
    budget text,
    city text,
    not_a_fit boolean NOT NULL DEFAULT false,
    consent boolean NOT NULL DEFAULT false,
    source_url text,
    status text NOT NULL DEFAULT 'new',
    assigned_to text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS idx_wl_received ON website_leads (received_at DESC)`;
  // Alert bookkeeping (added after the table first shipped; idempotent)
  await sql`ALTER TABLE website_leads ADD COLUMN IF NOT EXISTS alert_sent_at timestamptz`;
  await sql`ALTER TABLE website_leads ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz`;
}

// Idempotent on the ADF id (the website retries on timeout). An id of "unsaved"
// has no stable key, so each one is stored as a brand-new row per the scope.
// Returns { id, created } where created=false means this was a duplicate.
export async function upsertWebsiteLead(lead) {
  const sql = db();
  const isUnsaved = !lead.adfId || lead.adfId === "unsaved";
  const id = isUnsaved ? "unsaved-" + crypto.randomUUID() : lead.adfId;

  const emailEnc = encryptField(lead.email);
  const phoneEnc = encryptField(lead.phone);
  const messageEnc = encryptField(lead.message);

  if (isUnsaved) {
    await sql`INSERT INTO website_leads
      (id, adf_id, request_date, name, email_enc, phone_enc, message_enc,
       project_type, stage, budget, city, not_a_fit, consent, source_url)
      VALUES (${id}, 'unsaved', ${lead.requestDate}, ${lead.name}, ${emailEnc}, ${phoneEnc}, ${messageEnc},
       ${lead.projectType}, ${lead.stage}, ${lead.budget}, ${lead.city}, ${lead.notAFit}, ${lead.consent}, ${lead.sourceUrl})`;
    return { id, created: true };
  }

  const rows = await sql`INSERT INTO website_leads
    (id, adf_id, request_date, name, email_enc, phone_enc, message_enc,
     project_type, stage, budget, city, not_a_fit, consent, source_url)
    VALUES (${id}, ${lead.adfId}, ${lead.requestDate}, ${lead.name}, ${emailEnc}, ${phoneEnc}, ${messageEnc},
     ${lead.projectType}, ${lead.stage}, ${lead.budget}, ${lead.city}, ${lead.notAFit}, ${lead.consent}, ${lead.sourceUrl})
    ON CONFLICT (id) DO UPDATE SET
      request_date = EXCLUDED.request_date,
      name = EXCLUDED.name,
      email_enc = EXCLUDED.email_enc,
      phone_enc = EXCLUDED.phone_enc,
      message_enc = EXCLUDED.message_enc,
      project_type = EXCLUDED.project_type,
      stage = EXCLUDED.stage,
      budget = EXCLUDED.budget,
      city = EXCLUDED.city,
      not_a_fit = EXCLUDED.not_a_fit,
      consent = EXCLUDED.consent,
      source_url = EXCLUDED.source_url,
      updated_at = now()
    RETURNING (xmax = 0) AS inserted`;

  return { id, created: rows[0]?.inserted ?? false };
}

function hydrate(r) {
  return {
    id: r.id,
    adfId: r.adf_id,
    requestDate: r.request_date,
    receivedAt: r.received_at,
    name: r.name,
    email: decryptField(r.email_enc),
    phone: decryptField(r.phone_enc),
    message: decryptField(r.message_enc),
    projectType: r.project_type,
    stage: r.stage,
    budget: r.budget,
    city: r.city,
    notAFit: r.not_a_fit,
    consent: r.consent,
    sourceUrl: r.source_url,
    status: r.status,
    assignedTo: r.assigned_to,
    alertSentAt: r.alert_sent_at,
    reminderSentAt: r.reminder_sent_at,
  };
}

export async function listWebsiteLeads() {
  const sql = db();
  const rows = await sql`SELECT * FROM website_leads ORDER BY received_at DESC`;
  return rows.map(hydrate);
}

export async function updateWebsiteLead(id, fields) {
  const sql = db();
  const allowed = {};
  if (fields.status !== undefined) allowed.status = fields.status;
  if (fields.assignedTo !== undefined) allowed.assigned_to = fields.assignedTo;
  if (Object.keys(allowed).length === 0) return;
  // Only status / assigned_to are client-writable; PII is never updated here.
  if (allowed.status !== undefined && allowed.assigned_to !== undefined) {
    await sql`UPDATE website_leads SET status = ${allowed.status}, assigned_to = ${allowed.assigned_to}, updated_at = now() WHERE id = ${id}`;
  } else if (allowed.status !== undefined) {
    await sql`UPDATE website_leads SET status = ${allowed.status}, updated_at = now() WHERE id = ${id}`;
  } else {
    await sql`UPDATE website_leads SET assigned_to = ${allowed.assigned_to}, updated_at = now() WHERE id = ${id}`;
  }
}

// --- Alert bookkeeping ---

export async function markAlertSent(id) {
  await db()`UPDATE website_leads SET alert_sent_at = now() WHERE id = ${id}`;
}

// "Untouched" = still status 'new' and unassigned. Not-a-fit leads are excluded
// (they aren't worked as sales leads). Each lead is reminded at most once.
export async function findUntouchedLeads(hours) {
  const rows = await db()`SELECT * FROM website_leads
    WHERE status = 'new' AND assigned_to IS NULL AND not_a_fit = false
      AND reminder_sent_at IS NULL
      AND received_at < now() - make_interval(hours => ${hours})
    ORDER BY received_at`;
  return rows.map(hydrate);
}

export async function markRemindersSent(ids) {
  if (!ids.length) return;
  await db()`UPDATE website_leads SET reminder_sent_at = now() WHERE id = ANY(${ids}::text[])`;
}
