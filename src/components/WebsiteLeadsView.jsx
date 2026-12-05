'use client';
import { useState, useEffect } from "react";

const RED = "#dc2626";
const RED_DARK = "#450a0a";
const BG = "#0a0a0a";
const CARD = "#141414";
const BORDER = "#262626";
const TEXT = "#e5e5e5";
const MUTED = "#737373";
const DIM = "#404040";
const GREEN = "#4ade80";
const AMBER = "#fbbf24";

const STATUSES = ["new", "contacted", "qualified", "proposal", "won", "lost", "not a fit"];
const CLOSED = new Set(["won", "lost", "not a fit"]);
const TEAM = ["Aron", "Daniel", "Joseph"];

const sel = { padding: "5px 8px", borderRadius: 4, border: `1px solid ${BORDER}`, background: BG, color: TEXT, fontSize: 12 };
const btn = (color = MUTED) => ({ padding: "5px 10px", borderRadius: 4, border: `1px solid ${BORDER}`, background: BG, color, fontSize: 11, fontWeight: 600, cursor: "pointer" });
const badge = (bg, fg) => ({ fontSize: 9, padding: "2px 6px", borderRadius: 3, background: bg, color: fg, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" });

// Leads carry a UTC requestdate; the business is in California.
const fmtLA = (iso) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

export default function WebsiteLeadsView({ currentUser }) {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [hideNotFit, setHideNotFit] = useState(true);
  const [statusFilter, setStatusFilter] = useState("open");
  const [q, setQ] = useState("");
  const isAdmin = currentUser?.role === "admin";
  const me = (currentUser?.name || "").split(" ")[0];
  const team = TEAM.includes(me) || !me ? TEAM : [me, ...TEAM];

  const load = () =>
    fetch(`/api/leads/website/list?_t=${Date.now()}`)
      .then((r) => r.json())
      .then((d) => { if (d.error) setErr(d.error); else setLeads(d.leads || []); })
      .catch(() => setErr("Could not load website leads"))
      .finally(() => setLoading(false));

  useEffect(() => { load(); }, []);

  const update = async (id, fields) => {
    try {
      const r = await fetch("/api/leads/website/list", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...fields }) });
      const d = await r.json();
      if (d.leads) setLeads(d.leads);
    } catch {}
  };

  const visible = leads.filter((l) => {
    if (hideNotFit && l.notAFit) return false;
    if (statusFilter === "open" && CLOSED.has(l.status)) return false;
    if (statusFilter !== "open" && statusFilter !== "all" && l.status !== statusFilter) return false;
    if (q) {
      const s = q.toLowerCase();
      return [l.name, l.email, l.city, l.projectType, l.message].some((v) => (v || "").toLowerCase().includes(s));
    }
    return true;
  });

  const notFitCount = leads.filter((l) => l.notAFit).length;

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "14px 20px 40px" }}>
      {isAdmin && <ApiKeyPanel />}

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, flex: 1 }}>Website Leads <span style={{ color: MUTED, fontWeight: 400, fontSize: 12 }}>· apexdesign.build contact form</span></div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, city, message" style={{ ...sel, width: 220 }} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={sel}>
          <option value="open">Open</option>
          <option value="all">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label style={{ fontSize: 11, color: MUTED, display: "flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
          <input type="checkbox" checked={hideNotFit} onChange={(e) => setHideNotFit(e.target.checked)} /> Hide not-a-fit{notFitCount > 0 ? ` (${notFitCount})` : ""}
        </label>
      </div>

      {loading && <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading website leads...</div>}
      {err && <div style={{ background: RED_DARK, border: `1px solid ${RED}44`, borderRadius: 6, padding: "8px 12px", fontSize: 12, color: RED }}>{err}</div>}
      {!loading && !err && visible.length === 0 && (
        <div style={{ padding: 40, textAlign: "center", color: MUTED, fontSize: 13 }}>
          {leads.length === 0 ? "No website leads yet. They'll appear here as soon as the contact form sends one." : "No leads match these filters."}
        </div>
      )}

      {visible.map((l) => (
        <div key={l.id} style={{ background: CARD, borderRadius: 6, border: `1px solid ${l.notAFit ? AMBER + "44" : BORDER}`, padding: "12px 14px", marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: TEXT }}>{l.name || "(no name)"}</span>
            {l.notAFit && <span style={badge("#422006", AMBER)}>Not a fit</span>}
            {l.consent
              ? <span style={badge("#052e16", GREEN)}>OK to call / text</span>
              : <span style={badge(RED_DARK, RED)}>Email only</span>}
            {l.adfId === "unsaved" && <span style={badge("#1c1c1c", MUTED)}>unsaved on website</span>}
            <span style={{ marginLeft: "auto", fontSize: 11, color: MUTED }}>{fmtLA(l.requestDate || l.receivedAt)}</span>
          </div>

          <div style={{ fontSize: 12, color: MUTED, marginBottom: 6 }}>
            {[l.projectType, l.stage, l.budget, l.city].filter(Boolean).join(" · ") || "No project details given"}
          </div>

          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, marginBottom: 8 }}>
            {l.email && <a href={`mailto:${l.email}`} style={{ color: TEXT, textDecoration: "none" }}>✉ {l.email}</a>}
            {l.phone && (l.consent
              ? <a href={`tel:${l.phone.replace(/[^\d+]/g, "")}`} style={{ color: GREEN, textDecoration: "none", fontWeight: 600 }}>📞 {l.phone}</a>
              : <span style={{ color: DIM }} title="Customer did not consent to calls or texts">📞 {l.phone} (do not call)</span>)}
          </div>

          {l.message && (
            <div style={{ fontSize: 13, color: TEXT, whiteSpace: "pre-wrap", background: BG, border: `1px solid ${BORDER}`, borderRadius: 4, padding: "8px 10px", marginBottom: 10, lineHeight: 1.45 }}>{l.message}</div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, color: MUTED }}>Status:</span>
            <select value={l.status || "new"} onChange={(e) => update(l.id, { status: e.target.value })} style={sel}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <span style={{ fontSize: 11, color: MUTED }}>Assigned:</span>
            <select value={l.assignedTo || ""} onChange={(e) => update(l.id, { assignedTo: e.target.value || null })} style={sel}>
              <option value="">Unassigned</option>
              {team.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {!l.assignedTo && me && (
              <button onClick={() => update(l.id, { assignedTo: me })} style={btn(RED)}>Assign to me</button>
            )}
            <span style={{ marginLeft: "auto", fontSize: 10, color: DIM }}>lead #{l.adfId}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// Admin-only: manage the bearer keys the website uses to push leads.
function ApiKeyPanel() {
  const [open, setOpen] = useState(false);
  const [keys, setKeys] = useState([]);
  const [newSecret, setNewSecret] = useState(null); // shown once
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pushUrl, setPushUrl] = useState("");

  useEffect(() => { setPushUrl(`${window.location.origin}/api/leads/website`); }, []);

  const load = () => fetch(`/api/leads/website/keys?_t=${Date.now()}`).then((r) => r.json()).then((d) => setKeys(d.keys || [])).catch(() => {});
  useEffect(() => { if (open) load(); }, [open]);

  const rotate = async () => {
    if (!window.confirm("Generate a new website API key?\n\nThe current key keeps working for 24 hours so the website can switch over, then it expires. The new key is shown ONCE — copy it and send it to the website developer privately.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/leads/website/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "rotate", graceHours: 24 }) });
      const d = await r.json();
      if (d.secret) { setNewSecret(d.secret); setCopied(false); }
      load();
    } finally { setBusy(false); }
  };

  const revoke = async (k) => {
    if (!window.confirm(`Revoke key ${k.fingerprint} immediately?\n\nAny website push using it will get 401 until a new key is configured there.`)) return;
    await fetch("/api/leads/website/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "revoke", id: k.id }) });
    load();
  };

  const copy = (text) => navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {});

  const keyState = (k) => k.revoked ? { label: "Revoked", color: DIM }
    : !k.active ? { label: "Expired", color: DIM }
    : k.expires_at ? { label: `Expires ${fmtLA(k.expires_at)}`, color: AMBER }
    : { label: "Active", color: GREEN };

  return (
    <div style={{ background: CARD, borderRadius: 6, border: `1px solid ${BORDER}`, marginBottom: 16 }}>
      <button onClick={() => setOpen((o) => !o)} style={{ width: "100%", textAlign: "left", background: "transparent", border: "none", color: MUTED, padding: "10px 14px", fontSize: 11, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", cursor: "pointer" }}>
        {open ? "▾" : "▸"} Website Integration — API Keys <span style={{ color: DIM, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(admin)</span>
      </button>

      {open && (
        <div style={{ padding: "0 14px 14px" }}>
          <div style={{ fontSize: 11, color: MUTED, marginBottom: 10 }}>
            Push URL for the website: <code style={{ color: TEXT, background: BG, padding: "2px 6px", borderRadius: 3 }}>{pushUrl}</code>
            <button onClick={() => copy(pushUrl)} style={{ ...btn(), marginLeft: 6 }}>Copy</button>
          </div>

          {newSecret && (
            <div style={{ background: "#052e16", border: `1px solid ${GREEN}55`, borderRadius: 6, padding: "10px 12px", marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: GREEN, fontWeight: 700, marginBottom: 6 }}>NEW KEY — shown once. Copy it now and send it to the website developer privately.</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <code style={{ fontSize: 13, color: TEXT, background: BG, padding: "6px 10px", borderRadius: 4, wordBreak: "break-all" }}>{newSecret}</code>
                <button onClick={() => copy(newSecret)} style={btn(GREEN)}>{copied ? "Copied ✓" : "Copy"}</button>
                <button onClick={() => setNewSecret(null)} style={btn()}>Dismiss</button>
              </div>
            </div>
          )}

          {keys.length === 0 && <div style={{ fontSize: 12, color: MUTED, marginBottom: 10 }}>No keys yet — generate one to let the website start pushing leads.</div>}
          {keys.map((k) => {
            const st = keyState(k);
            return (
              <div key={k.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: `1px solid ${BORDER}`, fontSize: 12 }}>
                <code style={{ color: TEXT }}>{k.fingerprint}</code>
                <span style={{ color: MUTED }}>{k.label}</span>
                <span style={{ color: DIM, fontSize: 11 }}>created {fmtLA(k.created_at)}</span>
                <span style={{ marginLeft: "auto", color: st.color, fontSize: 11, fontWeight: 600 }}>{st.label}</span>
                {k.active && <button onClick={() => revoke(k)} style={btn(DIM)}>Revoke</button>}
              </div>
            );
          })}

          <button onClick={rotate} disabled={busy} style={{ ...btn(RED), marginTop: 10, padding: "7px 14px", fontSize: 12 }}>
            {busy ? "Generating..." : keys.some((k) => k.active) ? "Generate New Key (rotate)" : "Generate Key"}
          </button>
        </div>
      )}
    </div>
  );
}
