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

  function matchParticipants(stands, entries) {
    var pool = (stands || []).map(saneStand).filter(function (s) { return s && s.name; });
    var used = {};
    var matched = [];
    var missing = [];
    (entries || []).forEach(function (entry) {
      var bits = entryBits(entry);
      if (!bits.name && !bits.match && !bits.instagram) return;
      var labels = [bits.match, bits.name].filter(Boolean);
      var found = null;
      var i, j;
      for (i = 0; i < pool.length && !found; i++) {
        var s = pool[i];
        var key = standKey(s);
        if (used[key]) continue;
        for (j = 0; j < labels.length; j++) {
          if (textHit(labels[j], s)) { found = s; break; }
        }
        if (!found && bits.instagram) {
          var wantHandle = igHandle(bits.instagram);
          var handles = standHandles(s);
          for (j = 0; j < handles.length; j++) {
            if (sameHandle(wantHandle, handles[j])) { found = s; break; }
          }
        }
      }
      if (!found) {
        missing.push(bits.instagram ? { name: bits.name, instagram: bits.instagram } : bits.name);
      } else {
        used[standKey(found)] = 1;
        if (bits.name) found.crawlName = bits.name;
        if (bits.instagram) found.crawlInstagram = bits.instagram;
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
      if (feet < 50) return "right here";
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

  function shouldArrive(distanceMeters, accuracyMeters) {
    if (distanceMeters == null || !isFinite(distanceMeters)) return false;
    if (distanceMeters > ARRIVE_METERS) return false;
    if (accuracyMeters != null && isFinite(accuracyMeters) && accuracyMeters >= ACCURACY_CUTOFF) return false;
    return true;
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

  /* Public coming-soon line. No stand count while the list is still shut. */
  function standCountLine() {
    return "The full list of stands will be revealed Friday, December 18.";
  }

  /* revealAt and tourOpensAt are ISO times with the Pacific offset.
     December is standard time, so the offset is -08:00. The tour opens
     at 9:00 AM PT on Saturday. Comparing instants is the clock check.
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
      custom: custom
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
    if (info.done) return "You’ve visited every stand.";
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

  return {
    ARRIVE_METERS: ARRIVE_METERS,
    ACCURACY_CUTOFF: ACCURACY_CUTOFF,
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
    haversine: haversine,
    bearing: bearing,
    optimizeOrder: optimizeOrder,
    reconcile: reconcile,
    formatMiles: formatMiles,
    formatEta: formatEta,
    estimateSeconds: estimateSeconds,
    shouldArrive: shouldArrive,
    safeUrl: safeUrl,
    telHref: telHref,
    previewBase: previewBase,
    standCountLine: standCountLine,
    gateOpen: gateOpen,
    standsRevealed: standsRevealed,
    tourUnlocked: tourUnlocked
  };
});
