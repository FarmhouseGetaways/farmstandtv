/**
 * GET /.netlify/functions/crawl-lineup
 *
 * The full Christmas Crawl lineup, including stands that are not named in
 * the public repo. CRAWL2026_LINEUP is a JSON array of participant objects,
 * or {"participants":[...]}. Same shape as data/crawl2026.json participants.
 *
 * While showStands is false this answers only the private preview (the
 * path token already in netlify.toml, or a Referer from that path). Once
 * showStands is true it answers everyone, which is launch morning.
 * Anyone else gets {"participants": null}. No stand names in that body.
 */
import config from "../../data/crawl2026.json" with { type: "json" };

const PREVIEW_KEY = "h4k9mq2x";

function envLineup() {
  let raw = "";
  try {
    if (typeof Netlify !== "undefined" && Netlify.env && typeof Netlify.env.get === "function") {
      raw = Netlify.env.get("CRAWL2026_LINEUP") || "";
    }
  } catch (e) { /* node tests have no Netlify global */ }
  if (!raw) raw = process.env.CRAWL2026_LINEUP || "";
  raw = String(raw).trim();
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    const list = Array.isArray(data) ? data : (data && data.participants);
    if (!Array.isArray(list) || !list.length) return null;
    return list;
  } catch (e) {
    return null;
  }
}

function allowed(req) {
  if (config && config.showStands === true) return true;
  const url = new URL(req.url);
  if ((url.searchParams.get("k") || "") === PREVIEW_KEY) return true;
  const referer = req.headers.get("referer") || "";
  return referer.indexOf("/crawl2026-preview-" + PREVIEW_KEY) !== -1;
}

export default async (req) => {
  const headers = { "Cache-Control": "private, no-store" };
  const participants = allowed(req) ? envLineup() : null;
  return Response.json({ participants }, { headers });
};
