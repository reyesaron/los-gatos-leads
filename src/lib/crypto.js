import crypto from "crypto";

// AES-256-GCM field encryption for website-lead PII (email, phone, message).
// The master key lives in env LEAD_ENCRYPTION_KEY (32 bytes, base64). It is NOT
// in the repo and must be backed up off-server (password manager): losing it
// makes every encrypted field permanently unrecoverable.
//
// Stored format: "v1:<iv b64>:<authTag b64>:<ciphertext b64>". The version
// prefix lets us rotate the scheme later without guessing at old rows.

const ALG = "aes-256-gcm";

function getKey() {
  const b64 = process.env.LEAD_ENCRYPTION_KEY;
  if (!b64) throw new Error("LEAD_ENCRYPTION_KEY is not set");
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) throw new Error("LEAD_ENCRYPTION_KEY must decode to 32 bytes");
  return key;
}

export function isEncryptionConfigured() {
  try { getKey(); return true; } catch { return false; }
}

// Returns null for null/empty input (an absent phone stays absent, not "").
export function encryptField(plaintext) {
  if (plaintext == null || plaintext === "") return null;
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALG, key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

// Returns null on any malformed/undecryptable input rather than throwing, so a
// single bad row can never take down a whole list render.
export function decryptField(blob) {
  if (blob == null || blob === "") return null;
  try {
    const parts = String(blob).split(":");
    if (parts.length !== 4 || parts[0] !== "v1") return null;
    const key = getKey();
    const iv = Buffer.from(parts[1], "base64");
    const tag = Buffer.from(parts[2], "base64");
    const ct = Buffer.from(parts[3], "base64");
    const d = crypto.createDecipheriv(ALG, key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
