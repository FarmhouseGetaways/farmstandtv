/* Loads the Christmas Crawl lineup and the stands it points at.
 *
 * The stand list is the same source js/map.js uses: the live feed first,
 * data/stands.json only if that feed is empty or unreachable. Who is ON the
 * crawl is data/crawl2026.json, unless the private lineup is available.
 * That lineup is the Netlify env var CRAWL2026_LINEUP, served by
 * /.netlify/functions/crawl-lineup. The public page does not ask for it
 * while showStands is false. The private preview does. West start and
 * East start then order whichever list loaded. A gitignored
 * data/crawl2026-lineup.local.json is the same list on a laptop.
 *
 * Keep LIVE and FALLBACK in step with js/map.js. This page must not grow a
 * third copy of the farmstand list.
 */
(function (root) {
  var LIVE = "https://farmhousegetawaysapp.netlify.app/.netlify/functions/stands";
  var FALLBACK = "/data/stands.json";
  var CONFIG = "/data/crawl2026.json";
  /* Same unlisted path token already in netlify.toml. Not a credential. */
  var PREVIEW_KEY = "h4k9mq2x";

  function fetchJSON(url, ms) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 8000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function loadStands() {
    return fetchJSON(LIVE, 8000).then(function (d) {
      if (d && d.stands && d.stands.length) return { stands: d.stands, source: "live" };
      throw new Error("empty");
    }).catch(function () {
      return fetchJSON(FALLBACK, 8000).then(function (d) {
        return { stands: (d && d.stands) || [], source: "fallback" };
      });
    });
  }

  function takeLineup(d) {
    if (Array.isArray(d) && d.length) return d;
    if (d && Array.isArray(d.participants) && d.participants.length) return d.participants;
    return null;
  }

  /* Names that are not in the public repo. Only the preview, and the public
     page once showStands is true, ask for this. */
  function loadPrivateLineup(allow) {
    if (!allow) return Promise.resolve(null);
    return fetchJSON("/.netlify/functions/crawl-lineup?k=" + PREVIEW_KEY, 8000).then(takeLineup, function () {
      return null;
    }).then(function (list) {
      if (list) return list;
      return fetchJSON("/data/crawl2026-lineup.local.json", 4000).then(takeLineup, function () {
        return null;
      });
    });
  }

  /* A private lineup entry can carry its own logo and stamp spelling.
     If it does not, use the one already stored on the public fallback
     for that same stand. A shared handle is not enough. No logo means
     the stamp draws the name. */
  function withFallbackInk(entry, publicList, logic) {
    if (!entry || typeof entry !== "object") return entry;
    if (entry.logo && entry.stampName) return entry;
    var mine = [entry.name, entry.match].filter(Boolean);
    if (!mine.length || !publicList || !logic.isFirstStop) return entry;
    var i, j, k, hit;
    hit = null;
    for (i = 0; i < publicList.length && !hit; i++) {
      var p = publicList[i];
      if (!p || (!p.logo && !p.stampName)) continue;
      var theirs = [p.name, p.match].filter(Boolean);
      for (j = 0; j < mine.length && !hit; j++) {
        for (k = 0; k < theirs.length; k++) {
          if (logic.isFirstStop({ name: mine[j] }, theirs[k])) { hit = p; break; }
        }
      }
    }
    if (!hit) return entry;
    if (entry.logo && (entry.stampName || !hit.stampName)) return entry;
    if (!entry.logo && !hit.logo && (entry.stampName || !hit.stampName)) return entry;
    var copy = {};
    var key;
    for (key in entry) if (Object.prototype.hasOwnProperty.call(entry, key)) copy[key] = entry[key];
    if (!copy.logo && hit.logo) copy.logo = hit.logo;
    if (!copy.stampName && hit.stampName) copy.stampName = hit.stampName;
    return copy;
  }

  function loadCrawl() {
    return Promise.all([fetchJSON(CONFIG, 8000), loadStands()]).then(function (pair) {
      var config = pair[0] || {};
      var feed = pair[1];
      var logic = root.CrawlLogic;
      var preview = logic.previewBase && logic.previewBase();
      var allowPrivate = config.showStands === true || !!preview;
      return loadPrivateLineup(allowPrivate).then(function (privateList) {
        var participants = privateList
          ? privateList.map(function (entry) { return withFallbackInk(entry, config.participants || [], logic); })
          : (config.participants || []);
        var result = logic.matchParticipants(feed.stands, participants);
        logic.applyHideHours(result.matched, config.hideHours);
        var count = config.participantCount;
        if (typeof count !== "number" || !isFinite(count)) count = participants.length;
        function startName(list) {
          var s = list && list[0];
          return s ? (s.crawlName || s.name || "") : "";
        }
        var westSpec = logic.routeSpec(config, "west");
        var eastSpec = logic.routeSpec(config, "east");
        var west = logic.routeForStart(result.matched, config, "west");
        var east = logic.routeForStart(result.matched, config, "east");
        return {
          placeholder: config.placeholder !== false,
          date: config.date || "",
          time: config.time || "",
          start: config.start || "",
          prizes: config.prizes || "",
          firstStop: config.firstStop || "",
          showStands: config.showStands === true,
          revealAt: config.revealAt || "",
          tourOpensAt: config.tourOpensAt || "",
          participantCount: count,
          source: feed.source,
          orders: { west: west, east: east },
          routeChoices: [
            { id: "west", label: westSpec.label, startName: startName(west) },
            { id: "east", label: eastSpec.label, startName: startName(east) }
          ],
          matched: west,
          route: west,
          missing: result.missing
        };
      });
    });
  }

  root.CrawlData = {
    loadCrawl: loadCrawl,
    LIVE: LIVE,
    FALLBACK: FALLBACK,
    CONFIG: CONFIG
  };
})(typeof self !== "undefined" ? self : this);
