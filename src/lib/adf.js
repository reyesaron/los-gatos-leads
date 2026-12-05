import * as cheerio from "cheerio";

// Parse one ADF 1.0 XML document (the Apex website lead format) into a flat
// lead object. The structure is fixed; see "CRM Lead Push Scope". Throws on a
// document with no <prospect> so the caller can answer 400.

export function parseAdf(xml) {
  const $ = cheerio.load(xml, { xml: true });
  const prospect = $("adf prospect").first();
  if (!prospect.length) throw new Error("no <prospect> element");

  const adfId = $("prospect > id").first().text().trim();
  const requestDate = $("prospect > requestdate").first().text().trim() || null;

  const contact = $("prospect customer contact").first();
  const name =
    contact.find('name[part="full"]').first().text().trim() ||
    contact.find("name").first().text().trim() ||
    null;
  const email = contact.find("email").first().text().trim() || null;
  const phone = contact.find("phone").first().text().trim() || null;

  const commentsRaw = $("prospect customer comments").first().text();
  const sourceUrl = $("prospect provider url").first().text().trim() || null;

  return {
    adfId: adfId || null,
    requestDate,
    name,
    email,
    phone,
    sourceUrl,
    ...parseComments(commentsRaw),
  };
}

// The <comments> field packs the structured project details as labelled lines,
// then one blank line, then the customer's free-text message. Split on the
// FIRST blank line (the message itself may contain blank lines).
function parseComments(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const idx = text.indexOf("\n\n");
  const header = idx === -1 ? text : text.slice(0, idx);
  const message = idx === -1 ? "" : text.slice(idx + 2).trim();

  const out = {
    notAFit: false,
    projectType: null,
    stage: null,
    budget: null,
    city: null,
    consent: false,
    message: message || null,
  };

  const normalize = (v) => (v && v.toLowerCase() !== "not given" ? v : null);

  for (const line of header.split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (/^NOT A FIT:/i.test(line)) { out.notAFit = true; continue; }
    const ci = line.indexOf(": ");
    if (ci === -1) continue;
    const label = line.slice(0, ci).trim().toLowerCase();
    const value = line.slice(ci + 2).trim();
    if (label === "project") out.projectType = normalize(value);
    else if (label === "stage") out.stage = normalize(value);
    else if (label === "budget") out.budget = normalize(value);
    else if (label === "city of the property") out.city = normalize(value);
    else if (label === "ok to call or text") out.consent = /^yes/i.test(value);
  }

  return out;
}
