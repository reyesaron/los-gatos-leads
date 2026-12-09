'use client';
import { useState, useEffect, useMemo } from "react";
import DatePicker from "@/components/DatePicker";
import { MobileContactView } from "@/components/MobileRecordView";

const RED = "#dc2626";
const RED_DARK = "#450a0a";
const BG = "#0a0a0a";
const CARD = "#141414";
const BORDER = "#262626";
const TEXT = "#e5e5e5";
const MUTED = "#737373";
const DIM = "#404040";

const CITIES = ["Los Gatos", "Saratoga", "San Jose", "Sunnyvale", "Cupertino", "Mountain View", "Woodside", "Atherton", "Los Altos", "Los Altos Hills", "Palo Alto", "Milpitas", "Morgan Hill", "Campbell"];
const iS = { padding: "6px 10px", borderRadius: 5, border: `1px solid ${BORDER}`, background: "#111", color: TEXT, fontSize: 12, outline: "none", width: "100%" };

const ROLE_CONFIG = {
  Architect: { title: "Architect & Designer Database", singular: "Architect", specialtyPlaceholder: "Custom homes, ADUs, historic...", firmLabel: "Firm" },
  Designer: { title: "Interior Designer Database", singular: "Designer", specialtyPlaceholder: "Kitchens, bathrooms, whole-home...", firmLabel: "Studio / Firm" },
  Realtor: { title: "Realtor Database", singular: "Realtor", specialtyPlaceholder: "Luxury, new construction, teardowns...", firmLabel: "Brokerage" },
};

const INTERACTION_TYPES = ["Call", "Meeting", "Lunch", "Email", "Text", "Referral", "Note"];
import { TEAM, defaultAuthor } from "@/lib/team";
const RELATIONSHIP_STATUSES = ["New", "Reached Out", "Connected", "Active Referrer", "Inactive"];
const REL_COLORS = { New: MUTED, "Reached Out": "#60a5fa", Connected: "#4ade80", "Active Referrer": "#dc2626", Inactive: "#404040" };

function InteractionLog({ contact, apiPath, onUpdate }) {
  const [noteText, setNoteText] = useState("");
  const [noteType, setNoteType] = useState("Call");
  const [noteAuthor, setNoteAuthor] = useState(defaultAuthor(currentUser));
  const [saving, setSaving] = useState(false);

  const addInteraction = async () => {
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "addInteraction", id: contact.id, type: noteType, note: noteText.trim(), author: noteAuthor }),
      });
      const data = await res.json();
      if (data.contacts || data.architects) onUpdate(data.contacts || data.architects);
      setNoteText("");
    } catch {}
    setSaving(false);
  };

  const interactions = contact.interactions || [];
  const typeColors = { Call: "#60a5fa", Meeting: "#4ade80", Lunch: "#fbbf24", Email: "#a78bfa", Text: "#94a3b8", Referral: "#dc2626", Note: "#737373" };

  return (
    <div style={{ marginTop: 8, borderTop: `1px solid ${BORDER}`, paddingTop: 8 }}>
      <div style={{ display: "flex", gap: 4, marginBottom: 6, alignItems: "flex-start" }}>
        <select value={noteAuthor} onChange={e => setNoteAuthor(e.target.value)} style={{ ...iS, width: 80, flexShrink: 0, padding: "4px 6px", fontSize: 11 }}>
          {TEAM.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={noteType} onChange={e => setNoteType(e.target.value)} style={{ ...iS, width: 75, flexShrink: 0, padding: "4px 6px", fontSize: 11 }}>
          {INTERACTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <input value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Log interaction..." onKeyDown={e => { if (e.key === "Enter") addInteraction(); }} style={{ ...iS, flex: 1, padding: "4px 8px", fontSize: 11 }} />
        <button onClick={addInteraction} disabled={!noteText.trim() || saving} style={{ padding: "4px 10px", borderRadius: 4, border: "none", background: noteText.trim() ? RED : "#1c1c1c", color: "#fff", fontSize: 11, fontWeight: 600, cursor: noteText.trim() ? "pointer" : "default", opacity: noteText.trim() ? 1 : 0.4, flexShrink: 0 }}>Log</button>
      </div>
      {interactions.length > 0 && (
        <div style={{ maxHeight: 150, overflowY: "auto" }}>
          {interactions.map((n, i) => (
            <div key={i} style={{ marginBottom: 4, fontSize: 11, lineHeight: 1.4, display: "flex", gap: 6, alignItems: "flex-start" }}>
              <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 4px", borderRadius: 3, background: `${typeColors[n.type] || MUTED}22`, color: typeColors[n.type] || MUTED, whiteSpace: "nowrap", marginTop: 1 }}>{n.type}</span>
              <div style={{ flex: 1 }}>
                <span style={{ color: TEXT, fontWeight: 600 }}>{n.author}</span>
                <span style={{ color: DIM, marginLeft: 6, fontSize: 10 }}>{new Date(n.timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" })} {new Date(n.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
                <div style={{ color: MUTED, marginTop: 1 }}>{n.note}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ContactsView({ role, apiPath, crmData, scored, currentUser }) {
  const config = ROLE_CONFIG[role] || ROLE_CONFIG.Architect;
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ name: "", firm: "", phone: "", email: "", url: "", socials: "", cities: [], specialty: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [mobileContact, setMobileContact] = useState(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 640);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    fetch(`${apiPath}?_t=${Date.now()}`).then(r => r.json()).then(d => setContacts(d.architects || d.contacts || [])).catch(() => {}).finally(() => setLoading(false));
  }, [apiPath]);

  // Auto-detect from CRM contact data
  const crmContacts = useMemo(() => {
    const map = {};
    for (const p of scored) {
      const crm = crmData[p._leadId];
      if (crm?.contactRole === role && crm.contactName) {
        const name = crm.contactName.trim();
        if (!map[name]) map[name] = { name, projects: [], cities: new Set(), phone: crm.contactPhone || "", email: crm.contactEmail || "" };
        map[name].projects.push(p.address);
        map[name].cities.add(p.city || "Los Gatos");
      }
    }
    return Object.values(map).map(a => ({ ...a, cities: [...a.cities], projectCount: a.projects.length, source: "crm" }));
  }, [scored, crmData, role]);

  // Merge manual + CRM contacts, dedup by name
  const allContacts = useMemo(() => {
    const merged = [...contacts.map(a => ({ ...a, projectCount: 0, projects: [], source: "manual" }))];
    for (const ca of crmContacts) {
      const existing = merged.find(m => m.name.toLowerCase() === ca.name.toLowerCase());
      if (existing) {
        existing.projectCount = ca.projectCount;
        existing.projects = ca.projects;
        if (!existing.phone && ca.phone) existing.phone = ca.phone;
        if (!existing.email && ca.email) existing.email = ca.email;
        if (ca.cities.length) existing.cities = [...new Set([...(existing.cities || []), ...ca.cities])];
        existing.source = "both";
      } else {
        merged.push(ca);
      }
    }
    merged.sort((a, b) => b.projectCount - a.projectCount || a.name.localeCompare(b.name));
    return merged;
  }, [contacts, crmContacts]);

  const { activeContacts, inactiveContacts } = useMemo(() => {
    let list = allContacts;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(a => a.name.toLowerCase().includes(q) || (a.firm || "").toLowerCase().includes(q) || (a.specialty || "").toLowerCase().includes(q) || (a.cities || []).some(c => c.toLowerCase().includes(q)));
    }
    return {
      activeContacts: list.filter(a => a.relationshipStatus !== "Inactive"),
      inactiveContacts: list.filter(a => a.relationshipStatus === "Inactive"),
    };
  }, [allContacts, search]);

  const resetForm = () => { setForm({ name: "", firm: "", phone: "", email: "", url: "", socials: "", cities: [], specialty: "", notes: "" }); setEditId(null); setShowForm(false); };

  const doSubmit = async () => {
    setSaving(true);
    const action = editId ? "update" : "add";
    const body = { action, ...form, ...(editId ? { id: editId } : {}) };
    try {
      const res = await fetch(apiPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.architects || data.contacts) setContacts(data.architects || data.contacts);
      resetForm();
    } catch {}
    setSaving(false);
  };

  const submit = () => {
    if (!form.name.trim()) return;
    if (!editId) {
      // Check for existing inactive contact with same name
      const inactive = allContacts.find(a => a.name.toLowerCase() === form.name.trim().toLowerCase() && a.relationshipStatus === "Inactive");
      if (inactive) {
        setConfirmDialog({
          message: `"${inactive.name}" already exists as an inactive contact. Would you like to reactivate them instead?`,
          confirmLabel: "Reactivate",
          onConfirm: () => { doUpdateRelationship(inactive.id, "New"); setConfirmDialog(null); resetForm(); setShowInactive(false); },
          onDeny: () => { setConfirmDialog(null); doSubmit(); },
          denyLabel: "Add Anyway",
        });
        return;
      }
      // Check for existing active contact
      const active = allContacts.find(a => a.name.toLowerCase() === form.name.trim().toLowerCase() && a.relationshipStatus !== "Inactive");
      if (active) {
        setConfirmDialog({
          message: `"${active.name}" already exists in your contacts.`,
          onConfirm: () => setConfirmDialog(null),
          confirmLabel: "OK",
        });
        return;
      }
    }
    doSubmit();
  };

  const deleteContact = async (id) => {
    try {
      const res = await fetch(apiPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id }) });
      const data = await res.json();
      if (data.architects || data.contacts) setContacts(data.architects || data.contacts);
    } catch {}
  };

  const startEdit = (a) => {
    setForm({ name: a.name, firm: a.firm || "", phone: a.phone || "", email: a.email || "", url: a.url || "", socials: a.socials || "", cities: a.cities || [], specialty: a.specialty || "", notes: a.notes || "" });
    setEditId(a.id);
    setShowForm(true);
  };

  const updateNextTouch = async (id, date) => {
    try {
      const res = await fetch(apiPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setNextTouch", id, nextTouchDate: date }) });
      const data = await res.json();
      if (data.contacts || data.architects) setContacts(data.contacts || data.architects);
    } catch {}
  };

  const doUpdateRelationship = async (id, status) => {
    try {
      const res = await fetch(apiPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setRelationship", id, relationshipStatus: status }) });
      const data = await res.json();
      if (data.contacts || data.architects) setContacts(data.contacts || data.architects);
    } catch {}
  };

  const updateRelationship = (id, status) => {
    if (status === "Inactive") {
      const contact = allContacts.find(a => a.id === id);
      setConfirmDialog({
        message: `Move ${contact?.name || "this contact"} to inactive? They won't appear in the main list.`,
        onConfirm: () => { doUpdateRelationship(id, status); setConfirmDialog(null); },
      });
    } else {
      doUpdateRelationship(id, status);
    }
  };

  const toggleCity = (city) => {
    setForm(f => ({ ...f, cities: f.cities.includes(city) ? f.cities.filter(c => c !== city) : [...f.cities, city] }));
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Loading {config.singular.toLowerCase()}s...</div>;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "14px 20px 40px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, flex: 1 }}>
          {config.title}
          <span style={{ fontSize: 12, color: MUTED, fontWeight: 400, marginLeft: 8 }}>{activeContacts.length} active{inactiveContacts.length > 0 ? ` · ${inactiveContacts.length} inactive` : ""}</span>
        </div>
        <input type="text" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} style={{ ...iS, width: 180, padding: "6px 10px" }} />
        <button onClick={() => { resetForm(); setShowForm(!showForm); }} style={{ padding: "6px 14px", borderRadius: 5, border: "none", background: RED, color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          {showForm ? "Cancel" : "+ Add"}
        </button>
      </div>

      {showForm && (
        <div style={{ background: CARD, borderRadius: 8, border: `1px solid ${BORDER}`, padding: 16, marginBottom: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Name *</div>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Jane Smith" style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>{config.firmLabel}</div>
              <input value={form.firm} onChange={e => setForm(f => ({ ...f, firm: e.target.value }))} placeholder={`${config.firmLabel} name`} style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Phone</div>
              <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="(408) 555-1234" style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Email</div>
              <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="jane@email.com" style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Website</div>
              <input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://..." style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Socials</div>
              <input value={form.socials} onChange={e => setForm(f => ({ ...f, socials: e.target.value }))} placeholder="Instagram, LinkedIn, etc." style={iS} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Specialty</div>
              <input value={form.specialty} onChange={e => setForm(f => ({ ...f, specialty: e.target.value }))} placeholder={config.specialtyPlaceholder} style={iS} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 3, fontWeight: 600 }}>Notes</div>
              <textarea value={form.notes} onChange={e => { setForm(f => ({ ...f, notes: e.target.value })); e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; }} placeholder="Met at..." rows={2} style={{ ...iS, resize: "vertical", fontFamily: "inherit", minHeight: 40, overflow: "hidden" }} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 4, fontWeight: 600 }}>Active Cities</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {CITIES.map(c => (
                  <button key={c} onClick={() => toggleCity(c)} style={{ padding: "3px 8px", borderRadius: 4, border: `1px solid ${form.cities.includes(c) ? RED : BORDER}`, background: form.cities.includes(c) ? RED_DARK : BG, color: form.cities.includes(c) ? RED : DIM, fontSize: 11, cursor: "pointer", fontWeight: 500 }}>{c}</button>
                ))}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
            <button onClick={submit} disabled={!form.name.trim() || saving} style={{ padding: "7px 18px", borderRadius: 5, border: "none", background: form.name.trim() ? RED : "#1c1c1c", color: "#fff", fontSize: 12, fontWeight: 600, cursor: form.name.trim() ? "pointer" : "default", opacity: form.name.trim() ? 1 : 0.4 }}>
              {saving ? "Saving..." : editId ? "Update" : `Add ${config.singular}`}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.7)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "24px 28px", maxWidth: 400, width: "90%", textAlign: "center" }}>
            <div style={{ fontSize: 14, color: TEXT, marginBottom: 16, lineHeight: 1.5 }}>{confirmDialog.message}</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button onClick={confirmDialog.onConfirm} style={{ padding: "8px 20px", borderRadius: 6, border: "none", background: RED, color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                {confirmDialog.confirmLabel || "Confirm"}
              </button>
              {confirmDialog.onDeny ? (
                <button onClick={confirmDialog.onDeny} style={{ padding: "8px 20px", borderRadius: 6, border: `1px solid ${BORDER}`, background: "transparent", color: MUTED, fontSize: 13, cursor: "pointer" }}>
                  {confirmDialog.denyLabel || "No"}
                </button>
              ) : (
                <button onClick={() => setConfirmDialog(null)} style={{ padding: "8px 20px", borderRadius: 6, border: `1px solid ${BORDER}`, background: "transparent", color: MUTED, fontSize: 13, cursor: "pointer" }}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {activeContacts.length === 0 && inactiveContacts.length === 0 && <div style={{ textAlign: "center", padding: 40, color: MUTED }}>No {config.singular.toLowerCase()}s yet. Add one or set contact role to "{role}" on a lead.</div>}
      {activeContacts.map((a, i) => {
        const isOpen = expandedId === (a.id || i);
        return (
        <div key={a.id || i} style={{ background: CARD, borderRadius: 6, border: `1px solid ${BORDER}`, marginBottom: 4, overflow: isOpen ? "visible" : "hidden" }}>
          {/* Collapsed header — name, firm, tags, last contact */}
          <div onClick={() => { if (isMobile && a.id) { setMobileContact(a); } else { setExpandedId(isOpen ? null : (a.id || i)); } }} style={{ padding: "10px 14px", cursor: "pointer", display: "flex", gap: 12, alignItems: "flex-start", transition: "background 0.15s" }} onMouseEnter={e => e.currentTarget.style.background = "#1a1a1a"} onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
            <div style={{ width: 36, height: 36, borderRadius: 6, background: a.projectCount > 0 ? RED_DARK : "#1c1c1c", color: a.projectCount > 0 ? RED : DIM, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, fontFamily: "'JetBrains Mono',monospace", flexShrink: 0 }}>
              {a.projectCount}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>{a.name}</span>
                {a.firm && <span style={{ fontSize: 11, color: MUTED }}>{a.firm}</span>}
                {a.relationshipStatus && a.relationshipStatus !== "New" && <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 3, background: `${REL_COLORS[a.relationshipStatus] || MUTED}22`, color: REL_COLORS[a.relationshipStatus] || MUTED, fontWeight: 600 }}>{a.relationshipStatus.toUpperCase()}</span>}
                {a.source === "crm" && <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 3, background: "#172554", color: "#60a5fa" }}>FROM LEADS</span>}
              </div>
              {a.lastInteraction && <div style={{ fontSize: 10, color: DIM }}>Last contact: {new Date(a.lastInteraction).toLocaleDateString("en-US", { month: "short", day: "numeric" })} by {a.lastInteractionBy || "—"}</div>}
              {a.nextTouchDate && new Date(a.nextTouchDate) < new Date(new Date().toDateString()) && <div className="badge-new" style={{ fontSize: 10, color: "#fb923c", fontWeight: 600 }}>Touch overdue — {a.nextTouchDate}</div>}
            </div>
            <div style={{ fontSize: 14, color: DIM, transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }}>▾</div>
          </div>

          {/* Expanded — all info read-only + relationship controls + interaction log */}
          {isOpen && (
            <div style={{ padding: "0 14px 10px", borderTop: `1px solid ${BORDER}`, paddingTop: 10 }}>
              {/* Contact details — read-only with clickable links */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 24px", fontSize: 11, marginBottom: 8 }}>
                {a.phone && <div><span style={{ color: MUTED }}>Phone: </span><a href={`tel:${a.phone.replace(/[^\d+]/g, "")}`} style={{ color: TEXT, textDecoration: "none" }}>{a.phone}</a></div>}
                {a.email && <div><span style={{ color: MUTED }}>Email: </span><a href={`mailto:${a.email}`} style={{ color: "#60a5fa", textDecoration: "none" }}>{a.email}</a></div>}
                {a.url && <div><span style={{ color: MUTED }}>Website: </span><a href={a.url.startsWith("http") ? a.url : `https://${a.url}`} target="_blank" rel="noopener noreferrer" style={{ color: "#60a5fa", textDecoration: "none" }}>{a.url.replace(/^https?:\/\//, "")}</a></div>}
                {a.socials && <div><span style={{ color: MUTED }}>Socials: </span><a href={a.socials.startsWith("http") ? a.socials : a.socials.startsWith("@") ? `https://instagram.com/${a.socials.replace("@","")}` : `https://${a.socials}`} target="_blank" rel="noopener noreferrer" style={{ color: "#60a5fa", textDecoration: "none" }}>{a.socials}</a></div>}
                {a.specialty && <div><span style={{ color: MUTED }}>Specialty: </span><span style={{ color: TEXT }}>{a.specialty}</span></div>}
                {a.firm && <div><span style={{ color: MUTED }}>{config.firmLabel}: </span><span style={{ color: TEXT }}>{a.firm}</span></div>}
              </div>

              {/* Cities */}
              {(a.cities || []).length > 0 && (
                <div style={{ display: "flex", gap: 3, flexWrap: "wrap", marginBottom: 6 }}>
                  {a.cities.map(c => <span key={c} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 3, background: BG, color: DIM, border: `1px solid ${BORDER}` }}>{c}</span>)}
                </div>
              )}

              {/* Notes */}
              {a.notes && <div style={{ fontSize: 11, color: MUTED, fontStyle: "italic", marginBottom: 6, lineHeight: 1.4 }}>{a.notes}</div>}

              {/* Referrals */}
              {(() => {
                const referrals = (a.interactions || []).filter(n => n.type === "Referral");
                const projectList = a.projects || [];
                const allRefs = [...new Set([...projectList, ...referrals.map(r => r.note)])].filter(Boolean);
                if (allRefs.length === 0) return null;
                return <div style={{ fontSize: 11, color: DIM, marginBottom: 6 }}>
                  <span style={{ color: RED, fontWeight: 600 }}>{allRefs.length} referral{allRefs.length !== 1 ? "s" : ""}</span>: {allRefs.join(" · ")}
                </div>;
              })()}

              {/* Relationship + Next touch + Edit/Delete controls */}
              {a.id && <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 11, color: MUTED }}>Relationship:</span>
                  <select value={a.relationshipStatus || "New"} onChange={e => updateRelationship(a.id, e.target.value)} style={{ ...iS, width: "auto", padding: "3px 8px", fontSize: 11, color: REL_COLORS[a.relationshipStatus || "New"], fontWeight: 600 }}>
                    {RELATIONSHIP_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ fontSize: 11, color: MUTED }}>Next touch:</span>
                  <DatePicker value={a.nextTouchDate || ""} onChange={date => updateNextTouch(a.id, date)} placeholder="Set touch date" />
                </div>
                {a.source !== "crm" && <>
                  <button onClick={() => startEdit(a)} style={{ padding: "4px 10px", borderRadius: 4, border: `1px solid ${BORDER}`, background: BG, color: MUTED, fontSize: 10, cursor: "pointer" }}>Edit</button>
                  <button onClick={() => deleteContact(a.id)} style={{ padding: "4px 10px", borderRadius: 4, border: `1px solid ${BORDER}`, background: BG, color: DIM, fontSize: 10, cursor: "pointer" }}>Del</button>
                </>}
              </div>}

              {/* Interaction log */}
              {a.id && <InteractionLog contact={a} apiPath={apiPath} onUpdate={setContacts} />}
            </div>
          )}
        </div>
      );})}

      {/* Inactive section */}
      {inactiveContacts.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <button onClick={() => setShowInactive(!showInactive)} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", fontSize: 12, color: DIM, padding: "4px 0", marginBottom: 6 }}>
            <span style={{ transform: showInactive ? "rotate(90deg)" : "none", transition: "transform 0.15s", fontSize: 10 }}>▶</span>
            <span style={{ fontWeight: 600 }}>Inactive ({inactiveContacts.length})</span>
          </button>
          {showInactive && inactiveContacts.map((a, i) => {
            const isOpen = expandedId === (a.id || `inactive-${i}`);
            return (
              <div key={a.id || `inactive-${i}`} style={{ background: CARD, borderRadius: 6, border: `1px solid ${BORDER}`, marginBottom: 4, opacity: 0.5, overflow: isOpen ? "visible" : "hidden" }}>
                <div onClick={() => setExpandedId(isOpen ? null : (a.id || `inactive-${i}`))} style={{ padding: "10px 14px", cursor: "pointer", display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <div style={{ width: 36, height: 36, borderRadius: 6, background: "#1c1c1c", color: DIM, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, fontFamily: "'JetBrains Mono',monospace", flexShrink: 0 }}>
                    {a.projectCount || 0}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: MUTED }}>{a.name}</span>
                      {a.firm && <span style={{ fontSize: 11, color: DIM }}>{a.firm}</span>}
                      <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 3, background: "#1c1c1c", color: DIM, fontWeight: 600 }}>INACTIVE</span>
                    </div>
                  </div>
                  <div style={{ fontSize: 14, color: DIM, transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s", flexShrink: 0 }}>▾</div>
                </div>
                {isOpen && (
                  <div style={{ padding: "0 14px 10px", borderTop: `1px solid ${BORDER}`, paddingTop: 8, opacity: 1 }}>
                    {a.id && <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                      <button onClick={() => { doUpdateRelationship(a.id, "New"); }} style={{ padding: "5px 14px", borderRadius: 5, border: "none", background: RED, color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>Reactivate</button>
                      <button onClick={() => deleteContact(a.id)} style={{ padding: "5px 14px", borderRadius: 5, border: `1px solid ${BORDER}`, background: "transparent", color: DIM, fontSize: 11, cursor: "pointer" }}>Delete Permanently</button>
                    </div>}
                    {a.phone && <div style={{ fontSize: 11, color: DIM }}>Phone: {a.phone}</div>}
                    {a.email && <div style={{ fontSize: 11, color: DIM }}>Email: {a.email}</div>}
                    {a.notes && <div style={{ fontSize: 11, color: DIM, fontStyle: "italic", marginTop: 4 }}>{a.notes}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Mobile full-screen view for contacts */}
      {mobileContact && (
        <MobileContactView
          contact={mobileContact}
          apiPath={apiPath}
          currentUser={currentUser}
          onUpdate={(updated) => { setContacts(updated); setMobileContact(null); }}
          onClose={() => setMobileContact(null)}
        />
      )}
    </div>
  );
}
