/* Writes the directory's exact stand count into the HTML before it is sent.

   The number is every stand in the directory, including Alpine, Poway,
   and Santa Ysabel. Crawlers do not run the map's JavaScript, so the
   number in the page, the meta description, Open Graph, Twitter, and
   JSON-LD has to already be in the response. The source pages keep
   {{STAND_COUNT}} and this function fills it from the same live directory
   the map uses, falling back to /data/stands.json when that directory
   cannot be read.

   A stand approved in farmhouse-admin shows up here on the same cycle as
   the map: the directory caches for about a minute, and so does this.
   Nothing here is a hardcoded count, and nothing here counts the
   Christmas Crawl.
*/

import {
  applyStandCount,
  countStands,
  STAND_COUNT_TOKEN,
} from "../lib/stand-count.mjs";

const LIVE = "https://farmhousegetawaysapp.netlify.app/.netlify/functions/stands";
const TTL_MS = 60 * 1000;

let cache = { count: 0, at: 0 };

async function readJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) return 0;
  const n = countStands(await res.json());
  return n > 0 ? n : 0;
}

async function directoryCount(request) {
  const now = Date.now();
  if (cache.count > 0 && now - cache.at < TTL_MS) return cache.count;

  let count = 0;
  try {
    count = await readJson(LIVE);
  } catch (e) { /* the committed file is the same fallback the map uses */ }

  if (!count) {
    try {
      count = await readJson(new URL("/data/stands.json", request.url));
    } catch (e) { /* leave the tokens alone rather than invent a number */ }
  }

  if (count > 0) cache = { count, at: now };
  return count || cache.count;
}

function page(response, body) {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default async (request, context) => {
  const response = await context.next();
  if (response.status !== 200) return response;

  let html;
  try {
    html = await response.text();
  } catch (e) {
    return response;
  }
  if (!html.includes(STAND_COUNT_TOKEN)) return page(response, html);

  try {
    const count = await directoryCount(request);
    if (!count) return page(response, html);
    return page(response, applyStandCount(html, count));
  } catch (e) {
    return page(response, html);
  }
};

export const config = {
  path: ["/", "/index.html", "/maps", "/maps/", "/maps.html"],
  onError: "bypass",
};
