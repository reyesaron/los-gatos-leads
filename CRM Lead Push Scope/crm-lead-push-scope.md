# Scope: receive website leads from apexdesign.build as ADF/XML

## Summary

The Apex Design Build website (apexdesign.build) collects project enquiries through its contact form.
Each enquiry that passes spam screening is turned into one **ADF 1.0 XML document** (Auto-lead Data Format,
the format CRM lead-intake systems already parse). Today those documents are emailed to a CRM intake
address. We want to **push them to an HTTPS endpoint that you build**, so your system can ingest the leads
and the team can work them.

Your job: build an endpoint that accepts these documents, parses them, stores the lead, and answers with a
success code. Everything you need to know about the data is below.

**What we need back from you:**

1. **The endpoint URL** (HTTPS) that we will POST each lead to.
2. **A shared secret** that we will send with every request, so your endpoint can reject anything that does not
   come from us (see "Authentication").
3. Answers to the questions at the end, if any of our assumptions do not fit your side.

---

## How we will send each lead

| | |
|---|---|
| Method | `POST` |
| URL | the one you give us |
| Body | one complete ADF XML document, exactly as in the examples below. One lead per request. |
| `Content-Type` | `application/xml; charset=utf-8` |
| `Authorization` | `Bearer <shared secret>` |
| Timeout | we wait up to 15 seconds for your answer |

**Your response:**

- Any `2xx` status means "received". We mark the lead as sent and do not send it again. The response body is
  ignored, so an empty `200` or `204` is fine.
- Anything else (`4xx`, `5xx`, a timeout, a connection error) means "not received". We mark the lead as failed,
  log it, and it is sent again later, either automatically or when a staff member presses "Send to CRM" in our
  control panel.
- Please return `401` for a missing or wrong secret, and `400` for a body you cannot parse, so we can tell those
  cases apart in our logs.

### Authentication

Every request carries `Authorization: Bearer <secret>`. Generate a long random secret (32 or more characters) and
send it to us privately, not in a shared document or a group email. Reject requests without it. Only HTTPS
is acceptable, because the leads contain personal details.

### Duplicates

**The same lead can arrive more than once.** For example, your endpoint stored a lead but our request timed out
before your answer arrived, so we mark it failed and send it again. Use the lead id (`<id>`, see below) as the
unique key: if you already have that id, update or ignore, but do not create a second lead.

### Timing

- Most leads are pushed within seconds of the form being sent.
- Some leads are held by our spam check for staff review. If a staff member decides a held lead is genuine,
  it is pushed then, which can be hours or days later. Use `<requestdate>` (when the customer sent the form)
  as the lead's date, not the time the request arrived.
- If our database could not save a lead (rare), we still push it so it is not lost. In that case `<id>` is the
  text `unsaved` instead of a number, and it has no unique key. Store it as a new lead.

### What you will not receive

- Submissions our spam check marked as bots (hidden-field hits, forms sent in under 3 seconds, link spam).
- Held leads that staff decide are spam.
- Edits. If staff later mark a lead that was already pushed as spam, nothing is sent to you. Staff are told to
  remove it on your side by hand.

---

## The XML document

ADF 1.0. UTF-8. One `<prospect>` per document. The structure is always the same. The only optional element
is `<phone>`, which is left out when the customer gave no phone number.

```
<?xml version="1.0" encoding="UTF-8"?>
<?adf version="1.0"?>
<adf>
  <prospect status="new">
    <id sequence="1" source="Apex Design Build website">{lead id}</id>
    <requestdate>{UTC time the form was sent}</requestdate>
    <customer>
      <contact primarycontact="1">
        <name part="full">{full name}</name>
        <email>{email}</email>
        <phone type="voice">{phone}</phone>          <!-- only when given -->
      </contact>
      <comments>{project details and message, see below}</comments>
    </customer>
    <vendor>
      <vendorname>Apex Design Build</vendorname>
    </vendor>
    <provider>
      <name part="full">Apex Design Build website</name>
      <service>Website contact form</service>
      <url>https://apexdesign.build/contact</url>
    </provider>
  </prospect>
</adf>
```

The `<?adf version="1.0"?>` line is a processing instruction, as the ADF standard requires. Most XML parsers
skip it. Do not treat it as an error.

All text is XML-escaped (`&` arrives as `&amp;`, `<` as `&lt;`, and so on). Any standard XML parser
unescapes it for you. The text never contains CDATA sections.

### Field reference

| Element | Always present | What it holds |
|---|---|---|
| `prospect/@status` | yes | Always `new`. |
| `id` | yes | Our lead number: a positive integer, unique and never reused. Use it as the unique key (see "Duplicates"). The text `unsaved` in the rare case described above. Attributes are always `sequence="1"` and `source="Apex Design Build website"`. |
| `requestdate` | yes | When the customer sent the form, in UTC, formatted `YYYY-MM-DDTHH:MM:SSZ`. Example: `2026-12-04T18:25:07Z`. The business is in California, so convert to `America/Los_Angeles` for display. |
| `contact/name` (`part="full"`) | yes | The customer's name as typed, in one field. Not split into first and last, and not changed. Up to 190 characters. |
| `contact/email` | yes | Email address. Checked as a valid address format, stored in the case the customer typed it. Up to 190 characters. |
| `contact/phone` (`type="voice"`) | no | Phone number exactly as typed, with no formatting applied. It may include spaces, brackets, dashes, a `+1` prefix or an extension. Up to 190 characters. Left out when not given. |
| `customer/comments` | yes | Structured project details and the customer's message. See the next section. |
| `vendor/vendorname` | yes | Always `Apex Design Build`. |
| `provider/name` | yes | Always `Apex Design Build website` (`part="full"`). |
| `provider/service` | yes | Always `Website contact form`. |
| `provider/url` | yes | The contact page address, `https://apexdesign.build/contact`. During testing it may be `https://staging.apexdesign.build/contact`. |

### The `<comments>` field

ADF has no elements for project details, so they are written as labelled lines at the top of `<comments>`,
followed by one blank line and then the customer's own message. The lines are separated by `\n` (LF), and the
order is always the same:

```
NOT A FIT: repair or small job.          <- only when the project type is "Repair or small job"
Project: {project type}
Stage: {project stage, or "not given"}
Budget: {budget range, or "not given"}
City of the property: {city as typed, or "not given"}
OK to call or text: {"yes" or "no, email only"}

{customer's message}
```

To parse it, split on the first blank line. Above it, read each line as `Label: value`, splitting on the first
`: `. Everything after the blank line is the message.

| Line | Values |
|---|---|
| `NOT A FIT: repair or small job.` | Present only for repair or small-job enquiries, which the company does not take on. These are still sent so the team can reply, but they should not be worked as sales leads. Flag or filter them. |
| `Project:` | Always present. One of the fixed project types below. |
| `Stage:` | One of the fixed stages below, or `not given`. |
| `Budget:` | One of the fixed budget ranges below, or `not given`. |
| `City of the property:` | Free text as typed, up to 190 characters (for example `Los Gatos`, `san jose`, `Saratoga 95070`), or `not given`. Not validated against a list. |
| `OK to call or text:` | `yes` means the customer ticked the box agreeing to be called or texted. In that case a phone number is always present. `no, email only` means they did not tick it: **contact this person by email only.** |
| message | Free text, 10 to 4,000 characters. It can contain line breaks and any characters. Web links are refused by the form, so it contains no URLs. |

**Project types** (the exact text after `Project:`):

- Whole-home remodel
- Addition or second story
- Accessory dwelling unit (ADU)
- Custom home
- Complete kitchen remodel
- Complete bathroom remodel
- Repair or small job (always comes with the `NOT A FIT` line)
- Something else

**Stages** (the exact text after `Stage:`):

- Initial Planning
- Design Phase
- Permitting
- Ready to Build
- Under Construction
- Other
- not given

**Budget ranges** (the exact text after `Budget:`):

- Under $100k
- $100k to $250k
- $250k to $500k
- $500k to $1M
- Over $1M
- Not sure yet
- not given

These lists only change when the website's contact form changes. Treat an unknown value as plain text rather
than rejecting the lead.

---

## Examples

Both documents below were produced by the website's own code, with made-up people.

### 1. A typical lead, with a phone number

```xml
<?xml version="1.0" encoding="UTF-8"?>
<?adf version="1.0"?>
<adf>
  <prospect status="new">
    <id sequence="1" source="Apex Design Build website">1042</id>
    <requestdate>2026-12-04T18:25:07Z</requestdate>
    <customer>
      <contact primarycontact="1">
        <name part="full">Jordan Sample</name>
        <email>jordan.sample@example.com</email>
        <phone type="voice">(408) 555-0100</phone>
      </contact>
      <comments>Project: Addition or second story
Stage: Design Phase
Budget: $250k to $500k
City of the property: Los Gatos
OK to call or text: yes

We would like to add a second story with two bedrooms and a bathroom.
We have early drawings from a designer and want to talk about cost and timing.</comments>
    </customer>
    <vendor>
      <vendorname>Apex Design Build</vendorname>
    </vendor>
    <provider>
      <name part="full">Apex Design Build website</name>
      <service>Website contact form</service>
      <url>https://apexdesign.build/contact</url>
    </provider>
  </prospect>
</adf>
```

### 2. A "not a fit" lead: no phone, optional fields left blank, escaped characters

```xml
<?xml version="1.0" encoding="UTF-8"?>
<?adf version="1.0"?>
<adf>
  <prospect status="new">
    <id sequence="1" source="Apex Design Build website">1043</id>
    <requestdate>2026-12-04T19:02:44Z</requestdate>
    <customer>
      <contact primarycontact="1">
        <name part="full">Sam Example</name>
        <email>sam@example.net</email>
      </contact>
      <comments>NOT A FIT: repair or small job.
Project: Repair or small job
Stage: not given
Budget: not given
City of the property: not given
OK to call or text: no, email only

Two cabinet doors in our kitchen need new hinges &amp; one drawer sticks. &lt;Is this something you do?&gt;</comments>
    </customer>
    <vendor>
      <vendorname>Apex Design Build</vendorname>
    </vendor>
    <provider>
      <name part="full">Apex Design Build website</name>
      <service>Website contact form</service>
      <url>https://apexdesign.build/contact</url>
    </provider>
  </prospect>
</adf>
```

What your parser should produce for example 2:

| Field | Value |
|---|---|
| lead id | `1043` |
| received (UTC) | 2026-12-04 19:02:44 |
| name | Sam Example |
| email | sam@example.net |
| phone | (none) |
| not a fit | yes |
| project | Repair or small job |
| stage | (not given) |
| budget | (not given) |
| city | (not given) |
| may call or text | no: email only |
| message | `Two cabinet doors in our kitchen need new hinges & one drawer sticks. <Is this something you do?>` |

---

## Personal data

Each lead holds a person's name, email, usually a phone number, and a free-text message about their home. The
customer agreed to be contacted about their enquiry. The call-or-text choice is in the `OK to call or text` line,
and must be respected. Please:

- accept requests over HTTPS only
- keep raw request bodies out of general application logs
- limit access to the people who work the leads

---

## Testing

When your endpoint is ready, we will point our staging site (staging.apexdesign.build) at it first and send
test leads with made-up details. Our control panel shows the exact XML sent for every lead, so both sides can
compare what was sent with what was stored. Please give us a test URL (and secret) separate from the live one,
if your system has a separate test environment.

---

## Questions for you

Answer only where our assumptions above do not suit your system.

1. **URL and secret:** what are they (test and live)?
2. **Authentication:** is a bearer token in the `Authorization` header fine, or do you need something else
   (a custom header, HMAC signature, IP allowlist)? Our server's outgoing address can be provided for an
   allowlist.
3. **Response:** is "any 2xx means received" right for you? Do you want to return your own record id in the
   response for us to store?
4. **Duplicates:** confirm you will treat a repeated `<id>` as the same lead.
5. **Not-a-fit leads:** do you want them at all, or should we stop sending repair and small-job enquiries?
6. **Volume:** expect a handful of leads a day at most, one request each. No batching is needed. Tell us if you
   have rate limits.
