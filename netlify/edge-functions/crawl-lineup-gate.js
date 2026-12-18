/* Serves the crawl lineup and the saved driving legs.
   Until revealAt, stands marked hold are left out of the public JSON,
   and driving legs whose slugs are listed under held are left out too.
   The private preview fetches these files with ?preview=<token> taken
   from its own path. The token is the same unlisted path already in
   netlify.toml. This file is not served as a static asset. */

const PREVIEW = "h4k9mq2x";

function revealed(data) {
  if (!data || typeof data !== "object") return false;
  if (data.showStands === true) return true;
  const t = Date.parse(data.revealAt || "");
  return Number.isFinite(t) && Date.now() >= t;
}

function openFor(url, data) {
  if (url.searchParams.get("preview") === PREVIEW) return true;
  return revealed(data);
}

/* The retreat line on the recap is chosen by the stand's name.
   The description can change without dropping the line. The name is
   added to the response only when the lineup is open. */
export function recapPromoName(data) {
  const found = (data && data.participants || []).find((p) => p && p.name === "The Lodge");
  return found ? found.name : "";
}

function publicLineup(data) {
  const held = {};
  const participants = [];
  (data.participants || []).forEach((p) => {
    if (p && p.hold) {
      if (p.name) held[String(p.name)] = 1;
      return;
    }
    participants.push(p);
  });
  const copy = Object.assign({}, data, { participants });
  delete copy.recapPromo;
  if (data.routes && typeof data.routes === "object") {
    const routes = {};
    Object.keys(data.routes).forEach((side) => {
      const spec = data.routes[side];
      if (spec && Array.isArray(spec.order)) {
        routes[side] = Object.assign({}, spec, {
          order: spec.order.filter((n) => !held[String(n)])
        });
      } else {
        routes[side] = spec;
      }
    });
    copy.routes = routes;
  }
  return copy;
}

function publicRoutes(data) {
  const held = new Set((data.held || []).map((s) => String(s)));
  const routes = {};
  const src = data.routes || {};
  Object.keys(src).forEach((key) => {
    const parts = String(key).split("|");
    if (parts.some((p) => held.has(p))) return;
    routes[key] = src[key];
  });
  return {
    note: data.note,
    generated: data.generated,
    revealAt: data.revealAt || "",
    showStands: data.showStands === true,
    routes
  };
}

function publicStands(data) {
  const copy = Object.assign({}, data);
  copy.stands = (data.stands || []).filter((s) => !(s && s.hold));
  return copy;
}

async function lineupOpen(origin) {
  try {
    const res = await fetch(new URL("/data/crawl2026.json", origin), { cache: "no-store" });
    if (!res.ok) return false;
    return revealed(await res.json());
  } catch (e) {
    return false;
  }
}

function json(body) {
  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store"
    }
  });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const upstream = await context.next();
  if (!upstream.ok) return upstream;
  let data;
  try {
    data = await upstream.json();
  } catch (e) {
    return json({});
  }
  const routesFile = url.pathname.endsWith("/crawl-routes.json");
  const standsFile = url.pathname.endsWith("/stands.json");
  const open = standsFile ? (url.searchParams.get("preview") === PREVIEW || await lineupOpen(url.origin)) : openFor(url, data);
  if (open) {
    if (routesFile) {
      const full = Object.assign({}, data);
      delete full.held;
      return json(full);
    }
    if (!standsFile) {
      const full = Object.assign({}, data);
      const promo = recapPromoName(data);
      if (promo) full.recapPromo = promo;
      return json(full);
    }
    return json(data);
  }
  if (standsFile) return json(publicStands(data));
  return json(routesFile ? publicRoutes(data) : publicLineup(data));
};

export const config = {
  path: ["/data/crawl2026.json", "/data/crawl-routes.json", "/data/stands.json"]
};
