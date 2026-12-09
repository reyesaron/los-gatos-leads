import nodemailer from "nodemailer";
import { getSetting, setSetting } from "./settings.js";
import { loadUsers } from "./auth.js";

// Email alerts for website leads: an immediate "new lead" email, and a digest
// of leads still untouched (status 'new', unassigned) after N hours.
//
// Sender: if ALERT_SMTP_USER is set, alerts go out through that account
// (Google Workspace for leads@apexdesign.build — smtp.gmail.com by default);
// otherwise they fall back to the main SMTP transport (Zoho, admin@bidnexus.us).
// ALERT_FROM overrides the visible From address when the account has it as a
// verified "send mail as" alias.

const SETTINGS_KEY = "lead_alerts";
// leads@apexdesign.build is a Google Group (both partners, external posting on),
// so the default recipient is the group; empty list = every approved CRM user.
const DEFAULTS = { enabled: false, reminderEnabled: true, reminderHours: 24, recipients: ["leads@apexdesign.build"] };
const APP_URL = process.env.APP_URL || "https://los-gatos-leads.vercel.app";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function getAlertSettings() {
  const stored = await getSetting(SETTINGS_KEY, null);
  return { ...DEFAULTS, ...(stored || {}) };
}

export async function saveAlertSettings(partial, updatedBy) {
  const current = await getAlertSettings();
  const next = { ...current, ...partial };
  next.enabled = !!next.enabled;
  next.reminderEnabled = !!next.reminderEnabled;
  next.reminderHours = Math.max(1, Number(next.reminderHours) || 24);
  next.recipients = [...new Set((next.recipients || []).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))];
  await setSetting(SETTINGS_KEY, next, updatedBy);
  return next;
}

// Explicit list if set; otherwise every approved CRM user.
export async function resolveRecipients(settings) {
  if (settings.recipients?.length) return settings.recipients;
  const users = await loadUsers();
  return users.filter((u) => u.status === "approved" && EMAIL_RE.test(u.email || "")).map((u) => u.email.toLowerCase());
}

function smtpConfig() {
  if (process.env.ALERT_SMTP_USER) {
    return {
      host: process.env.ALERT_SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.ALERT_SMTP_PORT || 465),
      secure: (process.env.ALERT_SMTP_SECURE || "true") !== "false",
      user: process.env.ALERT_SMTP_USER,
      pass: process.env.ALERT_SMTP_PASS,
      from: process.env.ALERT_FROM || process.env.ALERT_SMTP_USER,
      via: "dedicated alert account",
    };
  }
  return {
    host: process.env.SMTP_HOST || "smtp.zoho.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_SECURE || "true") !== "false",
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.ALERT_FROM || process.env.SMTP_USER,
    via: "main SMTP (fallback)",
  };
}

// Non-secret description for the admin panel.
export function alertSenderInfo() {
  const c = smtpConfig();
  return { configured: !!(c.user && c.pass), from: c.from || null, host: c.host, via: c.via };
}

async function send(to, subject, text, html) {
  const c = smtpConfig();
  if (!c.user || !c.pass) throw new Error("alert SMTP is not configured");
  const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: { user: c.user, pass: c.pass } });
  await t.sendMail({ from: `"Apex Leads" <${c.from}>`, to: to.join(", "), subject, text, html });
}

const fmtLA = (iso) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const link = `${APP_URL}/?view=website`;

function leadSummaryLines(l) {
  const details = [l.projectType, l.stage, l.budget, l.city].filter(Boolean).join(" · ") || "no project details given";
  const consent = l.consent ? `OK to call/text — ${l.phone || "no phone"}` : "EMAIL ONLY — do not call or text";
  return { details, consent };
}

function newLeadEmail(l) {
  const { details, consent } = leadSummaryLines(l);
  const subject = `New website lead: ${l.name || "(no name)"} — ${l.projectType || "project"}${l.city ? ` (${l.city})` : ""}`;
  const notFit = l.notAFit ? "\n⚠ NOT A FIT (repair / small job) — reply, but don't work as a sales lead.\n" : "";
  const text = `${l.name || "(no name)"}\n${details}\nReceived: ${fmtLA(l.requestDate)}\nSource: Website contact form${l.sourceUrl ? ` (${l.sourceUrl})` : ""}\n${notFit}\nEmail: ${l.email || "—"}\n${consent}\n\nMessage:\n${l.message || "(none)"}\n\nOpen in CRM: ${link}\n`;
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#777">New website lead</div>
      <h2 style="margin:4px 0 2px;font-size:20px">${esc(l.name || "(no name)")}</h2>
      <div style="color:#555;font-size:14px">${esc(details)}</div>
      <div style="color:#999;font-size:12px;margin-top:2px">Received ${esc(fmtLA(l.requestDate))}</div>
      ${l.notAFit ? `<div style="margin:12px 0;padding:8px 12px;background:#fff7e6;border:1px solid #f0c36d;border-radius:6px;font-size:13px">⚠ <b>Not a fit</b> (repair / small job) — reply, but don't work it as a sales lead.</div>` : ""}
      <table style="margin:14px 0;font-size:14px;border-collapse:collapse">
        <tr><td style="padding:3px 12px 3px 0;color:#777">Source</td><td>Website contact form${l.sourceUrl ? ` <span style="color:#999">(${esc(l.sourceUrl)})</span>` : ""}</td></tr>
        <tr><td style="padding:3px 12px 3px 0;color:#777">Email</td><td><a href="mailto:${esc(l.email)}">${esc(l.email || "—")}</a></td></tr>
        <tr><td style="padding:3px 12px 3px 0;color:#777">Contact</td><td style="${l.consent ? "color:#15803d" : "color:#b91c1c;font-weight:600"}">${esc(consent)}</td></tr>
      </table>
      <div style="font-size:12px;color:#777;margin-bottom:4px">Message</div>
      <div style="white-space:pre-wrap;background:#f6f6f7;border:1px solid #e4e4e7;border-radius:6px;padding:10px 12px;font-size:14px;line-height:1.45">${esc(l.message || "(none)")}</div>
      <p style="margin-top:18px"><a href="${link}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;padding:9px 16px;border-radius:6px;font-weight:600;font-size:14px">Open in CRM</a></p>
    </div>`;
  return { subject, text, html };
}

function reminderEmail(leads, hours) {
  const n = leads.length;
  const subject = `${n} untouched website lead${n === 1 ? "" : "s"} — no response after ${hours}h`;
  const rows = leads.map((l) => {
    const { details, consent } = leadSummaryLines(l);
    return { l, details, consent };
  });
  const text = `These website leads are still marked "new" and unassigned after ${hours}+ hours:\n\n` +
    rows.map(({ l, details, consent }) => `• ${l.name || "(no name)"} — ${details}\n  received ${fmtLA(l.requestDate)} · ${l.email || "—"} · ${consent}`).join("\n\n") +
    `\n\nOpen in CRM: ${link}\n`;
  const html = `
    <div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#b91c1c">Untouched leads · ${hours}h+</div>
      <h2 style="margin:4px 0 12px;font-size:18px">${n} website lead${n === 1 ? "" : "s"} still waiting for a first touch</h2>
      ${rows.map(({ l, details, consent }) => `
        <div style="border:1px solid #e4e4e7;border-radius:6px;padding:10px 12px;margin-bottom:8px">
          <div style="font-weight:700;font-size:15px">${esc(l.name || "(no name)")}</div>
          <div style="color:#555;font-size:13px">${esc(details)}</div>
          <div style="color:#999;font-size:12px">received ${esc(fmtLA(l.requestDate))} · <a href="mailto:${esc(l.email)}">${esc(l.email || "—")}</a></div>
          <div style="font-size:12px;margin-top:3px;${l.consent ? "color:#15803d" : "color:#b91c1c;font-weight:600"}">${esc(consent)}</div>
        </div>`).join("")}
      <p style="margin-top:16px"><a href="${link}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;padding:9px 16px;border-radius:6px;font-weight:600;font-size:14px">Open in CRM</a></p>
    </div>`;
  return { subject, text, html };
}

// Called by the ingest endpoint for each genuinely new lead. Never throws past
// the caller's choice — returns { sent } or { skipped: reason }.
export async function maybeSendNewLeadAlert(lead) {
  const settings = await getAlertSettings();
  if (!settings.enabled) return { skipped: "disabled" };
  const to = await resolveRecipients(settings);
  if (!to.length) return { skipped: "no recipients" };
  const m = newLeadEmail(lead);
  await send(to, m.subject, m.text, m.html);
  return { sent: true, to };
}

export async function sendUntouchedReminder(leads, hours) {
  const settings = await getAlertSettings();
  if (!settings.enabled || !settings.reminderEnabled) return { skipped: "disabled" };
  const to = await resolveRecipients(settings);
  if (!to.length) return { skipped: "no recipients" };
  const m = reminderEmail(leads, hours);
  await send(to, m.subject, m.text, m.html);
  return { sent: true, to };
}

export async function sendTestAlert() {
  const settings = await getAlertSettings();
  const to = await resolveRecipients(settings);
  if (!to.length) throw new Error("no recipients configured and no approved users found");
  const sample = {
    name: "TEST — not a real lead", projectType: "Addition or second story", stage: "Design Phase", budget: "$250k to $500k",
    city: "Los Gatos", requestDate: new Date().toISOString(), email: "sample@example.com", phone: "(408) 555-0100",
    consent: true, notAFit: false,
    message:
      "THIS IS A TEST — there is no customer and no action is needed.\n\n" +
      "We're setting up automatic alerts so the team is notified the moment a lead " +
      "comes in through the website contact form, with a follow-up if a lead goes " +
      "untouched for 24 hours. This message confirms delivery is working.\n\n" +
      "Questions: contact Aron.",
  };
  const m = newLeadEmail(sample);
  await send(to, "[TEST — no action needed] CRM lead alerts are being set up", m.text, m.html);
  return { to };
}
