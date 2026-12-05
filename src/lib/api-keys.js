import { neon } from "@neondatabase/serverless";
import crypto from "crypto";

// Inbound API keys for the website -> CRM lead push. Admins rotate these from
// the control panel; the plaintext secret is shown ONCE at generation and only
// a SHA-256 hash is stored, so a leak of our own DB can't reveal a live key.
//
// Rotation keeps the previous key valid for a grace window (default 24h) so the
// website never breaks the instant a new key is issued. The ingest endpoint
// accepts ANY key that is unrevoked and unexpired.

function db() {
  return neon(process.env.DATABASE_URL);
}

function hashKey(secret) {
  return crypto.createHash("sha256").update(String(secret)).digest("hex");
}

export async function initApiKeyTable() {
  const sql = db();
  await sql`CREATE TABLE IF NOT EXISTS website_api_keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    key_hash text NOT NULL,
    fingerprint text NOT NULL,
    label text,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by text,
    expires_at timestamptz,
    revoked boolean NOT NULL DEFAULT false
  )`;
  await sql`CREATE INDEX IF NOT EXISTS idx_wak_hash ON website_api_keys (key_hash)`;
}

// True iff the presented secret matches a currently-valid key.
export async function validateApiKey(presented) {
  if (!presented) return false;
  const sql = db();
  const rows = await sql`
    SELECT id FROM website_api_keys
    WHERE key_hash = ${hashKey(presented)}
      AND revoked = false
      AND (expires_at IS NULL OR expires_at > now())
    LIMIT 1`;
  return rows.length > 0;
}

// Metadata only — never the secret or its hash.
export async function listApiKeys() {
  const sql = db();
  return await sql`
    SELECT id, fingerprint, label, created_at, created_by, expires_at, revoked,
           (revoked = false AND (expires_at IS NULL OR expires_at > now())) AS active
    FROM website_api_keys
    ORDER BY created_at DESC`;
}

// Generate a new key; existing active keys expire after graceHours (0 = revoke
// them immediately). Returns the plaintext secret ONCE.
export async function rotateApiKey(label, createdBy, graceHours = 24) {
  const sql = db();
  await initApiKeyTable();
  const secret = "lgk_" + crypto.randomBytes(24).toString("base64url"); // ~36 chars
  const fingerprint = secret.slice(0, 7) + "…" + secret.slice(-4);

  if (graceHours > 0) {
    await sql`UPDATE website_api_keys
      SET expires_at = now() + make_interval(hours => ${graceHours})
      WHERE revoked = false AND expires_at IS NULL`;
  } else {
    await sql`UPDATE website_api_keys
      SET revoked = true
      WHERE revoked = false AND expires_at IS NULL`;
  }

  await sql`INSERT INTO website_api_keys (key_hash, fingerprint, label, created_by)
    VALUES (${hashKey(secret)}, ${fingerprint}, ${label || "website"}, ${createdBy || ""})`;

  return { secret, fingerprint };
}

// Immediately revoke one key by id (admin "kill now" action).
export async function revokeApiKey(id) {
  const sql = db();
  await sql`UPDATE website_api_keys SET revoked = true WHERE id = ${id}`;
}
