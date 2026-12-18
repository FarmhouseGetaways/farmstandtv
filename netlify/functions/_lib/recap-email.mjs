/* The Christmas Crawl recap email. The page sends an address and the
   numbers on the card. The letter is built here, the same way the Boulder
   Oak scorecard is built on the server, so a visitor cannot mail their own
   HTML. Nothing in this file talks to a mailing list. */

import CrawlLogic from "../../../js/crawl-logic.js";
import lineup from "../../../data/crawl2026.json" with { type: "json" };

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const PREVIEW = "h4k9mq2x";
const SITE = "https://farmstand.tv/crawl2026";
const QR = "https://farmstand.tv/images/crawl/crawl-2026-qr.png";
const MAX_NAMES = 30;
const MAX_MS = 18 * 60 * 60 * 1000;
const MAX_METERS = 200 * 1609.344;

export const DEFAULT_FROM = "Farmstand.TV <guide@farmhousegetaways.com>";
const REPLY_TO = "farmstandtv@gmail.com";

const INK = "#1A1408";
const CREAM = "#F7F4EA";
const GOLD = "#E4C56A";
const CRANBERRY = "#7E1E2E";
const PINE = "#14281C";
const GREEN = "#1B6B32";

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

function cleanText(s, max) {
  return String(s || "")
    .normalize("NFC")
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N} '&.,-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function numberIn(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) return 0;
  return n;
}

/* The retreat line follows the stand's name. A changed description does
   not drop it, and it stays out of the letter until the list is open or
   the note came from the private preview. */
export function recapPromoName(body, now) {
  const when = now == null ? Date.now() : now;
  const open = lineup.showStands === true ||
    (Number.isFinite(Date.parse(lineup.revealAt || "")) && when >= Date.parse(lineup.revealAt));
  const preview = String(body && body.preview || "") === PREVIEW;
  if (!open && !preview) return "";
  const asked = cleanText(body && body.promo, 40);
  const found = (lineup.participants || []).find((p) => p && p.name === "The Lodge");
  if (!found || asked !== found.name) return "";
  return found.name;
}

export function fromAddress(fromEnv) {
  const raw = String(fromEnv || "").trim();
  const angled = raw.match(/<([^<>\s]+)>/);
  const addr = (angled ? angled[1] : raw).trim();
  if (EMAIL.test(addr)) return `Farmstand.TV <${addr}>`;
  return DEFAULT_FROM;
}

export function prepareRecap(body, now) {
  const source = body && typeof body === "object" ? body : {};
  const email = String(source.email || "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL.test(email)) {
    return { ok: false, status: 400, error: "That isn’t an email address." };
  }
  const names = (Array.isArray(source.names) ? source.names : [])
    .map((n) => cleanText(n, 80))
    .filter(Boolean)
    .slice(0, MAX_NAMES);
  const ms = numberIn(source.ms, MAX_MS);
  const meters = numberIn(source.meters, MAX_METERS);
  const side = source.side === "East" || source.side === "West" ? source.side : "";
  const first = cleanText(source.first, 80);
  const lastRaw = cleanText(source.last, 80);
  const last = lastRaw && lastRaw !== first ? lastRaw : "";
  const finishedAll = source.finishedAll === true && names.length > 0;
  const promo = recapPromoName(source, now);
  const facts = { names, ms, meters, side, first, last, finishedAll, pace: CrawlLogic.crawlPace(names.length, ms) };
  const built = buildRecapEmail(facts, promo);
  return { ok: true, status: 200, to: email, ...built };
}

export function buildRecapEmail(facts, promo) {
  const info = facts || {};
  const names = info.names || [];
  const headline = CrawlLogic.summaryHeadline(names.length, !!info.finishedAll);
  const rank = CrawlLogic.crawlRank(names.length);
  const time = CrawlLogic.formatCrawlDuration(info.ms);
  const miles = CrawlLogic.formatCrawlMiles(info.meters);
  const pace = info.pace || "";
  const text = [
    CrawlLogic.crawlRecap(info),
    "",
    "Come crawl with us",
    "farmstand.tv",
    "Mini Barn Market · Crawl HQ",
    ...(promo ? [promo + " · Mountain retreat pop-up"] : []),
    "Farmhouse Getaways",
  ].join("\n");

  const D = "font-family:Georgia,'Times New Roman',serif;";
  const F = "font-family:Arial,Helvetica,sans-serif;";
  const stat = (label, value) => `<td width="50%" style="padding:6px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CREAM}" style="background:${CREAM};border-radius:14px;">
      <tr><td align="center" style="padding:14px 8px;">
        <div style="${D}font-size:22px;line-height:1.1;color:${CRANBERRY};">${esc(value)}</div>
        <div style="${F}font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#6b6253;font-weight:700;margin-top:6px;">${esc(label)}</div>
      </td></tr>
    </table></td>`;
  const stats = [
    ["Time", time],
    ["Miles", miles],
    ...(info.side ? [["Started", info.side + " side"]] : []),
    ...(names.length ? [["Stamps", String(names.length)]] : []),
  ];
  let statRows = "";
  for (let i = 0; i < stats.length; i += 2) {
    statRows += `<tr>${stat(stats[i][0], stats[i][1])}${stats[i + 1] ? stat(stats[i + 1][0], stats[i + 1][1]) : "<td></td>"}</tr>`;
  }
  const visits = names.length
    ? names.map((name) => `<tr><td style="padding:0 0 8px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="28" height="28" align="center" valign="middle" bgcolor="${GREEN}" style="width:28px;height:28px;border-radius:50%;background:${GREEN};${F}font-size:16px;color:#ffffff;font-weight:700;">&#10003;</td>
          <td style="padding-left:10px;${F}font-size:16px;font-weight:700;color:${INK};">${esc(name)}</td>
        </tr></table></td></tr>`).join("")
    : `<tr><td style="${F}font-size:16px;color:${INK};">You can start again whenever you like.</td></tr>`;
  const extra = [
    info.first ? ["First stop", info.first] : null,
    info.last ? ["Last stop", info.last] : null,
    pace ? ["Pace", pace] : null,
  ].filter(Boolean).map(([label, value]) =>
    `<tr><td style="padding:4px 0;${F}font-size:15px;color:${INK};"><b>${esc(label)}.</b> ${esc(value)}</td></tr>`
  ).join("");
  const lodge = promo
    ? `<div style="${F}font-size:16px;color:${CREAM};margin-top:8px;">${esc(promo)} · Mountain retreat pop-up</div>`
    : "";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(headline)}</title></head>
<body style="margin:0;padding:0;background:${PINE};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(headline)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PINE}" style="background:${PINE};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;">
  <tr><td align="center" bgcolor="${CRANBERRY}" style="background:${CRANBERRY};padding:22px 24px 18px;">
    <div style="${F}font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${GOLD};font-weight:700;">Ramona Farm Stand</div>
    <div style="${D}font-size:32px;line-height:1.05;color:${CREAM};margin-top:6px;">Christmas Crawl</div>
  </td></tr>
  <tr><td style="padding:26px 28px 8px;">
    ${rank ? `<div style="${F}font-size:13px;letter-spacing:1px;text-transform:uppercase;color:${CRANBERRY};font-weight:700;">${esc(rank)}</div>` : ""}
    <div style="${D}font-size:28px;line-height:1.15;color:${INK};margin-top:6px;">${esc(headline)}</div>
  </td></tr>
  <tr><td style="padding:8px 22px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${statRows}</table></td></tr>
  <tr><td style="padding:12px 28px 4px;${D}font-size:22px;color:${INK};">${names.length ? "Stands you visited" : ""}</td></tr>
  <tr><td style="padding:8px 28px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${visits}</table></td></tr>
  ${extra ? `<tr><td style="padding:4px 28px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${extra}</table></td></tr>` : ""}
  <tr><td align="center" style="padding:16px 28px 8px;">
    <a href="${SITE}" style="${F}font-size:16px;font-weight:700;color:${CRANBERRY};">${SITE}</a>
  </td></tr>
  <tr><td style="padding:18px 28px 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${INK}" style="background:${INK};border-radius:16px;">
      <tr><td align="center" style="padding:22px 16px 20px;">
        <img src="${QR}" width="132" height="132" alt="QR code for farmstand.tv/crawl2026" style="display:block;width:132px;height:132px;border:0;border-radius:12px;background:${CREAM};">
        <div style="${F}font-size:13px;letter-spacing:1px;text-transform:uppercase;color:${GOLD};font-weight:700;margin-top:14px;">Come crawl with us</div>
        <div style="${F}font-size:18px;font-weight:700;color:${CREAM};margin-top:8px;">farmstand.tv</div>
        <div style="${F}font-size:16px;color:${CREAM};margin-top:6px;">Mini Barn Market · Crawl HQ</div>
        ${lodge}
        <div style="${F}font-size:16px;color:${CREAM};margin-top:6px;">Farmhouse Getaways</div>
      </td></tr>
    </table>
  </td></tr>
</table>
<div style="${F}font-size:12px;color:#c8b89a;margin-top:14px;">Made in Ramona by Farmhouse Getaways</div>
</td></tr></table>
</body></html>`;

  return {
    subject: "Your Ramona Farm Stand Christmas Crawl recap",
    html,
    text,
  };
}

export async function deliverRecap(body, opts) {
  const options = opts || {};
  const prepared = prepareRecap(body, options.now);
  if (!prepared.ok) return prepared;
  const key = String(options.key || "").trim();
  if (!key) return { ok: false, status: 503, error: "Email isn’t switched on yet." };
  const from = fromAddress(options.fromEnv);
  const message = {
    from,
    to: [prepared.to],
    reply_to: REPLY_TO,
    subject: prepared.subject,
    html: prepared.html,
    text: prepared.text,
  };
  const send = options.fetchImpl || fetch;
  let res;
  try {
    res = await send("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify([message]),
    });
  } catch (e) {
    return { ok: false, status: 502, error: "The recap didn’t send. Try again." };
  }
  if (!res.ok) {
    const detail = typeof res.text === "function" ? await res.text().catch(() => "") : "";
    const domain = prepared.to.split("@")[1] || "unknown";
    console.log(`send-recap: refused ${res.status} for ${domain}: ${String(detail).slice(0, 200)}`);
    return { ok: false, status: 502, error: "The recap didn’t send. Try again." };
  }
  console.log(`send-recap: sent 1 (${prepared.to.split("@")[1] || "unknown"})`);
  return { ok: true, status: 200, sent: true };
}
