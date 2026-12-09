import { neon } from "@neondatabase/serverless";

// Small key/value settings store in Neon (jsonb values). Used for things an
// admin toggles at runtime, like lead alerts — not for secrets (those stay in env).

function db() {
  return neon(process.env.DATABASE_URL);
}

export async function initSettingsTable() {
  await db()`CREATE TABLE IF NOT EXISTS app_settings (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by text
  )`;
}

export async function getSetting(key, fallback = null) {
  try {
    const rows = await db()`SELECT value FROM app_settings WHERE key = ${key}`;
    return rows.length ? rows[0].value : fallback;
  } catch {
    return fallback;
  }
}

export async function setSetting(key, value, updatedBy) {
  await initSettingsTable();
  await db()`INSERT INTO app_settings (key, value, updated_by)
    VALUES (${key}, ${JSON.stringify(value)}::jsonb, ${updatedBy || null})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
}
