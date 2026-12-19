/* Pure helpers for the Christmas Crawl. No DOM, no network.
 *
 * The lineup lives in data/crawl2026.json. This file only decides how a
 * name, id, or slug in that list is matched to a stand, how West start
 * and East start order that lineup, and when a stop counts as reached.
 *
 * Loaded as a plain script in the browser (window.CrawlLogic) and as a
 * CommonJS module by js/crawl-logic.test.mjs.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrawlLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  /* About a hundred yards. Inside the 75–100 m window the crawl asked for. */
  var ARRIVE_METERS = 90;
  /* A fix worse than this could be a house away from the pin. Don't auto-stamp it. */
  var ACCURACY_CUTOFF = 100;

  function norm(s) {
    return String(s == null ? "" : s)
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function slugify(s) {
    return norm(s)
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  /* Prefer a real id when the feed has one, so a renamed stand still resumes.
     The live feed today has no ids; names are the key until it does. */
  function standKey(s) {
    if (!s) return "";
    if (s.id != null && String(s.id).trim() !== "") return "id:" + String(s.id).trim();
    return "name:" + norm(s.name);
  }

  /* Same longitude guard as js/map.js. A missing minus sign would plot the
     pin in China. Out-of-range stands stay on the list and off the map. */
  function saneStand(s) {
    var o = {};
    var k;
    for (k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k];
    if (o.lat == null || o.lng == null || o.lat === "" || o.lng === "") {
      o.lat = null;
      o.lng = null;
      return o;
    }
    o.lat = Number(o.lat);
    o.lng = Number(o.lng);
    if (!isFinite(o.lat) || !isFinite(o.lng)) {
      o.lat = null;
      o.lng = null;
      return o;
    }
    if (o.lng > 0 && o.lat > 20 && o.lat < 50) o.lng = -o.lng;
    if (o.lat < 32 || o.lat > 34.5 || o.lng < -118.5 || o.lng > -115.5) o.outOfRange = true;
    return o;
  }

  function located(s) {
    return !!(s && s.lat != null && s.lng != null && !s.outOfRange && isFinite(s.lat) && isFinite(s.lng));
  }

  function entryBits(entry) {
    if (entry && typeof entry === "object") {
      return {
        name: String(entry.name || "").trim(),
        match: String(entry.match || "").trim(),
        instagram: String(entry.instagram || "").replace(/^@/, "").trim()
      };
    }
    var raw = entry == null ? "" : String(entry).trim();
    return { name: raw, match: "", instagram: "" };
  }

  function igHandle(value) {
    var s = String(value || "");
    var m = s.match(/instagram\.com\/([^/?#]+)/i);
    s = m ? m[1] : s;
    return norm(s).replace(/^@/, "").replace(/_+$/g, "");
  }

  function sameHandle(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    var short = a.length < b.length ? a : b;
    var long = a.length < b.length ? b : a;
    return short.length >= 8 && long.indexOf(short) !== -1;
  }

  function standHandles(s) {
    return [s.instagram, s.url, s.facebook].map(igHandle).filter(Boolean);
  }

  function textHit(wantRaw, s) {
    var want = norm(wantRaw);
    var wantSlug = slugify(wantRaw);
    if (!want) return false;
    var id = s.id == null ? "" : String(s.id).trim();
    var slug = s.slug == null ? "" : String(s.slug).trim();
    if (id && (id === wantRaw || norm(id) === want)) return true;
    if (slug && (norm(slug) === want || slugify(slug) === wantSlug)) return true;
    return norm(s.name) === want || slugify(s.name) === wantSlug;
  }

  /* Fields written on the crawl lineup replace the feed for this page.
     Coordinates on the entry are the pin we mean, even when the feed
     has a nearby stand at a different point. */
  function tidyCrawlText(value) {
    return String(value == null ? "" : value)
      .replace(/Jerkey/g, "Jerky")
      .replace(/\bcarmel\b/g, "caramel")
      .replace(/5Pm/g, "5PM")
      .replace(/highland Valley/g, "Highland Valley");
  }

  function tidyStandCopy(stand) {
    if (!stand) return;
    ["hours", "sells", "address"].forEach(function (key) {
      if (stand[key]) stand[key] = tidyCrawlText(stand[key]);
    });
  }

  function applyCrawlFields(found, entry) {
    if (!found || !entry || typeof entry !== "object") return;
    var hours = entry.hours != null ? String(entry.hours).trim() : "";
    var sells = entry.sells != null ? String(entry.sells).trim() : "";
    var address = entry.address != null ? String(entry.address).trim() : "";
    if (hours) found.hours = hours;
    if (sells) found.sells = sells;
    if (address) found.address = address;
    if (entry.lat != null && entry.lng != null && entry.lat !== "" && entry.lng !== "") {
      var pin = saneStand({ name: found.name, lat: entry.lat, lng: entry.lng });
      if (located(pin)) {
        found.lat = pin.lat;
        found.lng = pin.lng;
        delete found.outOfRange;
      }
    }
    if (Object.prototype.hasOwnProperty.call(entry, "url")) {
      var nextUrl = String(entry.url == null ? "" : entry.url).trim();
      if (nextUrl) found.url = nextUrl;
      else delete found.url;
    }
    if (Object.prototype.hasOwnProperty.call(entry, "facebook")) {
      var nextFb = String(entry.facebook == null ? "" : entry.facebook).trim();
      if (nextFb) found.facebook = nextFb;
      else delete found.facebook;
    }
    if (entry.phone != null && String(entry.phone).trim()) {
      found.phone = String(entry.phone).trim();
    }
  }

  /* A stand that is not in the directory can carry its own pin.
     Coordinates on the entry are used only when the feed has no stand
     by that name. A shared Instagram handle is not a match in that case,
     so the pin cannot land on a different stand. */
  function placedStand(entry, bits) {
    if (!entry || typeof entry !== "object") return null;
    if (entry.lat == null || entry.lng == null || entry.lat === "" || entry.lng === "") return null;
    var stand = saneStand({
      name: bits.name,
      address: String(entry.address || "").trim(),
      lat: entry.lat,
      lng: entry.lng,
      hours: String(entry.hours || "").trim(),
      sells: String(entry.sells || "").trim(),
      phone: String(entry.phone || "").trim()
    });
    return located(stand) ? stand : null;
  }

  function matchParticipants(stands, entries) {
    var pool = (stands || []).map(saneStand).filter(function (s) { return s && s.name; });
    var used = {};
    var matched = [];
    var missing = [];
    (entries || []).forEach(function (entry) {
      var bits = entryBits(entry);
      if (!bits.name && !bits.match && !bits.instagram) return;
      var labels = [bits.match, bits.name].filter(Boolean);
      var placed = placedStand(entry, bits);
      var found = null;
      var i, j;
      for (i = 0; i < pool.length && !found; i++) {
        var s = pool[i];
        var key = standKey(s);
        if (used[key]) continue;
        for (j = 0; j < labels.length; j++) {
          if (textHit(labels[j], s)) { found = s; break; }
        }
        if (!found && bits.instagram && !placed) {
          var wantHandle = igHandle(bits.instagram);
          var handles = standHandles(s);
          for (j = 0; j < handles.length; j++) {
            if (sameHandle(wantHandle, handles[j])) { found = s; break; }
          }
        }
      }
      if (!found && placed) found = placed;
      if (!found) {
        missing.push(bits.instagram ? { name: bits.name, instagram: bits.instagram } : bits.name);
      } else {
        used[standKey(found)] = 1;
        if (bits.name) found.crawlName = bits.name;
        if (bits.instagram) found.crawlInstagram = bits.instagram;
        /* The crawl entry wins for the pin, the card, and a corrected
           link. The live feed keeps its own copy. An empty url or
           facebook on the entry removes that link. */
        applyCrawlFields(found, entry);
        tidyStandCopy(found);
        /* stampName is only the ink inside the stamp. The list keeps crawlName. */
        var stampName = (entry && typeof entry === "object") ? String(entry.stampName || "").trim() : "";
        if (stampName && stampName.length <= 80) found.stampName = stampName;
        /* The live directory does not carry logos. A logo on the crawl
           entry fills that in, and never replaces one the directory already has. */
        var fromEntry = (entry && typeof entry === "object") ? logoUrl(entry.logo) : "";
        if (fromEntry && !standLogo(found)) found.logo = fromEntry;
        matched.push(found);
      }
    });
    return { matched: matched, missing: missing };
  }

  function haversine(a, b) {
    var R = 6371000;
    var p1 = a.lat * Math.PI / 180;
    var p2 = b.lat * Math.PI / 180;
    var dp = (b.lat - a.lat) * Math.PI / 180;
    var dl = (b.lng - a.lng) * Math.PI / 180;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) +
            Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* Degrees clockwise from north. */
  function bearing(a, b) {
    var p1 = a.lat * Math.PI / 180;
    var p2 = b.lat * Math.PI / 180;
    var dl = (b.lng - a.lng) * Math.PI / 180;
    var y = Math.sin(dl) * Math.cos(p2);
    var x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function pathLength(origin, route) {
    if (!route.length) return 0;
    var n = haversine(origin, route[0]);
    var i;
    for (i = 0; i < route.length - 1; i++) n += haversine(route[i], route[i + 1]);
    return n;
  }

  function nearestNeighbor(origin, stands) {
    var left = stands.slice();
    var route = [];
    var cursor = origin;
    while (left.length) {
      var best = 0;
      var bestD = Infinity;
      var i;
      for (i = 0; i < left.length; i++) {
        var d = haversine(cursor, left[i]);
        if (d < bestD) { bestD = d; best = i; }
      }
      var pick = left.splice(best, 1)[0];
      route.push(pick);
      cursor = pick;
    }
    return route;
  }

  /* Open-path 2-opt. The crawl does not return to the start. n is tiny
     (a handful of stands), so restarting the scan after each improvement
     is plenty. */
  function twoOpt(origin, route) {
    var improved = true;
    var guard = 0;
    while (improved && guard++ < 40) {
      improved = false;
      var i, k;
      for (i = 0; i < route.length - 1 && !improved; i++) {
        for (k = i + 1; k < route.length; k++) {
          var next = route.slice(0, i).concat(route.slice(i, k + 1).reverse(), route.slice(k + 1));
          if (pathLength(origin, next) + 0.5 < pathLength(origin, route)) {
            route = next;
            improved = true;
            break;
          }
        }
      }
    }
    return route;
  }

  /* origin is {lat, lng} or null. Without a location, the config order stands.
     The anchor stop is not in this list — routeFromFirst holds it out. */
  function optimizeOrder(origin, stands) {
    var list = (stands || []).slice();
    if (!origin || !isFinite(origin.lat) || !isFinite(origin.lng)) return list;
    var pins = [];
    var rest = [];
    list.forEach(function (s) { (located(s) ? pins : rest).push(s); });
    if (pins.length < 2) return pins.concat(rest);
    return twoOpt(origin, nearestNeighbor(origin, pins)).concat(rest);
  }

  /* firstStop is a name, slug, id, or Instagram handle from the crawl file.
     "mini-barn-market" matches Mini Barn Market. */
  function isFirstStop(s, token) {
    var raw = String(token || "").trim();
    if (!raw || !s) return false;
    var want = norm(raw);
    var slug = slugify(raw);
    var fields = [s.name, s.crawlName, s.slug, s.id, s.crawlInstagram];
    var i;
    for (i = 0; i < fields.length; i++) {
      if (fields[i] == null || String(fields[i]).trim() === "") continue;
      var n = String(fields[i]);
      if (norm(n) === want || slugify(n) === slug) return true;
    }
    return false;
  }

  /* hideHours in the crawl file is the same kind of token as firstStop.
     Hours are cleared on the crawl copies only. The farmstand map is untouched. */
  function applyHideHours(stands, tokens) {
    var list = tokens || [];
    if (!list.length) return stands;
    (stands || []).forEach(function (s) {
      var i;
      for (i = 0; i < list.length; i++) {
        if (isFirstStop(s, list[i])) { s.hours = ""; break; }
      }
    });
    return stands;
  }

  function pinFirst(stands, token) {
    var list = (stands || []).slice();
    var anchor = null;
    var i;
    for (i = 0; i < list.length; i++) {
      if (isFirstStop(list[i], token)) { anchor = list[i]; break; }
    }
    if (!anchor) return list;
    return [anchor].concat(list.filter(function (s) { return s !== anchor; }));
  }

  /* Short drive from one stand: that stop stays first, then the nearest
     pins. The crawl page does not use this for the list people see.
     routeForStart does, and it keeps the published order until an
     order is set under routes. */
  function routeFromFirst(stands, token) {
    var pinned = pinFirst(stands, token);
    if (!pinned.length || !isFirstStop(pinned[0], token) || !located(pinned[0])) return pinned;
    var anchor = pinned[0];
    return [anchor].concat(optimizeOrder(anchor, pinned.slice(1)));
  }

  function lookupTable(stands) {
    var by = {};
    (stands || []).forEach(function (s) {
      by[standKey(s)] = s;
      by["name:" + norm(s.name)] = s;
      if (s.id != null && String(s.id).trim() !== "") by["id:" + String(s.id).trim()] = s;
      if (s.slug) by["slug:" + norm(s.slug)] = s;
    });
    return by;
  }

  /* saved: { order: [keys], visited: [keys], started: bool } or null.
     Unknown keys are dropped. Stands that weren't in the save are appended
     so a newly added participant shows up on a phone that already started. */
  function reconcile(saved, stands) {
    var by = lookupTable(stands);
    var order = [];
    var seen = {};
    var keys = (saved && saved.order) || [];
    keys.forEach(function (k) {
      var s = by[String(k)];
      if (!s) return;
      var id = standKey(s);
      if (seen[id]) return;
      seen[id] = 1;
      order.push(s);
    });
    (stands || []).forEach(function (s) {
      var id = standKey(s);
      if (seen[id]) return;
      seen[id] = 1;
      order.push(s);
    });
    var visited = {};
    ((saved && saved.visited) || []).forEach(function (k) {
      var s = by[String(k)];
      if (s) visited[standKey(s)] = true;
    });
    return { order: order, visited: visited, started: !!(saved && saved.started) };
  }

  function formatMiles(meters) {
    if (meters == null || !isFinite(meters)) return "";
    var miles = meters / 1609.344;
    if (miles < 0.1) {
      var feet = Math.round(meters * 3.28084 / 10) * 10;
      if (feet < 50) feet = 50;
      return feet + " ft";
    }
    if (miles < 10) return (Math.round(miles * 10) / 10).toFixed(1) + " mi";
    return Math.round(miles) + " mi";
  }

  function formatEta(seconds) {
    if (seconds == null || !isFinite(seconds) || seconds < 0) return "";
    var min = Math.round(seconds / 60);
    if (min < 1) return "under a minute";
    if (min < 60) return "about " + min + " min";
    var h = Math.floor(min / 60);
    var m = min % 60;
    if (!m) return "about " + h + " hr";
    return "about " + h + " hr " + m + " min";
  }

  /* Straight-line fallback: stretch the distance a bit for curves, then
     assume a slow Ramona pace (about 22 mph) so the guess isn't a freeway. */
  function estimateSeconds(meters) {
    if (meters == null || !isFinite(meters)) return null;
    return (meters * 1.35) / 10;
  }

  function isLittleFarmPets(stand) {
    if (!stand) return false;
    var slug = slugify(stand.crawlName || stand.stampName || stand.name || "");
    return slug === "little-farm-pets";
  }

  /* This west-side stop sits on a 2-acre lot, and a second geocode of
     the same address is already 84 m from the house pin. 90 m is tight
     once a driver parks inside the gate, so this stop uses 150 m. */
  var LITTLE_FARM_PETS_ARRIVE_METERS = 150;

  function arriveMeters(stand) {
    return isLittleFarmPets(stand) ? LITTLE_FARM_PETS_ARRIVE_METERS : ARRIVE_METERS;
  }

  function shouldArrive(distanceMeters, accuracyMeters, limitMeters) {
    if (distanceMeters == null || !isFinite(distanceMeters)) return false;
    var limit = limitMeters == null || !isFinite(limitMeters) ? ARRIVE_METERS : limitMeters;
    if (distanceMeters > limit) return false;
    if (accuracyMeters != null && isFinite(accuracyMeters) && accuracyMeters >= ACCURACY_CUTOFF) return false;
    return true;
  }

  /* Toggle one stand on the saved passport. Checking a skipped stop
     also clears the skip so the stamp is what the recap counts. */
  function toggleSavedVisit(saved, key, on) {
    var id = String(key == null ? "" : key);
    var visited = ((saved && saved.visited) || []).slice();
    var visitOrder = ((saved && saved.visitOrder) || []).slice();
    var skipped = ((saved && saved.skipped) || []).slice();
    var i = visited.indexOf(id);
    if (!id) return { visited: visited, visitOrder: visitOrder, skipped: skipped };
    if (on) {
      if (i < 0) visited.push(id);
      if (visitOrder.indexOf(id) < 0) visitOrder.push(id);
      skipped = skipped.filter(function (k) { return k !== id; });
    } else {
      if (i >= 0) visited.splice(i, 1);
      visitOrder = visitOrder.filter(function (k) { return k !== id; });
    }
    return { visited: visited, visitOrder: visitOrder, skipped: skipped };
  }

  function safeUrl(v) {
    var u = String(v == null ? "" : v).trim();
    if (!u) return "";
    if (u.indexOf("http://") !== 0 && u.indexOf("https://") !== 0) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return "";
      u = "https://" + u;
    }
    return u;
  }

  /* The private test page is an unguessable path that rewrites to these
     same files. The token lives in netlify.toml, not in the public JSON. */
  function previewBase() {
    try {
      var path = (typeof location !== "undefined" && location && location.pathname) || "";
      var m = String(path).match(/\/crawl2026-preview-[a-z0-9]{8}/);
      return m ? m[0] : "";
    } catch (e) { return ""; }
  }

  function previewToken() {
    var m = String(previewBase() || "").match(/preview-([a-z0-9]{8})/);
    return m ? m[1] : "";
  }

  /* Added to the lineup and route requests from the private preview only.
     The public pages fetch those files with no query. */
  function lineupQuery() {
    var token = previewToken();
    return token ? "?preview=" + token : "";
  }

  /* Drops stands marked hold, and drops them from a written route order.
     The public page and the public JSON use this until revealAt. */
  function publicLineup(config) {
    var src = config && typeof config === "object" ? config : {};
    var copy = {};
    var k;
    for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) copy[k] = src[k];
    var held = {};
    var parts = [];
    (src.participants || []).forEach(function (p) {
      if (p && p.hold) {
        if (p.name) held[String(p.name)] = 1;
        return;
      }
      parts.push(p);
    });
    copy.participants = parts;
    delete copy.recapPromo;
    if (src.routes && typeof src.routes === "object") {
      var routes = {};
      var side;
      for (side in src.routes) if (Object.prototype.hasOwnProperty.call(src.routes, side)) {
        var spec = src.routes[side];
        if (spec && typeof spec === "object" && Array.isArray(spec.order)) {
          var next = {};
          for (k in spec) if (Object.prototype.hasOwnProperty.call(spec, k)) next[k] = spec[k];
          next.order = spec.order.filter(function (n) { return !held[String(n)]; });
          routes[side] = next;
        } else {
          routes[side] = spec;
        }
      }
      copy.routes = routes;
    }
    return copy;
  }

  /* Public coming-soon line. No stand count while the list is still shut. */
  function standCountLine() {
    return "The full list of stands will be revealed Friday, December 18.";
  }

  /* revealAt and tourOpensAt are ISO times with the Pacific offset.
     December is standard time, so the offset is -08:00. The tour opens
     at midnight PT on Saturday. Comparing instants is the clock check.
     A missing or unreadable time stays shut. Public copy names the
     Friday list by the day only. */
  function gateOpen(iso, now) {
    var t = Date.parse(String(iso == null ? "" : iso));
    if (!isFinite(t)) return false;
    var n = now == null ? Date.now() : now;
    return n >= t;
  }

  function standsRevealed(config, now) {
    if (!config) return false;
    if (config.showStands === true) return true;
    return gateOpen(config.revealAt, now);
  }

  function tourUnlocked(config, now) {
    if (!config) return false;
    return gateOpen(config.tourOpensAt, now);
  }

  function telHref(phone) {
    var d = String(phone == null ? "" : phone).replace(/[^0-9+]/g, "");
    return d ? "tel:" + d : "";
  }

  /* West start is the published lineup, with firstStop kept first.
     East start is that lineup flipped, so a drive from the other end
     works before anyone writes a final order.
     data/crawl2026.json may set routes.west and routes.east:
       label   — the button. Defaults to "West start" or "East start".
       startId — name, slug, id, or Instagram handle. With no order, the
                 list rotates so this stand is stop 1.
       order   — names, slugs, ids, or Instagram handles. This sequence
                 replaces the flip and the rotation. Stands left out are
                 added at the end, still in the fallback order (published
                 for west, flipped for east).
     The first stand in the resolved list is the start. */
  var TOUR_KEY = "fstv-crawl-2026-v2";

  function normalizeStart(which) {
    return which === "east" ? "east" : "west";
  }

  function routeBag(config) {
    var routes = config && config.routes;
    if (!routes || typeof routes !== "object" || Array.isArray(routes)) return {};
    return routes;
  }

  function routeSpec(config, which) {
    var id = normalizeStart(which);
    var raw = routeBag(config)[id];
    var spec = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    var fallback = id === "east" ? "East start" : "West start";
    var label = String(spec.label == null ? "" : spec.label).trim() || fallback;
    var start = String(spec.startId == null ? "" : spec.startId).trim();
    var order = Array.isArray(spec.order) ? spec.order.filter(function (token) {
      return String(token == null ? "" : token).trim() !== "";
    }) : null;
    return {
      id: id,
      label: label,
      startId: start,
      order: order && order.length ? order : null
    };
  }

  function rotateToStart(stands, token) {
    var list = (stands || []).slice();
    var raw = String(token || "").trim();
    if (!raw) return list;
    var i;
    for (i = 0; i < list.length; i++) {
      if (isFirstStop(list[i], raw)) {
        if (i === 0) return list;
        return list.slice(i).concat(list.slice(0, i));
      }
    }
    return list;
  }

  function orderByTokens(stands, tokens) {
    var list = (stands || []).slice();
    var used = {};
    var out = [];
    (tokens || []).forEach(function (token) {
      var i;
      for (i = 0; i < list.length; i++) {
        var id = standKey(list[i]);
        if (used[id]) continue;
        if (isFirstStop(list[i], token)) {
          used[id] = 1;
          out.push(list[i]);
          break;
        }
      }
    });
    list.forEach(function (s) {
      var id = standKey(s);
      if (used[id]) return;
      used[id] = 1;
      out.push(s);
    });
    return out;
  }

  function routeForStart(stands, config, which) {
    var spec = routeSpec(config, which);
    var base = pinFirst(stands, config && config.firstStop);
    var fallback = spec.id === "east" ? base.slice().reverse() : base.slice();
    if (spec.order) return orderByTokens(fallback, spec.order);
    if (spec.startId) return rotateToStart(fallback, spec.startId);
    return fallback;
  }

  /* A dragged order is kept. Tapping West or East saves custom: false and
     the next load uses that start's route. An older save has an order and
     no custom flag — keep it until a start is tapped. No save means west. */
  function orderForVisit(saved, west, east) {
    var start = saved && saved.start === "east" ? "east" : "west";
    var canonical = (start === "east" ? east : west) || [];
    var hasOrder = !!(saved && saved.order && saved.order.length);
    var keep = !!(saved && (saved.custom === true || (saved.custom == null && hasOrder)));
    if (keep) {
      return { start: start, custom: true, order: reconcile(saved, canonical).order };
    }
    return { start: start, custom: false, order: canonical.slice() };
  }

  function mergeTourSave(prev, patch) {
    var base = prev && typeof prev === "object" ? prev : {};
    var change = patch && typeof patch === "object" ? patch : {};
    var start = change.start != null ? change.start : base.start;
    var custom = change.custom != null ? !!change.custom : !!base.custom;
    return {
      v: 2,
      order: change.order != null ? change.order : (base.order || []),
      visited: change.visited != null ? change.visited : (base.visited || []),
      skipped: change.skipped != null ? change.skipped : (base.skipped || []),
      started: change.started != null ? !!change.started : !!base.started,
      start: start === "east" ? "east" : "west",
      custom: custom,
      nav: change.nav != null ? !!change.nav : !!base.nav,
      voice: change.voice != null ? change.voice !== false : base.voice !== false,
      day: change.day != null ? change.day : (base.day || ""),
      welcomed: change.welcomed != null ? !!change.welcomed : !!base.welcomed,
      startedAt: change.startedAt != null ? change.startedAt : (base.startedAt || 0),
      endedAt: change.endedAt != null ? change.endedAt : (base.endedAt || 0),
      milesM: change.milesM != null ? change.milesM : (base.milesM || 0),
      visitOrder: change.visitOrder != null ? change.visitOrder : (base.visitOrder || []),
      ended: change.ended != null ? !!change.ended : !!base.ended
    };
  }

  function startCaption(custom, startName) {
    if (custom) return "Your order";
    var name = String(startName || "").trim();
    return name ? "Starting at " + name : "";
  }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* A logo lives on the stand record from the directory (logo, image,
     photo, and the same names with Url). A website address is not a logo.
     Root-relative paths stay on this site. Anything else has to be http(s). */
  var LOGO_KEYS = ["logo", "logoUrl", "image", "imageUrl", "photo", "photoUrl", "picture", "icon"];

  function logoUrl(v) {
    var u = String(v == null ? "" : v).trim();
    if (!u || u.length > 500) return "";
    if (u.charAt(0) === "/") {
      if (u.indexOf("//") === 0 || u.indexOf("..") !== -1) return "";
      if (/[\s<>"']/.test(u)) return "";
      return u;
    }
    return safeUrl(u);
  }

  function standLogo(stand) {
    if (!stand || typeof stand !== "object") return "";
    var i;
    for (i = 0; i < LOGO_KEYS.length; i++) {
      var raw = stand[LOGO_KEYS[i]];
      if (raw && typeof raw === "object") raw = raw.url || raw.src || raw.href || "";
      var url = logoUrl(raw);
      if (url) return url;
    }
    return "";
  }

  function stampInitials(name) {
    var skip = { the: 1, and: 1, a: 1, of: 1, at: 1 };
    var words = String(name || "").replace(/&/g, " and ").split(/[^A-Za-z0-9']+/).filter(function (w) {
      return w && !skip[w.toLowerCase()];
    });
    if (!words.length) return "\u2605";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }

  function breakPenalty(a, b) {
    var p = Math.abs(a.length - b.length);
    if (/[&]$/.test(a) || /^&/.test(b)) p += 12;
    if (a.length > 16 || b.length > 16) p += 24;
    return p;
  }

  function scoreLines(lines) {
    var longest = 0;
    var shortest = Infinity;
    var p = 0;
    lines.forEach(function (line) {
      if (line.length > longest) longest = line.length;
      if (line.length < shortest) shortest = line.length;
      if (/^&/.test(line) || /&$/.test(line)) p += 40;
      if (line.length > 18) p += 60;
      else if (line.length >= 15) p += 28;
    });
    p += longest * 3;
    p += longest - shortest;
    p += (lines.length - 1) * 18;
    return p;
  }

  function lineChoices(words) {
    var out = [];
    var n = words.length;
    var i, j;
    for (i = 1; i < n; i++) {
      out.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    }
    if (n >= 3) {
      for (i = 1; i < n - 1; i++) {
        for (j = i + 1; j < n; j++) {
          out.push([
            words.slice(0, i).join(" "),
            words.slice(i, j).join(" "),
            words.slice(j).join(" ")
          ]);
        }
      }
    }
    return out;
  }

  function nameLines(name) {
    var words = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return ["Stamped"];
    var full = words.join(" ");
    if (full.length <= 16 || words.length === 1) return [full];
    if (full.length <= 24) {
      var best = 1;
      var bestP = Infinity;
      var i;
      for (i = 1; i < words.length; i++) {
        var p = breakPenalty(words.slice(0, i).join(" "), words.slice(i).join(" "));
        if (p < bestP) { bestP = p; best = i; }
      }
      if (bestP < 20) return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
    }
    var choices = lineChoices(words);
    var pick = choices[0];
    var pickScore = Infinity;
    choices.forEach(function (lines) {
      var s = scoreLines(lines);
      if (s < pickScore) { pickScore = s; pick = lines; }
    });
    return pick || [full];
  }

  function nameSize(lines) {
    var longest = 0;
    lines.forEach(function (line) { if (line.length > longest) longest = line.length; });
    var size = lines.length > 2 ? 15 : (lines.length > 1 ? 18 : 22);
    if (longest > 14) size = Math.min(size, 16);
    if (longest >= 16) size = Math.min(size, 14);
    return size;
  }

  function rimSize(text) {
    var n = String(text || "").length;
    if (n > 28) return 7.2;
    if (n > 22) return 8.2;
    if (n > 18) return 10;
    return 12.5;
  }

  function inkSeed(name) {
    var s = String(name || "");
    var n = 2;
    var i;
    for (i = 0; i < s.length; i++) n = (n + s.charCodeAt(i) * (i + 3)) % 40;
    return n + 1;
  }

  /* Passport ink for one stop. The big arrival uses the stand name in
     the middle when there is no logo. The stamp card uses mini: true,
     initials in that same middle, so the slot still reads as a stamp. */
  function stampMarkup(stand, opts) {
    opts = opts || {};
    var id = String(opts.id || "s").replace(/[^a-z0-9]/gi, "") || "s";
    var name = String((stand && (stand.stampName || stand.crawlName || stand.name)) || "").trim() || "This stop";
    var logo = opts.forceName ? "" : standLogo(stand);
    var mini = !!opts.mini;
    var seed = inkSeed(name);
    var top = logo ? name.toUpperCase() : "STAMPED";
    var bottom = "CHRISTMAS CRAWL 2026";
    var topPath = "arcT" + id;
    var botPath = "arcB" + id;
    var clip = "clip" + id;
    var filter = "ink" + id;
    var rings = mini
      ? ""
      : '<g filter="url(#' + filter + ')">';
    rings +=
      '<circle cx="100" cy="100" r="91" fill="none" stroke="#8E2432" stroke-width="3.4"/>' +
      '<circle cx="100" cy="100" r="84.5" fill="none" stroke="#C6A15A" stroke-width="1.35"/>' +
      '<circle cx="100" cy="100" r="80.5" fill="none" stroke="#8E2432" stroke-width="1.45" stroke-dasharray="1.2 2.4" opacity=".8"/>';
    if (!mini) rings += "</g>";
    var specks = "";
    var i;
    for (i = 0; i < 4; i++) {
      var ang = ((seed * 17 + i * 83) % 360) * Math.PI / 180;
      var rad = 93;
      specks += '<circle cx="' + (100 + Math.cos(ang) * rad).toFixed(1) +
        '" cy="' + (100 + Math.sin(ang) * rad).toFixed(1) +
        '" r="' + (0.7 + (seed + i) % 3 * 0.3).toFixed(1) +
        '" fill="#8E2432" opacity=".4"/>';
    }
    var rim = "";
    if (!mini) {
      rim =
        '<path id="' + topPath + '" d="M 36,70 A 70,70 0 0 1 164,70" fill="none"/>' +
        '<path id="' + botPath + '" d="M 32,132 A 78,78 0 0 0 168,132" fill="none"/>' +
        '<text font-family="Karla, sans-serif" font-size="' + rimSize(top) +
          '" font-weight="700" fill="#8E2432" letter-spacing="' + (top === "STAMPED" ? "3.2" : "1.1") + '">' +
          '<textPath href="#' + topPath + '" startOffset="50%" text-anchor="middle"' +
          (top.length > 16 ? ' textLength="148" lengthAdjust="spacing"' : "") + '>' +
          escHtml(top) + "</textPath></text>" +
        '<text font-family="Karla, sans-serif" font-size="9.25" font-weight="700" fill="#8E2432" letter-spacing=".4">' +
          '<textPath href="#' + botPath + '" startOffset="50%" text-anchor="middle" textLength="168" lengthAdjust="spacing">' +
          escHtml(bottom) + "</textPath></text>" +
        '<text x="24" y="104" font-size="8" fill="#C6A15A" text-anchor="middle">\u2605</text>' +
        '<text x="176" y="104" font-size="8" fill="#C6A15A" text-anchor="middle">\u2605</text>';
    }
    var core = "";
    var logoBox = 0;
    var logoCy = 100;
    if (logo) {
      logoBox = mini ? 86 : 72;
      var yShift = mini ? 0 : -16;
      logoCy = 100 + yShift;
      var xy = 100 - logoBox / 2;
      /* Cream plate under the mark. A transparent logo needs it. One that
         already has its own background covers the plate. */
      core =
        '<circle cx="100" cy="' + logoCy + '" r="' + (logoBox / 2) + '" fill="#F7F4EA"/>' +
        '<image href="' + escHtml(logo) + '" x="' + xy + '" y="' + (logoCy - logoBox / 2) +
        '" width="' + logoBox + '" height="' + logoBox + '" clip-path="url(#' + clip +
        ')" preserveAspectRatio="xMidYMid slice"/>' +
        '<circle cx="100" cy="' + logoCy + '" r="' + (logoBox / 2) +
        '" fill="none" stroke="#8E2432" stroke-width="1.15" opacity=".7"/>';
      if (!mini) {
        core += '<text x="100" y="' + (logoCy + logoBox / 2 + 14) + '" text-anchor="middle" font-family="Karla, sans-serif" font-size="11" font-weight="700" letter-spacing="1.4" fill="#8E2432">STAMPED</text>';
      }
    } else if (mini) {
      var miniLines = nameLines(name);
      var miniLong = 1;
      miniLines.forEach(function (line) { if (line.length > miniLong) miniLong = line.length; });
      var miniSize = Math.round(128 / (miniLong * 0.52));
      if (miniLines.length > 2) miniSize = Math.min(miniSize, 26);
      else if (miniLines.length > 1) miniSize = Math.min(miniSize, 30);
      if (miniSize > 36) miniSize = 36;
      if (miniSize < 22) miniSize = 22;
      var miniGap = miniSize + 2;
      var miniY = 108 - ((miniLines.length - 1) * miniGap) / 2;
      core = miniLines.map(function (line, n) {
        var wide = line.length * miniSize * 0.55 > 124;
        return '<text x="100" y="' + (miniY + n * miniGap).toFixed(1) +
          '" text-anchor="middle" font-family="Karla, sans-serif" font-size="' + miniSize +
          '" font-weight="700" fill="#1A1408"' +
          (wide ? ' textLength="124" lengthAdjust="spacingAndGlyphs"' : "") +
          ">" + escHtml(line) + "</text>";
      }).join("");
    } else {
      var lines = nameLines(name);
      var size = nameSize(lines);
      var gap = size + 3;
      var startY = 104 - ((lines.length - 1) * gap) / 2;
      core = lines.map(function (line, n) {
        return '<text x="100" y="' + (startY + n * gap).toFixed(1) +
          '" text-anchor="middle" font-family="Instrument Serif, Georgia, serif" font-size="' + size +
          '" fill="#8E2432">' + escHtml(line) + "</text>";
      }).join("");
    }
    var clipY = logo ? logoCy : 100;
    var clipR = logo ? logoBox / 2 : 1;
    return '<svg class="ink-svg" viewBox="0 0 200 200" aria-hidden="true">' +
      "<defs>" +
      (mini ? "" :
        '<filter id="' + filter + '" x="-8%" y="-8%" width="116%" height="116%">' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="' + seed + '" result="n"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G"/>' +
        "</filter>") +
      '<clipPath id="' + clip + '"><circle cx="100" cy="' + clipY + '" r="' + clipR + '"/></clipPath>' +
      "</defs>" +
      rings + specks + rim + core +
      "</svg>";
  }

  function startToggleHtml(choices, activeId, caption) {
    var active = normalizeStart(activeId);
    var list = choices && choices.length ? choices : [
      { id: "west", label: "West start" },
      { id: "east", label: "East start" }
    ];
    var buttons = list.map(function (c) {
      var id = normalizeStart(c && c.id);
      var on = id === active;
      var label = c && String(c.label || "").trim();
      if (!label) label = id === "east" ? "East start" : "West start";
      return '<button type="button" class="start-opt' + (on ? " is-on" : "") +
        '" data-start="' + id + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        escHtml(label) + "</button>";
    }).join("");
    var cap = String(caption || "").trim();
    return '<div class="start-pill" role="group" aria-label="Where to start">' + buttons + "</div>" +
      (cap ? '<p class="start-from">' + escHtml(cap) + "</p>" : "");
  }

  /* Before the tour starts, the line names where that route begins.
     Once it is underway, name the next stop instead. "Starting at" is
     the route, not a sign that tracking is still waiting to begin. */
  function tourProgressLine(info) {
    info = info || {};
    if (info.done) return finishLine(info.stamped, info.skipped);
    if (info.active || info.visited) {
      var nextName = String(info.nextName || "").trim();
      return nextName ? "Next stop, " + nextName : "";
    }
    if (info.custom) return "Your order";
    var startName = String(info.startName || "").trim();
    return startName ? "Starting at " + startName : "";
  }

  /* Reload keeps an in-progress tour. West/East only replaces the order
     when the person has not dragged. Stamps and started stay. There is
     no expiry on this save. */
  function resumeTour(saved, west, east) {
    var choice = orderForVisit(saved, west, east);
    var rec = reconcile(saved, choice.order);
    return {
      start: choice.start,
      custom: choice.custom,
      order: choice.order,
      visited: rec.visited,
      started: !!(saved && saved.started)
    };
  }

  /* iPhone Safari stops delivering watchPosition updates after a timeout
     or a long screen sleep, and it does not start that watch again.
     maximumAge 0 asks for a brand-new fix, so a phone sitting still at
     a stand runs out the timeout and the dot freezes. These helpers say
     when to start the watch again. They do not clear the tour. */
  var GEO_BACKOFF_MS = [1000, 2000, 5000, 10000, 15000];
  var GEO_WATCHDOG_MS = 20000;
  var GEO_PAUSED_MS = 60000;

  function geoBackoffMs(attempt) {
    var i = (attempt || 1) - 1;
    if (i < 0) i = 0;
    if (i >= GEO_BACKOFF_MS.length) i = GEO_BACKOFF_MS.length - 1;
    return GEO_BACKOFF_MS[i];
  }

  function geoWatchOptions() {
    return { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 };
  }

  function createGeoKeeper() {
    var attempt = 0;
    var lastFixAt = null;
    var waitingSince = null;
    var lastRestartAt = null;
    var denied = false;

    function silence(now) {
      var since = lastFixAt != null ? lastFixAt : waitingSince;
      if (since == null) return 0;
      return now - since;
    }

    function banner(now, active) {
      if (!active) return "";
      if (denied) return "denied";
      if (silence(now) >= GEO_PAUSED_MS) return "paused";
      return "";
    }

    return {
      denied: function () { return denied; },
      allow: function () {
        denied = false;
        attempt = 0;
      },
      noteArmed: function (now) {
        if (lastFixAt == null && waitingSince == null) waitingSince = now;
        lastRestartAt = now;
      },
      noteFix: function (now) {
        lastFixAt = now;
        waitingSince = null;
        lastRestartAt = now;
        attempt = 0;
        denied = false;
      },
      noteError: function (code) {
        if (code === 1) {
          denied = true;
          return { retry: false, denied: true, wait: 0 };
        }
        attempt += 1;
        return { retry: true, denied: false, wait: geoBackoffMs(attempt) };
      },
      foreground: function () {
        return { restart: !denied };
      },
      banner: function (now, active) { return banner(now, active); },
      tick: function (now, visible, active) {
        var show = banner(now, active);
        if (!active || !visible || denied) return { restart: false, banner: show };
        var quiet = silence(now) >= GEO_WATCHDOG_MS;
        var due = lastRestartAt == null || now - lastRestartAt >= GEO_WATCHDOG_MS;
        if (quiet && due) {
          lastRestartAt = now;
          return { restart: true, banner: show };
        }
        return { restart: false, banner: show };
      }
    };
  }

  /* Turn-by-turn cues for one driving leg. Distances are meters.
     Half a mile and 500 feet are the early calls on a rural road.
     The "now" call is the turn itself. Arriving is the stand, not a street. */
  var NAV_FAR_M = 805;
  var NAV_NEAR_M = 152;
  var NAV_NOW_M = 40;
  var NAV_ARRIVE_M = 150;
  var NAV_OFF_M = 65;

  function roadName(name) {
    var s = String(name || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    if (/handlebar/i.test(s)) return "";
    return s;
  }

  /* Mini Barn Market is on Whirlwind Lane. A point on that lane, north
     of the stand and south of Highland Valley, so the last stretch of
     every approach is Whirlwind and not the road beside it. */
  var WHIRLWIND_APPROACH = { lat: 33.0240, lng: -116.93165 };
  var AVOID_HANDLEBAR_LINE = "No Handlebar Road. Make sure to turn onto Whirlwind Lane.";

  function isMiniBarnStop(stand) {
    if (!stand) return false;
    var n = norm(stand.crawlName || stand.stampName || stand.name || "");
    return n === "mini barn market";
  }

  function stepOnHandlebar(step) {
    return !!(step && /handlebar/i.test(step.name || ""));
  }

  function routeUsesHandlebar(route) {
    var steps = (route && route.steps) || [];
    var i;
    for (i = 0; i < steps.length; i++) if (stepOnHandlebar(steps[i])) return true;
    return false;
  }

  /* The last named road into the stand. A tiny unnamed driveway snap
     after Whirlwind still counts as entering on Whirlwind. */
  function arrivesByWhirlwind(route) {
    var steps = (route && route.steps) || [];
    var i, name, dist;
    for (i = steps.length - 1; i >= 0; i--) {
      if (!steps[i] || steps[i].type === "arrive") continue;
      name = String(steps[i].name || "");
      dist = Number(steps[i].distance) || 0;
      if (/handlebar/i.test(name)) return false;
      if (/whirlwind/i.test(name)) return true;
      if (name && dist > 30) return false;
    }
    return !routeUsesHandlebar(route);
  }

  function whirlwindApproach() {
    return { lat: WHIRLWIND_APPROACH.lat, lng: WHIRLWIND_APPROACH.lng };
  }

  function avoidHandlebarLine() {
    return AVOID_HANDLEBAR_LINE;
  }

  /* Arrival pin from the stand itself. The older park pin sat south of
     the road, so a driving route turned left at the ranger station. */
  var LODGE_PIN = { lat: 32.998177, lng: -116.944861 };
  /* On Dos Picos Park Road, past the ranger station, before the left
     turn into the stand. Routing through here keeps drivers straight
     on the road instead of into the park. */
  var LODGE_APPROACH = { lat: 32.99890, lng: -116.94315 };
  var RANGER_STATION = { lat: 32.999056, lng: -116.941643 };
  var LODGE_STRAIGHT_LINE = "Keep going straight past the ranger station. Then turn left.";

  function isLodgeStop(stand) {
    if (!stand) return false;
    var slug = slugify(stand.crawlName || stand.stampName || stand.name || "");
    if (slug === "the-lodge") return true;
    if (!located(stand)) return false;
    return haversine(stand, LODGE_PIN) < 40;
  }

  function lodgePin() {
    return { lat: LODGE_PIN.lat, lng: LODGE_PIN.lng };
  }

  function lodgeApproach() {
    return { lat: LODGE_APPROACH.lat, lng: LODGE_APPROACH.lng };
  }

  function lodgeStraightLine() {
    return LODGE_STRAIGHT_LINE;
  }

  function leftish(mod) {
    return mod === "left" || mod === "slight left" || mod === "sharp left";
  }

  /* A left turn beside the ranger station is the park entrance.
     The crawl stay on Dos Picos Park Road past that gate. */
  function turnsAtRanger(route) {
    var steps = (route && route.steps) || [];
    var i, step, d;
    for (i = 0; i < steps.length; i++) {
      step = steps[i];
      if (!step || step.type === "arrive" || step.type === "depart") continue;
      if (!leftish(step.modifier) && step.type !== "turn") continue;
      if (!leftish(step.modifier)) continue;
      if (step.lat == null || step.lng == null) continue;
      d = haversine({ lat: step.lat, lng: step.lng }, RANGER_STATION);
      if (d <= 90) return true;
    }
    var coords = (route && route.coords) || [];
    var hitRanger = false;
    var south = false;
    for (i = 0; i < coords.length; i++) {
      var pt = { lat: coords[i][0], lng: coords[i][1] };
      if (haversine(pt, RANGER_STATION) <= 70) hitRanger = true;
      if (hitRanger && pt.lat < 32.9976 && pt.lng > -116.9442 && pt.lng < -116.9412) south = true;
    }
    return south;
  }

  function arrivesPastRanger(route) {
    if (!route) return false;
    if (turnsAtRanger(route)) return false;
    var coords = route.coords || [];
    var i;
    for (i = 0; i < coords.length; i++) {
      if (haversine({ lat: coords[i][0], lng: coords[i][1] }, LODGE_APPROACH) <= 80) return true;
    }
    var steps = route.steps || [];
    for (i = 0; i < steps.length; i++) {
      if (steps[i] && steps[i].lat != null &&
          haversine({ lat: steps[i].lat, lng: steps[i].lng }, LODGE_APPROACH) <= 80) return true;
    }
    return false;
  }

  /* One stamp and one arrival announcement per stop key. GPS jitter
     around the fence, or a route reload, cannot fire the same stop twice. */
  function createArrivalGuard() {
    var arrived = {};
    var announced = {};
    return {
      arrived: function (key) { return !!(key && arrived[key]); },
      announced: function (key) { return !!(key && announced[key]); },
      markAnnounced: function (key) {
        if (key) announced[key] = 1;
      },
      markArrived: function (key) {
        if (!key) return false;
        if (arrived[key]) return false;
        arrived[key] = 1;
        announced[key] = 1;
        return true;
      },
      shouldStamp: function (key, distanceMeters, accuracyMeters, limitMeters) {
        if (!key || arrived[key]) return false;
        return shouldArrive(distanceMeters, accuracyMeters, limitMeters);
      },
      shouldAnnounce: function (key) {
        return !!(key && !announced[key] && !arrived[key]);
      },
      unmarkArrived: function (key) {
        if (!key) return;
        delete arrived[key];
        delete announced[key];
      },
      reset: function () {
        arrived = {};
        announced = {};
      }
    };
  }

  function stopDone(stand, visited, skipped) {
    if (!stand) return true;
    var key = standKey(stand);
    return !!(visited && visited[key]) || !!(skipped && skipped[key]);
  }

  function nextOpenStop(stands, visited, skipped) {
    var i;
    for (i = 0; i < (stands || []).length; i++) {
      if (!stopDone(stands[i], visited, skipped)) return stands[i];
    }
    return null;
  }

  /* Marks the current stop visited, then returns the next open stop.
     A later GPS tick at the stop just left cannot select it again. */
  function advanceTourStop(stands, visited, skipped) {
    visited = visited || {};
    var current = nextOpenStop(stands, visited, skipped);
    if (current) visited[standKey(current)] = true;
    return {
      left: current,
      next: nextOpenStop(stands, visited, skipped),
      visited: visited
    };
  }

  function compassName(bearing) {
    if (bearing == null || !isFinite(bearing)) return "";
    var names = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
    var i = Math.round((((bearing % 360) + 360) % 360) / 45) % 8;
    return names[i];
  }

  function lowerFirst(s) {
    if (!s) return "";
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  function maneuverSpoken(step) {
    if (!step) return false;
    if (stepOnHandlebar(step)) return false;
    var type = step.type || "";
    var mod = step.modifier || "";
    if (type === "arrive" || type === "depart") return false;
    if (type === "roundabout" || type === "rotary" || type === "exit roundabout") return true;
    if (type === "continue" || type === "new name" || type === "notification") {
      return mod && mod !== "straight";
    }
    if (!mod || mod === "straight") return false;
    return true;
  }

  function turnClause(step) {
    var name = roadName(step && step.name);
    var onto = name ? " onto " + name : "";
    var type = (step && step.type) || "";
    var mod = (step && step.modifier) || "";
    if (type === "roundabout" || type === "rotary" || type === "exit roundabout") {
      return "Enter the roundabout" + onto;
    }
    if (mod === "uturn") return "Make a U-turn" + onto;
    if (mod === "slight left") return "Bear left" + onto;
    if (mod === "slight right") return "Bear right" + onto;
    if (mod === "sharp left") return "Turn sharp left" + onto;
    if (mod === "sharp right") return "Turn sharp right" + onto;
    if (mod === "left") return "Turn left" + onto;
    if (mod === "right") return "Turn right" + onto;
    if (name) return "Continue on " + name;
    return "Continue";
  }

  /* The first road you actually drive, skipping a nameless shuffle
     out of the parking spot. The stand name stays on the time line. */
  function drivingStep(route) {
    var steps = (route && route.steps) || [];
    var i;
    for (i = 0; i < steps.length; i++) {
      if (steps[i].type === "arrive") break;
      if (roadName(steps[i].name)) return steps[i];
    }
    return steps[0] || null;
  }

  function headCue(route) {
    var step = drivingStep(route);
    var name = roadName(step && step.name);
    var bearing = step && step.bearing != null && isFinite(step.bearing) ? step.bearing : null;
    var dir = compassName(bearing);
    var text = dir && name ? "Head " + dir + " on " + name
      : name ? "Head out on " + name
      : dir ? "Head " + dir
      : "Head out";
    return { text: text, bearing: bearing };
  }

  function departPrompt(route) {
    var steps = (route && route.steps) || [];
    if (!steps.length || steps[0].type !== "depart") return "Head out.";
    var first = steps[0];
    var nextNamed = null;
    var i;
    for (i = 1; i < steps.length; i++) {
      if (steps[i].type === "arrive") break;
      if (maneuverSpoken(steps[i]) && roadName(steps[i].name)) { nextNamed = steps[i]; break; }
    }
    /* A long stretch with no street name is the road we do not announce.
       The first thing to say is the turn off it, not the road after. */
    if ((stepOnHandlebar(first) || !roadName(first.name)) && (Number(first.distance) || 0) > 80 && nextNamed) {
      return turnClause(nextNamed) + ".";
    }
    return headCue(route).text + ".";
  }

  /* Up is north. A head instruction turns with the compass. A turn
     uses the maneuver: left, right, slight, sharp, U-turn, or straight. */
  function maneuverArrow(card) {
    if (!card) return 0;
    if (card.head && card.bearing != null && isFinite(card.bearing)) {
      return ((card.bearing % 360) + 360) % 360;
    }
    var mod = card.modifier || "straight";
    if (mod === "uturn") return 180;
    if (mod === "sharp left") return -135;
    if (mod === "left") return -90;
    if (mod === "slight left") return -40;
    if (mod === "slight right") return 40;
    if (mod === "right") return 90;
    if (mod === "sharp right") return 135;
    return 0;
  }

  /* The step you are on already happened. The banner and the voice
     describe the next maneuver, which is at the end of this step. */
  function upcomingStep(route, progress) {
    var steps = (route && route.steps) || [];
    var cur = steps[progress.stepIndex];
    if (!cur) return null;
    if (cur.type === "arrive") return cur;
    return steps[progress.stepIndex + 1] || cur;
  }

  function duePrompts(progress, route, spoken) {
    var out = [];
    if (!progress || !route) return out;
    spoken = spoken || {};
    var step = upcomingStep(route, progress);
    if ((step && step.type === "arrive") || (progress.distanceToEnd <= NAV_ARRIVE_M && route.standName)) {
      if (route.standName && !spoken.arrive) {
        spoken.arrive = 1;
        out.push({ id: "arrive", text: arrivalLine(route.standName, route.sells) });
      }
      return out;
    }
    if (!maneuverSpoken(step)) return out;
    var base = String(progress.stepIndex + 1);
    var d = progress.distanceToManeuver;
    if (d > NAV_FAR_M + 120) spoken[base + ":far-arm"] = 1;
    if (d > NAV_NEAR_M + 80) spoken[base + ":near-arm"] = 1;
    function say(key, text) {
      var id = base + ":" + key;
      if (spoken[id]) return;
      spoken[id] = 1;
      out.push({ id: id, text: text });
    }
    var clause = turnClause(step);
    if (d <= NAV_NOW_M) say("now", clause + ".");
    else if (d <= NAV_NEAR_M && spoken[base + ":near-arm"]) {
      say("near", "In about 500 feet, " + lowerFirst(clause) + ".");
    } else if (d <= NAV_FAR_M && spoken[base + ":far-arm"]) {
      say("far", "In about half a mile, " + lowerFirst(clause) + ".");
    }
    return out;
  }

  function parseOsrmRoute(route, standName) {
    var steps = [];
    var along = 0;
    var legs = (route && route.legs) || [];
    var li, si;
    for (li = 0; li < legs.length; li++) {
      var list = legs[li].steps || [];
      for (si = 0; si < list.length; si++) {
        var step = list[si];
        var man = step.maneuver || {};
        var loc = man.location || [null, null];
        var dist = Number(step.distance) || 0;
        steps.push({
          type: man.type || "",
          modifier: man.modifier || "",
          name: step.name || "",
          bearing: typeof man.bearing_after === "number" ? man.bearing_after : null,
          lat: loc[1],
          lng: loc[0],
          distance: dist,
          startM: along,
          endM: along + dist
        });
        along += dist;
      }
    }
    var raw = (route && route.geometry && route.geometry.coordinates) || [];
    var coords = raw.map(function (c) { return [c[1], c[0]]; });
    return {
      coords: coords,
      meters: Number(route && route.distance) || along,
      seconds: Number(route && route.duration) || 0,
      steps: steps,
      standName: standName || ""
    };
  }

  function projectPoint(p, a, b) {
    var lat0 = ((p.lat + a.lat + b.lat) / 3) * Math.PI / 180;
    var mLat = 111320;
    var mLng = 111320 * Math.cos(lat0);
    function xy(q) { return { x: q.lng * mLng, y: q.lat * mLat }; }
    var P = xy(p);
    var A = xy(a);
    var B = xy(b);
    var dx = B.x - A.x;
    var dy = B.y - A.y;
    var len2 = dx * dx + dy * dy;
    var t = len2 ? ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2 : 0;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    var x = A.x + t * dx;
    var y = A.y + t * dy;
    var ddx = P.x - x;
    var ddy = P.y - y;
    return { meters: Math.sqrt(ddx * ddx + ddy * ddy), t: t, segMeters: Math.sqrt(len2) };
  }

  function routeProgress(user, route, hintAlong) {
    var coords = (route && route.coords) || [];
    var steps = (route && route.steps) || [];
    if (!user || coords.length < 2) {
      return { stepIndex: 0, offMeters: Infinity, along: 0, distanceToManeuver: 0, distanceToEnd: 0, total: 0 };
    }
    var best = null;
    var traveled = 0;
    var i;
    for (i = 0; i < coords.length - 1; i++) {
      var a = { lat: coords[i][0], lng: coords[i][1] };
      var b = { lat: coords[i + 1][0], lng: coords[i + 1][1] };
      var proj = projectPoint(user, a, b);
      var along = traveled + proj.t * proj.segMeters;
      var score = proj.meters;
      if (hintAlong != null && isFinite(hintAlong)) score += Math.abs(along - hintAlong) * 0.015;
      if (!best || score < best.score) {
        best = { meters: proj.meters, along: along, score: score };
      }
      traveled += proj.segMeters;
    }
    var total = route.meters || traveled;
    var alongM = best ? best.along : 0;
    if (alongM > total) alongM = total;
    var stepIndex = 0;
    for (i = 0; i < steps.length; i++) {
      stepIndex = i;
      if (alongM < steps[i].endM - 0.5) break;
    }
    var step = steps[stepIndex];
    var toTurn = step ? Math.max(0, step.endM - alongM) : 0;
    return {
      stepIndex: stepIndex,
      offMeters: best ? best.meters : Infinity,
      along: alongM,
      distanceToManeuver: toTurn,
      distanceToEnd: Math.max(0, total - alongM),
      total: total
    };
  }

  function offRouteStreak(streak, offMeters, accuracy) {
    if (accuracy != null && isFinite(accuracy) && accuracy > 45) return streak || 0;
    if (offMeters > NAV_OFF_M) return (streak || 0) + 1;
    return 0;
  }

  function shouldReroute(streak, sinceMs) {
    return streak >= 2 && sinceMs >= 8000;
  }

  function routeCacheKey(fromStand, toStand) {
    function part(s) {
      if (!s) return "";
      return slugify(s.crawlName || s.name || "");
    }
    return part(fromStand) + "|" + part(toStand);
  }

  function cachedLeg(cache, fromStand, toStand) {
    var routes = cache && cache.routes;
    if (!routes) return null;
    var hit = routes[routeCacheKey(fromStand, toStand)];
    if (!hit || !hit.coords || hit.coords.length < 2) return null;
    return {
      coords: hit.coords,
      meters: hit.meters,
      seconds: hit.seconds,
      steps: hit.steps || [],
      standName: (toStand && (toStand.crawlName || toStand.name)) || "",
      fallback: false,
      cached: true
    };
  }

  /* A saved road is only usable when the person is actually at the
     stand it leaves from. Anywhere else is routed live from the GPS
     fix. The position marker stays on that fix, not on the stand. */
  var SAVED_LEG_NEAR_M = 200;

  function savedLegFromUser(cache, user, stands, next) {
    if (!located(user) || !located(next)) return null;
    var nextKey = standKey(next);
    var best = null;
    var bestD = SAVED_LEG_NEAR_M;
    (stands || []).forEach(function (s) {
      if (!located(s)) return;
      if (standKey(s) === nextKey) return;
      var d = haversine(user, s);
      if (d < bestD) { bestD = d; best = s; }
    });
    if (!best) return null;
    return cachedLeg(cache, best, next);
  }

  /* How far the person is from a saved road line, and how much of that
     line is still ahead of them. */
  function routeOffset(user, coords) {
    if (!located(user) || !coords || coords.length < 2) return null;
    var best = null;
    var traveled = 0;
    var i;
    for (i = 0; i < coords.length - 1; i++) {
      var a = { lat: coords[i][0], lng: coords[i][1] };
      var b = { lat: coords[i + 1][0], lng: coords[i + 1][1] };
      var proj = projectPoint(user, a, b);
      var along = traveled + proj.t * proj.segMeters;
      if (!best || proj.meters < best.meters) best = { meters: proj.meters, along: along };
      traveled += proj.segMeters;
    }
    if (!best) return null;
    best.total = traveled;
    best.remain = Math.max(0, traveled - best.along);
    return best;
  }

  /* A saved driving line can stand in when the live routers are down,
     if the person is already on that line. Stand-to-stand legs are not
     used from the middle of the road; those stay for someone at the stand. */
  var ROAD_COVER_M = 35;

  /* The part of a saved road still in front of the visitor. The line
     starts beside them and only runs toward the stop. */
  function roadAhead(route, user) {
    var off = routeOffset(user, route && route.coords);
    if (!off || off.meters > ROAD_COVER_M || off.remain < 40) return null;
    var coords = route.coords;
    var traveled = 0;
    var kept = null;
    var i;
    for (i = 0; i < coords.length - 1; i++) {
      var a = { lat: coords[i][0], lng: coords[i][1] };
      var b = { lat: coords[i + 1][0], lng: coords[i + 1][1] };
      var seg = haversine(a, b);
      if (traveled + seg + 0.5 >= off.along) {
        var t = seg ? (off.along - traveled) / seg : 0;
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        kept = [[user.lat, user.lng]];
        if (t < 0.98) kept.push([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]);
        var j;
        for (j = i + 1; j < coords.length; j++) kept.push(coords[j]);
        break;
      }
      traveled += seg;
    }
    if (!kept || kept.length < 2) return null;
    var shift = off.along;
    var steps = [];
    (route.steps || []).forEach(function (s) {
      if ((Number(s.endM) || 0) <= shift + 0.5) return;
      var startM = Math.max(0, (Number(s.startM) || 0) - shift);
      var endM = (Number(s.endM) || 0) - shift;
      steps.push({
        type: s.type,
        modifier: s.modifier,
        name: s.name,
        bearing: s.bearing,
        lat: s.lat,
        lng: s.lng,
        distance: Math.max(0, endM - startM),
        startM: startM,
        endM: endM
      });
    });
    return {
      coords: kept,
      meters: off.remain,
      seconds: route.meters ? (Number(route.seconds) || 0) * off.remain / route.meters : 0,
      steps: steps,
      standName: route.standName || "",
      fallback: false,
      cached: true,
      anchored: true
    };
  }

  function savedRoadCovering(cache, user, next) {
    if (!located(user) || !located(next) || !cache || !cache.routes) return null;
    var dest = slugify(next.crawlName || next.name || "");
    var best = null;
    var bestOff = ROAD_COVER_M;
    var keys = Object.keys(cache.routes);
    var i;
    for (i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (key.indexOf("road-") !== 0) continue;
      var parts = key.split("|");
      if (parts[parts.length - 1] !== dest) continue;
      var hit = cache.routes[key];
      if (!hit || !hit.coords || hit.coords.length < 8) continue;
      var sliced = roadAhead(hit, user);
      if (!sliced) continue;
      var off = routeOffset(user, hit.coords);
      if (!off || off.meters > bestOff) continue;
      bestOff = off.meters;
      sliced.standName = (next.crawlName || next.name) || "";
      best = sliced;
    }
    if (best && isMiniBarnStop(next) && !arrivesByWhirlwind(best)) return null;
    return best;
  }

  /* Live routing is only for a reroute or a leg we did not precompute.
     The demo server, then the same call again, then the FOSSGIS server.
     No key and no account. */
  function routeAttemptPlan() {
    return [
      { provider: "osrm-demo", wait: 0 },
      { provider: "osrm-demo", wait: 1000 },
      { provider: "fossgis", wait: 2000 }
    ];
  }

  /* The name on the list, the map, the directions, and the recap.
     stampName stays inside the stamp artwork only. */
  function displayName(stand) {
    if (!stand) return "";
    var crawl = stand.crawlName != null ? String(stand.crawlName).trim() : "";
    if (crawl) return crawl;
    return String(stand.name || "").trim();
  }

  function spokenDistance(meters) {
    if (meters == null || !isFinite(meters) || meters < 40) return "";
    var miles = meters / 1609.344;
    if (miles < 0.1) {
      var feet = Math.round(meters * 3.28084 / 50) * 50;
      if (feet < 100) feet = 100;
      return feet + " feet";
    }
    if (miles < 0.75) return "half a mile";
    if (miles < 1.4) return "a mile";
    var whole = Math.round(miles);
    if (Math.abs(miles - whole) < 0.15) return whole + (whole === 1 ? " mile" : " miles");
    return (Math.round(miles * 10) / 10).toFixed(1) + " miles";
  }

  function finishLine(stamped, skipped) {
    stamped = stamped || 0;
    skipped = skipped || 0;
    if (!stamped) return "Merry Christmas! Thanks for crawling with us.";
    if (!skipped) return "Merry Christmas! You collected every stamp.";
    if (stamped === 1) return "Merry Christmas! You collected 1 stamp.";
    return "Merry Christmas! You collected " + stamped + " stamps.";
  }

  /* Headline for the recap. "Every stamp" only when the tour was finished.
     An early ending names how many stamps they collected. */
  function summaryHeadline(visited, finishedAll) {
    visited = visited || 0;
    if (!visited) return "Merry Christmas! Thanks for crawling with us.";
    if (finishedAll) return "Merry Christmas! You collected every stamp.";
    if (visited === 1) return "Merry Christmas! You collected 1 stamp.";
    return "Merry Christmas! You collected " + visited + " stamps.";
  }

  function formatCrawlDuration(ms) {
    if (ms == null || !isFinite(ms) || ms < 60000) return "Less than a minute";
    var mins = Math.round(ms / 60000);
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    if (!h) return m + " min";
    if (!m) return h + " hr";
    return h + " hr " + m + " min";
  }

  function formatCrawlMiles(meters) {
    var miles = meters > 0 && isFinite(meters) ? meters / 1609.344 : 0;
    return miles.toFixed(1) + " mi";
  }

  function crawlRank(n) {
    n = n || 0;
    if (n >= 6) return "Farm Stand Legend";
    if (n >= 3) return "Ramona Trailblazer";
    if (n >= 1) return "Christmas Crawl Explorer";
    return "";
  }

  function crawlPace(visited, ms) {
    if (!visited || !ms || ms < 15 * 60000) return "";
    var per = visited / (ms / 3600000);
    var n = Math.max(1, Math.round(per));
    return "About " + n + (n === 1 ? " stop" : " stops") + " an hour";
  }

  function crawlRecap(info) {
    info = info || {};
    var names = info.names || [];
    var lines = [summaryHeadline(names.length, !!info.finishedAll)];
    var rank = crawlRank(names.length);
    if (rank) lines.push(rank);
    if (names.length) {
      lines.push("");
      lines.push("Stands visited");
      names.forEach(function (n) { lines.push("- " + n); });
    }
    lines.push("");
    lines.push("Time on the crawl: " + formatCrawlDuration(info.ms));
    lines.push("Miles traveled: " + formatCrawlMiles(info.meters));
    if (info.side) lines.push("Started on the " + info.side + " side");
    if (info.first) lines.push("First stop: " + info.first);
    if (info.last && info.last !== info.first) lines.push("Last stop: " + info.last);
    if (info.pace) lines.push(info.pace);
    lines.push("");
    lines.push("https://farmstand.tv/crawl2026");
    return lines.join("\n");
  }

  function headingLine(standName, seconds) {
    var name = String(standName || "").trim() || "the next stop";
    var line = "Heading to " + name;
    if (seconds != null && isFinite(seconds) && seconds >= 45) {
      var min = Math.max(1, Math.round(seconds / 60));
      line += ", about " + min + (min === 1 ? " minute" : " minutes");
    }
    return line + ".";
  }

  function pacificDay(now) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(now == null ? new Date() : new Date(now));
    } catch (e) {
      return "";
    }
  }

  function welcomeLine(standName, meters) {
    var name = String(standName || "").trim() || "the first stop";
    var line = "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is " + name;
    var dist = spokenDistance(meters);
    if (dist) line += ", about " + dist + " away";
    return line + ". Let's go!";
  }

  function arrivalLine(standName, sells) {
    var name = String(standName || "").trim() || "this stand";
    var line = "You've arrived at " + name + "!";
    var about = String(sells || "").replace(/\s+/g, " ").trim();
    if (!about) return line + " Enjoy your visit!";
    if (/[.!?]$/.test(about)) return line + " " + about;
    about = about.charAt(0).toLowerCase() + about.slice(1);
    return line + " They've got " + about + ".";
  }

  function stampSpeech(nextName, seconds) {
    var name = String(nextName || "").trim();
    if (!name) {
      return "That's every stop! Thanks for joining the Ramona Farm Stand Christmas Crawl. Merry Christmas!";
    }
    if (seconds != null && isFinite(seconds) && seconds >= 45) {
      var min = Math.max(1, Math.round(seconds / 60));
      return "Stamped! Next up is " + name + ", about " + min + (min === 1 ? " minute" : " minutes") + ".";
    }
    return "Stamped! Next up is " + name + ".";
  }

  /* Spoken lines are pre-recorded neural clips, named by this id.
     The id is opaque on purpose: a stand that is still held back must
     not show up in a filename or a manifest. Same text always hashes
     the same, including a double space. */
  function voiceText(text) {
    return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
  }

  function voiceClipId(text) {
    var s = voiceText(text);
    var h1 = 0x811c9dc5;
    var h2 = 0x9e3779b9;
    var i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + i) & 0xffff;
      h2 = Math.imul(h2, 0x01000193);
    }
    function hex(n) {
      return ("00000000" + (n >>> 0).toString(16)).slice(-8);
    }
    return hex(h1) + hex(h2);
  }

  /* A line we will not record and will not speak. House numbers,
     the old robot phrase, and a personal name stay out of the audio. */
  function voiceLineAllowed(text) {
    var s = String(text || "");
    if (voiceText(s) === AVOID_HANDLEBAR_LINE) return true;
    if (/self-guided/i.test(s)) return false;
    if (/red barn/i.test(s)) return false;
    if (/handlebar/i.test(s)) return false;
    if (/\bCory\b/.test(s)) return false;
    if (/17054|17753/.test(s)) return false;
    if (/\d{7,}/.test(s)) return false;
    return true;
  }

  function voiceHas(has, text) {
    if (!text) return false;
    var id = voiceClipId(text);
    if (typeof has === "function") return !!has(id);
    if (has && typeof has.has === "function" && has.has(id)) return true;
    if (has && typeof has === "object" && has[id] != null) return true;
    return false;
  }

  function firstCovered(options, has) {
    var i, j, opt;
    for (i = 0; i < options.length; i++) {
      opt = options[i];
      if (!opt || !opt.length) continue;
      for (j = 0; j < opt.length; j++) {
        if (!voiceHas(has, opt[j])) break;
      }
      if (j === opt.length) return opt.slice();
    }
    return [];
  }

  function stripRoad(clause) {
    var s = String(clause || "");
    if (/^continue on /i.test(s)) return "continue";
    return s.replace(/ onto .+$/i, "");
  }

  /* Prefer one recorded sentence. If that clip was never made, speak
     the same cue from clips we do have and leave an unknown street or
     stand name out. Never returns text that is not already a clip. */
  function planVoice(text, has) {
    var line = voiceText(text);
    if (!line) return [];
    if (!voiceLineAllowed(line)) return [];
    if (voiceHas(has, line)) return [line];
    var m, bare, cap, opts;

    m = line.match(/^(Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is .+?), about (.+?) away\. Let's go!$/);
    if (m) {
      return firstCovered([
        [m[1] + ".", "About " + m[2] + " away. Let's go!"],
        ["Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the next stop.", "About " + m[2] + " away. Let's go!"],
        ["Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the first stop.", "About " + m[2] + " away. Let's go!"]
      ], has);
    }

    m = line.match(/^Heading to (.+), about (\d+ minutes?)\.$/);
    if (m) {
      return firstCovered([
        ["Heading to " + m[1] + ".", "About " + m[2] + "."],
        ["Heading to the next stop.", "About " + m[2] + "."],
        ["Heading to " + m[1] + "."],
        ["Heading to the next stop."]
      ], has);
    }

    m = line.match(/^Stamped! Next up is (.+), about (\d+ minutes?)\.$/);
    if (m) {
      return firstCovered([
        ["Stamped! Next up is " + m[1] + ".", "About " + m[2] + "."],
        ["Stamped! Next up is the next stop.", "About " + m[2] + "."],
        ["Stamped! Next up is " + m[1] + "."],
        ["Stamped! Next up is the next stop."]
      ], has);
    }

    m = line.match(/^Voice on\. Next up is (.+), about (.+?) away\.$/);
    if (m) {
      return firstCovered([
        ["Voice on. Next up is " + m[1] + ".", "About " + m[2] + " away."],
        ["Voice on. Next up is the next stop.", "About " + m[2] + " away."],
        ["Voice on. Next up is " + m[1] + "."],
        ["Voice on. Next up is the next stop."]
      ], has);
    }

    m = line.match(/^You've arrived at (.+)! (?!Enjoy your visit!$)(.+)$/);
    if (m) {
      return firstCovered([
        ["You've arrived at " + m[1] + "! Enjoy your visit!"],
        ["You've arrived at this stand! Enjoy your visit!"]
      ], has);
    }

    m = line.match(/^(In about half a mile|In about 500 feet), (.+)\.$/);
    if (m) {
      bare = stripRoad(m[2]);
      cap = bare.charAt(0).toUpperCase() + bare.slice(1);
      opts = [];
      if (bare !== m[2]) opts.push([m[1] + ", " + bare + "."]);
      opts.push([cap + "."]);
      return firstCovered(opts, has);
    }

    m = line.match(/^Head (north|northeast|east|southeast|south|southwest|west|northwest) on .+\.$/);
    if (m) return firstCovered([["Head " + m[1] + "."]], has);

    if (/^Head out on .+\.$/.test(line)) return firstCovered([["Head out."]], has);

    if (/^Head toward .+\.$/.test(line)) return firstCovered([["Head toward the next stop."]], has);

    m = line.match(/^(.+?) onto .+\.$/);
    if (m) return firstCovered([[m[1] + "."]], has);

    if (/^Continue on .+\.$/.test(line)) return firstCovered([["Continue."]], has);

    if (/^Heading to .+\.$/.test(line)) return firstCovered([["Heading to the next stop."]], has);

    if (/^Stamped! Next up is .+\.$/.test(line)) return firstCovered([["Stamped! Next up is the next stop."]], has);

    if (/^Voice on\. Next up is .+\.$/.test(line)) return firstCovered([["Voice on. Next up is the next stop."]], has);

    if (/^You've arrived at .+! Enjoy your visit!$/.test(line)) {
      return firstCovered([["You've arrived at this stand! Enjoy your visit!"]], has);
    }

    if (/^Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is .+\. Let's go!$/.test(line)) {
      return firstCovered([
        ["Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the next stop. Let's go!"],
        ["Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the first stop. Let's go!"]
      ], has);
    }

    return [];
  }

  function maneuverVoiceLines(step) {
    if (!maneuverSpoken(step)) return [];
    var clause = turnClause(step);
    var low = lowerFirst(clause);
    return [
      clause + ".",
      "In about 500 feet, " + low + ".",
      "In about half a mile, " + low + "."
    ];
  }

  function genericManeuverLines() {
    var bases = [
      "Turn left",
      "Turn right",
      "Bear left",
      "Bear right",
      "Turn sharp left",
      "Turn sharp right",
      "Make a U-turn",
      "Enter the roundabout",
      "Continue",
      "Continue straight",
      "Keep left",
      "Keep right"
    ];
    var dirs = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
    var lines = ["Head out.", "Rerouting."];
    var i, b, low;
    for (i = 0; i < dirs.length; i++) lines.push("Head " + dirs[i] + ".");
    for (i = 0; i < bases.length; i++) {
      b = bases[i];
      low = lowerFirst(b);
      lines.push(b + ".");
      lines.push("In about 500 feet, " + low + ".");
      lines.push("In about half a mile, " + low + ".");
    }
    return lines;
  }

  function standVoiceLines(name) {
    var n = voiceText(name);
    if (!n) return [];
    return [
      "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is " + n + ". Let's go!",
      "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is " + n + ".",
      "Heading to " + n + ".",
      "Head toward " + n + ".",
      "You've arrived at " + n + "! Enjoy your visit!",
      "Stamped! Next up is " + n + ".",
      "Voice on. Next up is " + n + "."
    ];
  }

  function minuteVoiceLines(max) {
    var lines = [];
    var n;
    max = max || 45;
    for (n = 1; n <= max; n++) lines.push("About " + n + (n === 1 ? " minute." : " minutes."));
    return lines;
  }

  function distanceVoiceLines(labels) {
    var lines = [];
    var i, label;
    for (i = 0; i < (labels || []).length; i++) {
      label = voiceText(labels[i]);
      if (!label) continue;
      lines.push("About " + label + " away.");
      lines.push("About " + label + " away. Let's go!");
    }
    return lines;
  }

  function fixedVoiceLines() {
    return [
      "Starting from the East side.",
      "Starting from the West side.",
      "Rerouting.",
      AVOID_HANDLEBAR_LINE,
      LODGE_STRAIGHT_LINE,
      stampSpeech("", null)
    ];
  }

  function legVoiceLines(route) {
    var lines = [];
    var steps, i, more, j;
    if (!route) return lines;
    if (route.fallback) lines.push("Head toward " + (route.standName || "the next stop") + ".");
    else lines.push(departPrompt(route));
    steps = route.steps || [];
    for (i = 0; i < steps.length; i++) {
      more = maneuverVoiceLines(steps[i]);
      for (j = 0; j < more.length; j++) lines.push(more[j]);
    }
    if (route.standName) lines.push(arrivalLine(route.standName, route.sells || ""));
    if (route.lodgeStraight) lines.push(LODGE_STRAIGHT_LINE);
    return lines;
  }

  /* Plays recorded clips in order. Unlock runs inside the tap, before
     any await, so iPhone Safari will allow the sound. Cancel drops the
     queue and stops the clip that is already playing. */
  function createClipSpeaker(hooks) {
    hooks = hooks || {};
    var gapMs = hooks.gapMs == null ? 170 : hooks.gapMs;
    var queue = [];
    var gen = 0;
    var playing = false;
    var waiting = false;
    var timer = null;
    var heard = false;
    var pendingText = null;

    function later(fn, ms) {
      if (hooks.setTimeout) return hooks.setTimeout(fn, ms);
      var id = setTimeout(fn, ms);
      if (id && id.unref) id.unref();
      return id;
    }
    function forget(id) {
      if (id == null) return;
      if (hooks.clearTimeout) hooks.clearTimeout(id);
      else clearTimeout(id);
    }
    function planOf(text) {
      var parts = hooks.plan ? hooks.plan(text) : null;
      if (!parts) return text ? [text] : [];
      return parts.filter(function (p) { return !!p; });
    }
    function stopActive() {
      playing = false;
      if (hooks.stop) {
        try { hooks.stop(); } catch (e) {}
      }
    }
    function cancel() {
      gen++;
      queue.length = 0;
      waiting = false;
      pendingText = null;
      forget(timer);
      timer = null;
      stopActive();
    }
    function block(myGen) {
      if (myGen !== gen) return;
      playing = false;
      waiting = false;
      heard = false;
      queue.length = 0;
      forget(timer);
      timer = null;
      stopActive();
      if (hooks.onNeedTap) hooks.onNeedTap();
    }
    function scheduleNext(myGen, wait) {
      if (myGen !== gen || !queue.length) return;
      waiting = true;
      timer = later(function () {
        timer = null;
        waiting = false;
        if (myGen !== gen || !queue.length) return;
        playOne(queue.shift(), myGen, false);
      }, wait);
    }
    function playOne(text, myGen, gesture) {
      if (myGen !== gen || !hooks.play) return false;
      playing = true;
      var settled = false;
      function done(failed) {
        if (settled || myGen !== gen) return;
        settled = true;
        playing = false;
        scheduleNext(myGen, failed ? 0 : gapMs);
      }
      var result;
      try {
        result = hooks.play(text, {
          gesture: !!gesture,
          alive: function () { return myGen === gen; },
          onStart: function () {
            if (myGen !== gen) return;
            heard = true;
            pendingText = null;
            forget(timer);
            timer = null;
            if (hooks.onStart) hooks.onStart();
          },
          onEnd: function () { done(false); },
          onError: function () { done(true); },
          onBlocked: function () {
            if (settled) return;
            settled = true;
            block(myGen);
          }
        });
      } catch (e) {
        done(true);
        return false;
      }
      if (result === false) {
        settled = true;
        block(myGen);
        return false;
      }
      return true;
    }
    function speak(text, opts) {
      opts = opts || {};
      var parts = planOf(text);
      var my, i, ok, kept;
      if (!parts.length) return false;
      kept = text;
      if (opts.gesture) {
        cancel();
        pendingText = kept;
        heard = false;
        if (hooks.unlock) {
          try { hooks.unlock(); } catch (e) {}
        }
        my = gen;
        queue = parts.slice(1);
        ok = playOne(parts[0], my, true);
        if (ok === false) return true;
        if (!heard && playing) {
          timer = later(function () {
            timer = null;
            if (!heard && my === gen && hooks.onNeedTap) hooks.onNeedTap();
          }, 1500);
        }
        return true;
      }
      my = gen;
      pendingText = kept;
      for (i = 0; i < parts.length; i++) queue.push(parts[i]);
      if (!playing && !waiting) playOne(queue.shift(), my, false);
      return true;
    }
    return {
      speak: speak,
      pending: function () { return pendingText; },
      retry: function () {
        if (!pendingText) return false;
        return speak(pendingText, { gesture: true });
      },
      clearPending: function () { pendingText = null; },
      cancel: cancel,
      unlock: function () {
        if (hooks.unlock) {
          try { hooks.unlock(); } catch (e) {}
        }
      },
      preload: function (texts) {
        if (!hooks.preload || !texts) return;
        var i, j, parts;
        for (i = 0; i < texts.length; i++) {
          parts = planOf(texts[i]);
          for (j = 0; j < parts.length; j++) hooks.preload(parts[j]);
        }
      }
    };
  }

  /* iPhone Safari only speaks if cancel(), resume(), and speak() run
     inside the tap, in that order, before any await. The utterance has
     to stay referenced or the phone throws it away. resume() every few
     seconds keeps a long line from dying at the 15 second mark. */
  function createSpeaker(synth, Utterance, hooks) {
    hooks = hooks || {};
    var queue = [];
    var held = [];
    var speaking = false;
    var heard = false;
    var resumeTimer = null;
    var watchTimer = null;

    function later(fn, ms) {
      if (hooks.setTimeout) return hooks.setTimeout(fn, ms);
      var id = setTimeout(fn, ms);
      if (id && id.unref) id.unref();
      return id;
    }
    function forget(id) {
      if (id == null) return;
      if (hooks.clearTimeout) hooks.clearTimeout(id);
      else clearTimeout(id);
    }
    function every(fn, ms) {
      if (hooks.setInterval) return hooks.setInterval(fn, ms);
      var id = setInterval(fn, ms);
      if (id && id.unref) id.unref();
      return id;
    }
    function stopEvery(id) {
      if (id == null) return;
      if (hooks.clearInterval) hooks.clearInterval(id);
      else clearInterval(id);
    }
    function voices() {
      try { return (synth && synth.getVoices && synth.getVoices()) || []; }
      catch (e) { return []; }
    }
    function pickVoice() {
      var list = voices();
      var i, en = null;
      for (i = 0; i < list.length; i++) {
        var lang = String(list[i].lang || "").replace("_", "-").toLowerCase();
        if (lang === "en-us") return list[i];
        if (!en && lang.indexOf("en") === 0) en = list[i];
      }
      return en;
    }
    function done(u) {
      var i = held.indexOf(u);
      if (i >= 0) held.splice(i, 1);
      speaking = false;
      stopEvery(resumeTimer);
      resumeTimer = null;
      if (queue.length) say(queue.shift(), false);
    }
    function say(text, gesture) {
      if (!synth || typeof Utterance !== "function") return false;
      var u = new Utterance(text);
      u.lang = "en-US";
      u.rate = 1;
      u.pitch = 1;
      var voice = pickVoice();
      if (voice) u.voice = voice;
      held.push(u);
      u.onend = function () { done(u); };
      u.onerror = function () { done(u); };
      u.onstart = function () {
        heard = true;
        forget(watchTimer);
        watchTimer = null;
        if (hooks.onStart) hooks.onStart();
      };
      try {
        if (gesture) {
          if (synth.cancel) synth.cancel();
          if (synth.resume) synth.resume();
        } else if (synth.paused && synth.resume) {
          synth.resume();
        }
        synth.speak(u);
        speaking = true;
        stopEvery(resumeTimer);
        resumeTimer = every(function () {
          try {
            if (synth.resume && (synth.speaking || synth.pending || speaking)) synth.resume();
          } catch (e) {}
        }, 10000);
        return true;
      } catch (e) {
        done(u);
        return false;
      }
    }
    function speak(text, opts) {
      opts = opts || {};
      if (!text) return false;
      if (opts.gesture) {
        queue.length = 0;
        heard = false;
        var ok = say(text, true);
        forget(watchTimer);
        watchTimer = later(function () {
          watchTimer = null;
          if (!heard && hooks.onNeedTap) hooks.onNeedTap();
        }, 1500);
        return ok;
      }
      queue.push(text);
      if (!speaking) say(queue.shift(), false);
      return true;
    }
    return {
      speak: speak,
      cancel: function () {
        queue.length = 0;
        speaking = false;
        stopEvery(resumeTimer);
        resumeTimer = null;
        try { if (synth && synth.cancel) synth.cancel(); } catch (e) {}
      },
      preload: function () { voices(); },
      pickVoice: pickVoice,
      held: function () { return held.slice(); }
    };
  }

  function routeNote(route) {
    if (route && route.avoidHandlebar) return AVOID_HANDLEBAR_LINE;
    if (route && route.lodgeStraight) return LODGE_STRAIGHT_LINE;
    return "";
  }

  function navBanner(progress, route) {
    if (!progress || !route) return null;
    var steps = route.steps || [];
    var cur = steps[progress.stepIndex] || {};
    var step = upcomingStep(route, progress) || {};
    if (step.type === "arrive" || cur.type === "arrive" || progress.distanceToEnd <= NAV_ARRIVE_M) {
      return {
        modifier: "straight",
        bearing: null,
        head: false,
        street: "Arriving",
        distance: progress.distanceToEnd,
        arriving: true,
        thenText: "",
        avoidNote: routeNote(route)
      };
    }
    /* A few yards of unnamed depart is not a turn. Say the road you
       are heading onto, and point the arrow along that road. A real
       turn, including the one off a road we do not name, stays a turn. */
    var shortShuffle = cur.type === "depart" && progress.distanceToManeuver < 80 &&
      (Number(cur.distance) || 0) < 80 && !roadName(cur.name);
    if (shortShuffle) {
      var head = headCue(route);
      var nextName = roadName(step.name);
      var thenText = (maneuverSpoken(step) && nextName && head.text.indexOf(nextName) === -1)
        ? "Then " + lowerFirst(turnClause(step))
        : thenLine(route, progress, step);
      return {
        modifier: "straight",
        bearing: head.bearing,
        head: head.bearing != null,
        street: head.text,
        distance: progress.distanceToManeuver,
        arriving: false,
        thenText: thenText,
        avoidNote: routeNote(route)
      };
    }
    var said = instructionFor(cur, step);
    var rangerTurn = route.lodgeStraight && step && leftish(step.modifier) &&
      step.lat != null && step.lng != null &&
      haversine({ lat: step.lat, lng: step.lng }, RANGER_STATION) <= 90;
    if (rangerTurn && progress.distanceToManeuver > 40) {
      said = {
        modifier: "straight",
        bearing: said.bearing,
        head: said.head,
        street: "Continue straight past the ranger station"
      };
    }
    return {
      modifier: said.modifier,
      bearing: said.bearing,
      head: said.head,
      street: said.street,
      distance: progress.distanceToManeuver,
      arriving: false,
      thenText: thenLine(route, progress, step),
      avoidNote: routeNote(route)
    };
  }

  /* The words on the turn card. A turn names the maneuver and the road.
     A nameless driveway snap does not replace the road you are on. */
  function instructionFor(cur, step) {
    if (step && maneuverSpoken(step) && roadName(step.name)) {
      return {
        modifier: step.modifier || "straight",
        bearing: null,
        head: false,
        street: turnClause(step)
      };
    }
    var riding = roadName(cur && cur.name) || roadName(step && step.name);
    if (riding) {
      return {
        modifier: "straight",
        bearing: cur && cur.bearing != null && isFinite(cur.bearing) ? cur.bearing : null,
        head: false,
        street: "Continue on " + riding
      };
    }
    return {
      modifier: (step && step.modifier) || "straight",
      bearing: null,
      head: false,
      street: step ? turnClause(step) : "Continue"
    };
  }

  /* The maneuver after the one on the banner, in the same words the
     voice uses. Empty when the next thing is the stand itself. */
  function thenLine(route, progress, upcoming) {
    var steps = (route && route.steps) || [];
    var start = 0;
    var i;
    for (i = 0; i < steps.length; i++) {
      if (steps[i] === upcoming) { start = i + 1; break; }
    }
    if (!start && progress) start = (progress.stepIndex || 0) + 2;
    for (i = start; i < steps.length; i++) {
      if (!steps[i] || steps[i].type === "arrive") return "";
      if (!maneuverSpoken(steps[i]) || !roadName(steps[i].name)) continue;
      var clause = turnClause(steps[i]);
      if (!clause || clause === "Continue") return "";
      return "Then " + lowerFirst(clause);
    }
    return "";
  }

  function navPrefs(saved) {
    var started = !!(saved && saved.started);
    return {
      nav: started && (!saved || saved.nav !== false),
      voice: !saved || saved.voice !== false
    };
  }

  return {
    ARRIVE_METERS: ARRIVE_METERS,
    LITTLE_FARM_PETS_ARRIVE_METERS: LITTLE_FARM_PETS_ARRIVE_METERS,
    ACCURACY_CUTOFF: ACCURACY_CUTOFF,
    isLittleFarmPets: isLittleFarmPets,
    arriveMeters: arriveMeters,
    toggleSavedVisit: toggleSavedVisit,
    norm: norm,
    slugify: slugify,
    standKey: standKey,
    saneStand: saneStand,
    located: located,
    matchParticipants: matchParticipants,
    pinFirst: pinFirst,
    isFirstStop: isFirstStop,
    applyHideHours: applyHideHours,
    routeFromFirst: routeFromFirst,
    TOUR_KEY: TOUR_KEY,
    normalizeStart: normalizeStart,
    routeSpec: routeSpec,
    routeForStart: routeForStart,
    orderForVisit: orderForVisit,
    mergeTourSave: mergeTourSave,
    startCaption: startCaption,
    startToggleHtml: startToggleHtml,
    tourProgressLine: tourProgressLine,
    resumeTour: resumeTour,
    geoBackoffMs: geoBackoffMs,
    geoWatchOptions: geoWatchOptions,
    createGeoKeeper: createGeoKeeper,
    NAV_FAR_M: NAV_FAR_M,
    NAV_NEAR_M: NAV_NEAR_M,
    NAV_NOW_M: NAV_NOW_M,
    NAV_ARRIVE_M: NAV_ARRIVE_M,
    NAV_OFF_M: NAV_OFF_M,
    roadName: roadName,
    isMiniBarnStop: isMiniBarnStop,
    isLodgeStop: isLodgeStop,
    lodgePin: lodgePin,
    lodgeApproach: lodgeApproach,
    lodgeStraightLine: lodgeStraightLine,
    turnsAtRanger: turnsAtRanger,
    arrivesPastRanger: arrivesPastRanger,
    createArrivalGuard: createArrivalGuard,
    nextOpenStop: nextOpenStop,
    advanceTourStop: advanceTourStop,
    routeUsesHandlebar: routeUsesHandlebar,
    arrivesByWhirlwind: arrivesByWhirlwind,
    whirlwindApproach: whirlwindApproach,
    avoidHandlebarLine: avoidHandlebarLine,
    departPrompt: departPrompt,
    maneuverArrow: maneuverArrow,
    duePrompts: duePrompts,
    turnClause: turnClause,
    parseOsrmRoute: parseOsrmRoute,
    routeProgress: routeProgress,
    offRouteStreak: offRouteStreak,
    shouldReroute: shouldReroute,
    routeCacheKey: routeCacheKey,
    cachedLeg: cachedLeg,
    savedLegFromUser: savedLegFromUser,
    savedRoadCovering: savedRoadCovering,
    routeOffset: routeOffset,
    SAVED_LEG_NEAR_M: SAVED_LEG_NEAR_M,
    routeAttemptPlan: routeAttemptPlan,
    displayName: displayName,
    spokenDistance: spokenDistance,
    welcomeLine: welcomeLine,
    headingLine: headingLine,
    finishLine: finishLine,
    summaryHeadline: summaryHeadline,
    formatCrawlDuration: formatCrawlDuration,
    formatCrawlMiles: formatCrawlMiles,
    crawlRank: crawlRank,
    crawlPace: crawlPace,
    crawlRecap: crawlRecap,
    pacificDay: pacificDay,
    arrivalLine: arrivalLine,
    stampSpeech: stampSpeech,
    voiceClipId: voiceClipId,
    voiceLineAllowed: voiceLineAllowed,
    planVoice: planVoice,
    maneuverVoiceLines: maneuverVoiceLines,
    genericManeuverLines: genericManeuverLines,
    standVoiceLines: standVoiceLines,
    minuteVoiceLines: minuteVoiceLines,
    distanceVoiceLines: distanceVoiceLines,
    fixedVoiceLines: fixedVoiceLines,
    legVoiceLines: legVoiceLines,
    createClipSpeaker: createClipSpeaker,
    createSpeaker: createSpeaker,
    navBanner: navBanner,
    navPrefs: navPrefs,
    haversine: haversine,
    bearing: bearing,
    optimizeOrder: optimizeOrder,
    reconcile: reconcile,
    formatMiles: formatMiles,
    formatEta: formatEta,
    estimateSeconds: estimateSeconds,
    shouldArrive: shouldArrive,
    safeUrl: safeUrl,
    standLogo: standLogo,
    stampMarkup: stampMarkup,
    stampInitials: stampInitials,
    telHref: telHref,
    previewBase: previewBase,
    previewToken: previewToken,
    lineupQuery: lineupQuery,
    publicLineup: publicLineup,
    standCountLine: standCountLine,
    gateOpen: gateOpen,
    standsRevealed: standsRevealed,
    tourUnlocked: tourUnlocked
  };
});
