/* Builds data/crawl-routes.json from the public OSRM demo.
   One driving leg for each consecutive pair in the west order, each
   consecutive pair in the east order, and from Mini Barn Market to
   every other stand. Re-run this when the crawl lineup changes:

     node tools/cache-crawl-routes.mjs
*/
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const L = require("../js/crawl-logic.js");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEMO = "https://router.project-osrm.org/route/v1/driving/";
const FOSSGIS = "https://routing.openstreetmap.de/routed-car/route/v1/driving/";

function round(n) {
  return Math.round(n * 1e5) / 1e5;
}

function slug(stand) {
  return L.slugify(stand.crawlName || stand.name || "");
}

function pairKey(a, b) {
  return slug(a) + "|" + slug(b);
}

async function loadStands() {
  try {
    const res = await fetch("https://farmhousegetawaysapp.netlify.app/.netlify/functions/stands");
    if (res.ok) {
      const data = await res.json();
      if (data && data.stands && data.stands.length) return data.stands;
    }
  } catch (e) { /* local file is the fallback */ }
  const local = JSON.parse(readFileSync(join(root, "data/stands.json"), "utf8"));
  return local.stands || [];
}

function dropViaArrivals(parsed) {
  const steps = (parsed && parsed.steps) || [];
  parsed.steps = steps.filter(function (step, i) {
    if (step && step.type === "arrive" && i < steps.length - 1) return false;
    if (step && step.type === "depart" && i > 0) return false;
    return true;
  });
  return parsed;
}

async function fetchLeg(from, to) {
  const lodge = L.isLodgeStop && L.isLodgeStop(to);
  const via = lodge && L.lodgeApproach ? L.lodgeApproach() : null;
  const points = via ? [from, via, to] : [from, to];
  const path = points.map(function (p) {
    return p.lng.toFixed(5) + "," + p.lat.toFixed(5);
  }).join(";");
  const q = "?overview=full&geometries=geojson&steps=true";
  let last = "no route";
  for (const base of [DEMO, FOSSGIS]) {
    try {
      const res = await fetch(base + path + q);
      if (!res.ok) { last = String(res.status); continue; }
      const data = await res.json();
      if (!data.routes || !data.routes[0]) { last = "empty"; continue; }
      const parsed = dropViaArrivals(L.parseOsrmRoute(data.routes[0], to.crawlName || to.name));
      if (lodge && L.turnsAtRanger && L.turnsAtRanger(parsed)) {
        last = "ranger turn";
        continue;
      }
      return parsed;
    } catch (e) { last = e.message || "fail"; }
  }
  throw new Error(pairKey(from, to) + " " + last);
}

function compact(parsed) {
  return {
    meters: Math.round(parsed.meters),
    seconds: Math.round(parsed.seconds),
    coords: parsed.coords.map(function (c) { return [round(c[0]), round(c[1])]; }),
    steps: parsed.steps.map(function (s) {
      return {
        type: s.type,
        modifier: s.modifier,
        name: L.roadName(s.name),
        bearing: s.bearing,
        lat: s.lat == null ? null : round(s.lat),
        lng: s.lng == null ? null : round(s.lng),
        distance: Math.round(s.distance),
        startM: Math.round(s.startM),
        endM: Math.round(s.endM)
      };
    })
  };
}

function sleep(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

const config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
const feed = await loadStands();
const matched = L.matchParticipants(feed, config.participants).matched.filter(L.located);
const west = L.routeForStart(matched, config, "west");
const east = L.routeForStart(matched, config, "east");
const barn = west.filter(function (s) { return L.isFirstStop(s, config.firstStop); })[0] || west[0];

const pairs = [];
const seen = {};
function add(a, b) {
  if (!a || !b || a === b) return;
  const key = pairKey(a, b);
  if (seen[key]) return;
  seen[key] = 1;
  pairs.push([a, b, key]);
}
function consecutive(list) {
  for (let i = 0; i < list.length - 1; i++) add(list[i], list[i + 1]);
}
consecutive(west);
consecutive(east);
west.forEach(function (s) { if (s !== barn) add(barn, s); });
/* The west end of the road beside the market, so a saved line can
   cover that road when the live routers are down. The street name is
   blanked by compact(), the same way every other saved step is. */
add({ lat: 33.018, lng: -116.9302, name: "road-whirlwind" }, barn);
add({ lat: 33.0247, lng: -116.9165, name: "road-vorhees" }, barn);

const routes = {};
for (let i = 0; i < pairs.length; i++) {
  const pair = pairs[i];
  process.stdout.write((i + 1) + "/" + pairs.length + " " + pair[2] + "\n");
  routes[pair[2]] = compact(await fetchLeg(pair[0], pair[1]));
  await sleep(250);
}

const held = (config.participants || []).filter(function (p) { return p && p.hold && p.name; }).map(function (p) {
  return L.slugify(p.name);
});
const out = {
  note: "Precomputed driving legs for the Christmas Crawl. West pairs, east pairs, and Mini Barn Market to every other stand. Built by tools/cache-crawl-routes.mjs from the public driving server. Regenerate when the lineup changes. The page uses this file first and only calls a live router for a reroute or a leg that is not here. held lists route slugs that stay off the public response until revealAt.",
  generated: new Date().toISOString().slice(0, 10),
  revealAt: config.revealAt || "",
  showStands: config.showStands === true,
  held: held,
  routes: routes
};
writeFileSync(join(root, "data/crawl-routes.json"), JSON.stringify(out));
process.stdout.write("wrote " + Object.keys(routes).length + " legs\n");
