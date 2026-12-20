/* Live tour for /crawl2026/map.
 *
 * Who appears: data/crawl2026.json (see js/crawl-data.js). This file does
 * not keep its own stand list.
 *
 * Planned legs are already in data/crawl-routes.json, so crawl day
 * does not depend on a live router. A reroute, or a leg that is not
 * in that file, tries the public OSRM demo and then the FOSSGIS
 * server. Neither needs a key. If both fail, the saved line or a
 * straight line stays up, and Directions opens Apple or Google Maps.
 *
 * Order, stamps, the West or East start, and whether the tour is
 * running are kept in localStorage under fstv-crawl-2026-v2 on this
 * phone only. A reload resumes that same tour and starts tracking
 * again. A dragged order stays until West or East is tapped.
 * v1 is ignored on purpose. Nothing is sent to a server.
 *
 * iPhone Safari drops watchPosition after a timeout or a long screen
 * sleep and does not resume it. While the tour is running we clear
 * and start the watch again on those signals, and on a 20s quiet
 * stretch. A 20s timeout used to be the whole life of the watch.
 */
(function () {
  if (!window.CrawlLogic || !window.CrawlData) return;

  var KEY = CrawlLogic.TOUR_KEY;
  var ROUTERS = [
    "https://router.project-osrm.org/route/v1/driving/",
    "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
  ];
  var CENTER = [33.03, -116.87];
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Same tiles as js/map.js. Streets is the default; the other two are
     there because the groves read better from above when you are choosing
     a turn. */
  var OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  var STYLES = {
    streets: {
      label: "Streets",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attrib: OSM_ATTR, max: 19
    },
    terrain: {
      label: "Terrain",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      attrib: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, USGS, NOAA", max: 19
    },
    satellite: {
      label: "Satellite",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attrib: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics", max: 19
    }
  };

  var tourAllowed = false;
  var geo = CrawlLogic.createGeoKeeper();
  var arrival = CrawlLogic.createArrivalGuard ? CrawlLogic.createArrivalGuard() : null;
  var celebrateClosedOnce = false;
  var watchGen = 0;
  var retryTimer = null;
  var watchDogTimer = null;
  var foregroundAt = 0;

  var state = {
    original: [],
    stands: [],
    visited: {},
    skipped: {},
    active: false,
    missing: [],
    placeholder: true,
    user: null,
    heading: null,
    follow: true,
    watchId: null,
    wakeLock: null,
    map: null,
    markers: null,
    you: null,
    halo: null,
    legRoute: null,
    routeIsStraight: false,
    lastOrigin: null,
    lastFetchAt: 0,
    routedKey: "",
    navOn: false,
    orderOpen: false,
    startedAt: 0,
    endedAt: 0,
    milesM: 0,
    visitOrder: [],
    ended: false,
    revealAt: "",
    showStands: false,
    voiceOn: true,
    nav: null,
    navProgress: null,
    navSpoken: {},
    navAlong: null,
    offStreak: 0,
    lastNavFetch: 0,
    legLoading: false,
    rerouting: false,
    navZoomed: false,
    navMiss: false,
    routeCache: null,
    celebrating: false,
    waitTimer: null,
    firstStop: "",
    locating: false,
    start: "west",
    custom: false,
    routes: { west: [], east: [] },
    routeChoices: []
  };

  var routeLayers = [];
  var overviewLayers = [];
  var liveLayers = [];
  var voiceCtx = null;
  var voiceBuffers = {};
  var voiceOrder = [];
  var voiceQueued = {};
  var voiceNode = null;
  var voiceLoading = 0;
  var voiceLoadQueue = [];
  var youGlide = 0;
  var routeToken = 0;
  var navToken = 0;
  var fittedKey = "";
  var lastFit = null;
  var tileLayer = null;
  var drag = null;
  var previewLead = "";
  var mapQuiet = 0;
  var scrollRaf = 0;
  var followRaf = 0;
  var followGoal = null;
  var followZoomGoal = 16;
  var followFrom = null;
  var followFromZoom = 16;
  var followT0 = 0;
  var followDur = 1000;
  var shownFrom = null;
  var shownTo = null;
  var voiceEl = null;
  var HOLD_MS = 360;
  var suppressClick = false;
  /* A stand opened from the list, before Start. Closing the card keeps
     the map there. A later redraw must not jump back to stop 1. */
  var peekDismissed = false;
  var el = {};

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isAppleMobile() {
    var ua = navigator.userAgent || "";
    if (/iPhone|iPod/.test(ua)) return true;
    return /iPad/.test(ua) || (/Macintosh/.test(ua) && "ontouchend" in document);
  }

  function mapAppLinks(stand) {
    if (!stand || !CrawlLogic.located(stand)) return [];
    var lat = stand.lat;
    var lng = stand.lng;
    var pair = lat + "," + lng;
    var apps = [];
    if (isAppleMobile()) {
      apps.push({ name: "Apple Maps", href: "https://maps.apple.com/?daddr=" + encodeURIComponent(pair) + "&dirflg=d" });
    }
    apps.push({ name: "Google Maps", href: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(pair) + "&travelmode=driving" });
    apps.push({ name: "Waze", href: "https://waze.com/ul?ll=" + encodeURIComponent(pair) + "&navigate=yes" });
    return apps;
  }

  function openMapPicker(stand) {
    var box = document.getElementById("maps-pick");
    var links = document.getElementById("maps-pick-links");
    var title = document.getElementById("maps-pick-title");
    if (!box || !links || !stand) return;
    if (title) title.textContent = "Use your own navigation";
    links.innerHTML = mapAppLinks(stand).map(function (app) {
      return '<a class="maps-app" href="' + esc(app.href) + '" target="_blank" rel="noopener">' + esc(app.name) + "</a>";
    }).join("");
    if (typeof box.showModal === "function") {
      if (!box.open) box.showModal();
    } else box.setAttribute("open", "");
  }

  function navLabel() {
    return "Directions";
  }

  function keyOf(s) { return CrawlLogic.standKey(s); }
  function shown(s) {
    if (!s) return "";
    if (window.CrawlLogic && CrawlLogic.displayName) return CrawlLogic.displayName(s);
    return s.crawlName || s.name || "";
  }
  function isVis(s) { return !!state.visited[keyOf(s)]; }
  function isSkipped(s) { return !!(s && state.skipped[keyOf(s)]); }
  function isDone(s) { return isVis(s) || isSkipped(s); }

  function visitedCount() {
    var n = 0;
    state.stands.forEach(function (s) { if (isVis(s)) n++; });
    return n;
  }

  function complete() {
    return state.stands.length > 0 && state.stands.every(isDone);
  }

  function nextStop() {
    var i;
    for (i = 0; i < state.stands.length; i++) if (!isDone(state.stands[i])) return state.stands[i];
    return null;
  }

  function unvisited() {
    return state.stands.filter(function (s) { return !isDone(s); });
  }

  function normalize() {
    /* Skipped stops stay in place and keep their number. */
  }

  function skipCount() {
    var n = 0;
    state.stands.forEach(function (s) { if (isSkipped(s)) n++; });
    return n;
  }

  function finishMessage() {
    return CrawlLogic.finishLine(visitedCount(), skipCount());
  }

  function welcomeBack(n) {
    n = n || 0;
    if (n === 1) return "Welcome back! 1 stamp so far.";
    if (n > 1) return "Welcome back! " + n + " stamps so far.";
    return "Welcome back!";
  }

  function setStatus(msg) {
    if (el.status) el.status.textContent = msg || "";
  }

  function loadSaved() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || o.v !== 2) return null;
      var today = CrawlLogic.pacificDay && CrawlLogic.pacificDay();
      if (o.day && today && o.day !== today) return null;
      return o;
    } catch (e) { return null; }
  }

  function save() {
    var order = state.stands.map(keyOf);
    var visited = [];
    var skipped = [];
    state.stands.forEach(function (s) {
      if (isVis(s)) visited.push(keyOf(s));
      else if (isSkipped(s)) skipped.push(keyOf(s));
    });
    try {
      localStorage.setItem(KEY, JSON.stringify(CrawlLogic.mergeTourSave(loadSaved(), {
        order: order,
        visited: visited,
        skipped: skipped,
        started: !!state.active,
        start: state.start,
        custom: !!state.custom,
        nav: !!state.navOn,
        voice: state.voiceOn !== false,
        day: CrawlLogic.pacificDay ? CrawlLogic.pacificDay() : "",
        welcomed: !!state.welcomed,
        startedAt: state.startedAt || 0,
        endedAt: state.endedAt || 0,
        milesM: state.milesM || 0,
        visitOrder: state.visitOrder || [],
        ended: !!state.ended
      })));
    } catch (e) { /* private mode, full disk — the tour still runs */ }
  }

  function grab() {
    ["tour-progress", "tour-status", "tour-leg", "leg-kicker", "leg-name", "leg-meta",
     "leg-addr", "leg-hours", "leg-note", "leg-nav", "leg-stamp", "leg-skip",
     "btn-start", "btn-end", "btn-order", "btn-suggest", "btn-pick", "btn-reset", "btn-recenter",
     "pick-help", "tour-order", "tour-idle", "cel-name", "cel-detail", "cel-next",
     "crawl-missing"].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
    el.progress = el["tour-progress"];
    el.status = el["tour-status"];
    el.leg = el["tour-leg"];
    el.kicker = el["leg-kicker"];
    el.name = el["leg-name"];
    el.meta = el["leg-meta"];
    el.addr = el["leg-addr"];
    el.hours = el["leg-hours"];
    el.note = el["leg-note"];
    el.nav = el["leg-nav"];
    el.stamp = el["leg-stamp"];
    el.skip = el["leg-skip"];
    el.start = el["btn-start"];
    el.end = el["btn-end"];
    el.orderBtn = el["btn-order"];
    el.suggest = el["btn-suggest"];
    el.pick = el["btn-pick"];
    el.reset = el["btn-reset"];
    el.recenter = el["btn-recenter"];
    el.help = el["pick-help"];
    el.order = el["tour-order"];
    el.idle = el["tour-idle"];
    el.celName = el["cel-name"];
    el.celDetail = el["cel-detail"];
    el.celNext = el["cel-next"];
    el.missing = el["crawl-missing"];
    el.dialog = document.getElementById("celebrate");
    el.map = document.getElementById("crawlmap");
  }

  function show(node, on) {
    if (node) node.classList.toggle("is-off", !on);
  }

  function focusQuiet(node) {
    if (!node || typeof node.focus !== "function") return;
    try { node.focus({ preventScroll: true }); }
    catch (e) { try { node.focus(); } catch (e2) { /* older browsers */ } }
  }

  function resetTourSheetScroll() {
    var sheet = document.getElementById("tour-sheet");
    if (sheet) sheet.scrollTop = 0;
  }

  /* Skip, Undo, the next stop, the recap, and a new tour all rewrite the
     sheet. A phone leaves that panel scrolled to the buttons, and a
     restored focus on Skip this stop pulls it down again. Pin it to the
     top after the DOM and layout settle so Next stop and the Undo bar
     stay on screen. */
  function pinTourSheetTop() {
    resetTourSheetScroll();
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () {
        resetTourSheetScroll();
        requestAnimationFrame(resetTourSheetScroll);
      });
    }
    setTimeout(resetTourSheetScroll, 0);
    setTimeout(resetTourSheetScroll, 80);
  }

  /* ---- map ---- */

  function initMap() {
    if (typeof L === "undefined" || !el.map) {
      if (el.map) {
        el.map.className = "fsmap-off";
        el.map.innerHTML = '<p class="fsfail">The map didn’t load. The list below still works. Tap Directions.</p>';
      }
      return;
    }
    var map = L.map(el.map, { scrollWheelZoom: false, attributionControl: true }).setView(CENTER, 12);
    state.map = map;
    map.on("click", dismissPinCard);
    map.createPane("routes");
    map.getPane("routes").style.zIndex = 410;
    map.createPane("you");
    map.getPane("you").style.zIndex = 650;
    state.markers = L.layerGroup().addTo(map);
    setStyle("streets");
    var box = document.getElementById("tour-styles");
    if (box) {
      box.innerHTML = Object.keys(STYLES).map(function (k) {
        return '<button type="button" class="fschip fschip-sm" data-style="' + k + '">' + STYLES[k].label + "</button>";
      }).join("");
      box.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("[data-style]") : null;
        if (b) setStyle(b.getAttribute("data-style"));
      });
    }
    map.on("click", function () { map.scrollWheelZoom.enable(); });
    map.on("dragstart", function () { if (!mapQuiet) noteMapTouch(); });
    map.on("zoomstart", function () { if (!mapQuiet) noteMapTouch(); });
    /* The sheet and the map share a flex row on a wide screen, so the
       container's real height often arrives a beat after Leaflet boots.
       Refit whatever we last framed, or the pins sit in a grey box. */
    setTimeout(function () {
      map.invalidateSize();
      var peek = viewingStand();
      if (peek) {
        holdPeekView(peek, true);
        return;
      }
      if (lastFit && lastFit.length && state.follow) {
        if (lastFit.length === 1) map.setView(lastFit[0], 14, { animate: false });
        else map.fitBounds(lastFit, { padding: [42, 42], maxZoom: 14, animate: false });
        shiftForCover();
      }
    }, 150);
    window.addEventListener("resize", function () {
      map.invalidateSize();
      settleOrderScroll();
    });
  }

  function setStyle(key) {
    if (!state.map) return;
    var st = STYLES[key] || STYLES.streets;
    if (tileLayer) state.map.removeLayer(tileLayer);
    tileLayer = L.tileLayer(st.url, { attribution: st.attrib, maxZoom: st.max || 19 }).addTo(state.map);
    var box = document.getElementById("tour-styles");
    if (box) Array.prototype.forEach.call(box.children, function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-style") === key);
    });
  }

  function isHq(s) {
    return CrawlLogic.isFirstStop(s, state.firstStop || "mini-barn-market");
  }

  function pinIcon(n, kind, focus) {
    var size = focus ? 54 : 30;
    var html = kind === "visited"
      ? '<span class="pin pin-ornament"></span>'
      : '<span class="pin pin-' + kind + (focus ? " pin-focus" : "") + '">' + n + "</span>";
    return L.divIcon({
      className: "pin-wrap",
      html: html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
  }

  /* The sleigh is the phone's live position, the way the arrow in
     Apple Maps or Google Maps is. It is never parked on a stand. */
  function youIcon() {
    var h = (state.heading != null && isFinite(state.heading)) ? state.heading : 0;
    return L.divIcon({
      className: "you-wrap",
      html: '<span class="sleigh" style="transform:rotate(' + h.toFixed(1) + 'deg)">' +
        '<svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">' +
        '<circle cx="24" cy="24" r="16" fill="#7E1E2E"/>' +
        '<path fill="#F6E2A4" d="M24 7l9 20h-6l-3 12-3-12h-6z"/>' +
        '</svg></span>',
      iconSize: [48, 48],
      iconAnchor: [24, 24]
    });
  }

  function popupHtml(s) {
    var bits = ['<div class="pop"><h3>' + esc(shown(s)) +
      (isHq(s) ? ' <span class="hq-chip">Crawl HQ</span>' : "") + "</h3>"];
    if (s.sells) bits.push('<p class="pop-sells">' + esc(s.sells) + "</p>");
    if (s.hours) bits.push('<p class="pop-hours">' + esc(s.hours) + "</p>");
    if (s.address) bits.push('<p class="pop-addr">' + esc(s.address) + "</p>");
    var next = nextStop();
    var ours = next && keyOf(next) === keyOf(s);
    var own = '<button type="button" class="own-nav" data-key="' + esc(keyOf(s)) + '">Use your own navigation</button>';
    if (ours && state.active && !state.navOn) {
      bits.push('<p class="pop-links"><button type="button" class="pop-restart">Resume the tour</button>' + own + '</p></div>');
    } else if (state.active && !ours) {
      bits.push('<p class="pop-links"><button type="button" class="pop-gonext" data-key="' + esc(keyOf(s)) + '">Go here next</button>' + own + '</p></div>');
    } else {
      bits.push('<p class="pop-links">' + own + '</p></div>');
    }
    return bits.join("");
  }

  /* The phone map is a short strip under a sticky header. A Leaflet popup
     opens above its pin and ends up under that header and the browser
     chrome. On a phone the same details go in a card at the bottom of
     the screen, above Start the tour when that bar is up. */
  function phoneMap() {
    return window.matchMedia("(max-width: 63.99rem)").matches;
  }

  function hidePinCard() {
    var card = document.getElementById("pin-card");
    if (!card) return;
    card.hidden = true;
    card.classList.add("is-off");
  }

  function dismissPinCard() {
    if (!state.active && viewingStand()) peekDismissed = true;
    hidePinCard();
  }

  function showPinCard(s) {
    var card = document.getElementById("pin-card");
    var body = document.getElementById("pin-card-body");
    if (!state.active && !viewingStand()) { hidePinCard(); return; }
    if (!card || !body || !s) return;
    if (s._marker && s._marker.closePopup) s._marker.closePopup();
    body.innerHTML = popupHtml(s);
    var heading = body.querySelector("h3");
    if (heading) heading.id = "pin-card-title";
    card.hidden = false;
    card.classList.remove("is-off");
  }

  function openStandInfo(s) {
    if (!s) return;
    if (phoneMap()) showPinCard(s);
    else if (s._marker) s._marker.openPopup();
  }

  function renderMarkers() {
    if (!state.markers) return;
    state.markers.clearLayers();
    var next = nextStop();
    var onPhone = phoneMap();
    var beforeStart = !state.active && !complete();
    var peek = beforeStart ? standFromHash() : null;
    var peekKey = peek ? keyOf(peek) : "";
    state.stands.forEach(function (s, i) {
      s._marker = null;
      if (!CrawlLogic.located(s)) return;
      var isNext = !!(next && keyOf(next) === keyOf(s));
      var isPeek = !!(peekKey && keyOf(s) === peekKey);
      /* Before Start, one pin: the stand from the link, or stop 1. */
      if (beforeStart && peek && !isPeek) return;
      if (beforeStart && !peek && !isNext) return;
      if (complete() && !isVis(s)) return;
      var kind = isVis(s) ? "visited" : (isSkipped(s) ? "skip" : ((isNext || isPeek) ? "next" : "rest"));
      var marker = L.marker([s.lat, s.lng], {
        icon: pinIcon(i + 1, kind, beforeStart && (isPeek || isNext)),
        title: shown(s),
        zIndexOffset: (isNext || isPeek) ? 400 : 0
      });
      if ((state.active || isPeek) && onPhone) {
        marker.on("click", function () {
          peekDismissed = false;
          showPinCard(s);
        });
      } else if (state.active || isPeek) {
        marker.bindPopup(popupHtml(s), {
          autoPan: true,
          keepInView: true,
          autoPanPaddingTopLeft: [28, 28],
          autoPanPaddingBottomRight: [28, 28],
          maxWidth: 280
        });
      }
      marker.addTo(state.markers);
      s._marker = marker;
    });
  }

  function glideYou(ll) {
    var from = state.you.getLatLng();
    if (reduced || !from) { state.you.setLatLng(ll); return; }
    var id = ++youGlide;
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var dur = 700;
    var fLat = from.lat;
    var fLng = from.lng;
    function step(now) {
      if (id !== youGlide || !state.you) return;
      var t = Math.min(1, (now - t0) / dur);
      var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      state.you.setLatLng([fLat + (ll[0] - fLat) * e, fLng + (ll[1] - fLng) * e]);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function withQuietMap(fn) {
    mapQuiet += 1;
    try { fn(); } finally { mapQuiet -= 1; }
  }

  function drawUser() {
    if (!state.active && !state.navOn) {
      clearYou();
      return;
    }
    if (!state.map || !state.user || !CrawlLogic.located(state.user)) {
      clearYou();
      return;
    }
    var ll = [state.user.lat, state.user.lng];
    if (!state.you) {
      state.you = L.marker(ll, { icon: youIcon(), pane: "you", zIndexOffset: 800, title: "You are here" }).addTo(state.map);
    } else if (state.navOn && state.follow) {
      /* The follow glide owns this marker for the whole gap between
         GPS fixes. A second ease here finishes early and the car slides. */
      state.you.setIcon(youIcon());
    } else {
      glideYou(ll);
      state.you.setIcon(youIcon());
    }
    var acc = state.user.accuracy;
    if (state.navOn && isFinite(acc) && acc > 0 && acc <= 400) {
      if (!state.halo) {
        state.halo = L.circle(ll, {
          pane: "routes", radius: acc, color: "#1D4ED8", weight: 1,
          fillColor: "#1D4ED8", fillOpacity: 0.08
        }).addTo(state.map);
      } else {
        state.halo.setLatLng(ll);
        state.halo.setRadius(acc);
      }
    } else if (state.halo) {
      state.map.removeLayer(state.halo);
      state.halo = null;
    }
  }

  function clearYou() {
    if (state.you && state.map) state.map.removeLayer(state.you);
    if (state.halo && state.map) state.map.removeLayer(state.halo);
    state.you = null;
    state.halo = null;
  }

  /* The drawn road has to begin at the phone, even when a saved leg
     starts on the stand a short walk away. */
  function lineFromUser(coords) {
    if (!state.user || !coords || !coords.length) return coords || [];
    var start = { lat: coords[0][0], lng: coords[0][1] };
    if (CrawlLogic.haversine(state.user, start) < 25) return coords;
    /* The visitor may already be farther along a saved road. Joining
       them to its first point would draw a line back the way they came. */
    var off = CrawlLogic.routeOffset(state.user, coords);
    if (off && off.along > 25) return coords;
    if (off && off.meters > 40) return coords;
    return [[state.user.lat, state.user.lng]].concat(coords);
  }

  function dropGroup(group) {
    group.forEach(function (layer) {
      if (state.map) state.map.removeLayer(layer);
    });
    group.length = 0;
  }

  function clearRoute() {
    dropGroup(overviewLayers);
    dropGroup(liveLayers);
    routeLayers = [];
  }

  function paintLine(group, coords, style) {
    if (!state.map || !coords || coords.length < 2) return;
    var s = { pane: "routes" };
    var k;
    for (k in style) if (Object.prototype.hasOwnProperty.call(style, k)) s[k] = style[k];
    group.push(L.polyline(coords, s).addTo(state.map));
  }

  function paintGuide(group, coords) {
    /* smoothFactor 0 keeps the bend at the next turn. The default
       simplify was dropping it once the line was clipped to the screen. */
    paintLine(group, coords, { color: "#5E1622", weight: 14, opacity: 0.45, lineCap: "round", lineJoin: "round", smoothFactor: 0 });
    paintLine(group, coords, { color: "#E4C56A", weight: 8, opacity: 1, lineCap: "round", lineJoin: "round", smoothFactor: 0 });
  }

  function paintDone(group, coords) {
    paintLine(group, coords, { color: "#8A6420", weight: 11, opacity: 0.4, lineCap: "round", lineJoin: "round" });
    paintLine(group, coords, { color: "#F6E2A4", weight: 5, opacity: 1, lineCap: "round", lineJoin: "round" });
  }

  function paintSoon(group, coords) {
    paintLine(group, coords, {
      color: "#C6A15B", weight: 4, opacity: 0.75, dashArray: "7 9",
      lineCap: "round", lineJoin: "round"
    });
  }

  function fitIfNew(coords, key) {
    if (state.navOn) return;
    if (!state.follow || !state.map || !coords || !coords.length) return;
    if (fittedKey === key) return;
    fittedKey = key;
    lastFit = coords;
    state.map.invalidateSize();
    var opts = { padding: [42, 42], maxZoom: 15, animate: !reduced };
    if (coords.length === 1) state.map.setView(coords[0], 15, opts);
    else state.map.fitBounds(coords, opts);
  }

  function routePairs() {
    var stands = state.stands.filter(function (s) {
      return CrawlLogic.located(s) && !isSkipped(s);
    });
    var list = [];
    var i;
    for (i = 0; i < stands.length - 1; i++) {
      list.push({ a: stands[i], b: stands[i + 1], done: isVis(stands[i + 1]) });
    }
    return { stands: stands, pairs: list };
  }

  function straightPair(p) {
    return [[p.a.lat, p.a.lng], [p.b.lat, p.b.lng]];
  }

  function drawOverview(legs) {
    dropGroup(overviewLayers);
    legs.forEach(function (leg) {
      if (leg.done) paintDone(overviewLayers, leg.coords);
      else paintSoon(overviewLayers, leg.coords);
    });
  }

  function drawLive(coords) {
    dropGroup(liveLayers);
    if (coords) paintGuide(liveLayers, coords);
  }

  /* The line the driver still has left, starting at the car. */
  function coordsAhead(coords) {
    if (!coords || coords.length < 2 || !state.user) return coords;
    var along = state.navProgress && isFinite(state.navProgress.along) ? state.navProgress.along : 0;
    if (along < 20) return lineFromUser(coords);
    var traveled = 0;
    var i;
    for (i = 0; i < coords.length - 1; i++) {
      var a = { lat: coords[i][0], lng: coords[i][1] };
      var b = { lat: coords[i + 1][0], lng: coords[i + 1][1] };
      var seg = CrawlLogic.haversine(a, b);
      if (traveled + seg >= along) {
        var t = seg ? (along - traveled) / seg : 0;
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        var rest = [[a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]].concat(coords.slice(i + 1));
        rest[0] = [state.user.lat, state.user.lng];
        return rest;
      }
      traveled += seg;
    }
    return [[state.user.lat, state.user.lng], coords[coords.length - 1]];
  }

  function hashSlug() {
    var h = "";
    try { h = decodeURIComponent((location.hash || "").replace(/^#/, "")); } catch (e) { h = ""; }
    return h;
  }

  /* The stand named in the URL, if it is on this order and has a pin.
     Matches the crawl name and the directory name. The link uses either. */
  function standFromHash() {
    var h = hashSlug();
    if (!h || !state.stands) return null;
    var i, s, slug;
    for (i = 0; i < state.stands.length; i++) {
      s = state.stands[i];
      if (!s) continue;
      slug = CrawlLogic.slugify(s.crawlName || s.name);
      if (slug !== h && CrawlLogic.slugify(s.name) !== h) continue;
      return CrawlLogic.located(s) ? s : null;
    }
    return null;
  }

  /* Before Start, a stand link is only a look. It does not begin the tour. */
  function viewingStand() {
    if (state.active || complete()) return null;
    return standFromHash();
  }

  /* Keep the map on the stand from the link. Later redraws call this
     again and leave the view alone once it is already there. */
  function holdPeekView(s, force) {
    if (!state.map || !s || !CrawlLogic.located(s)) return;
    state.follow = false;
    var key = "peek:" + keyOf(s);
    var same = fittedKey === key;
    fittedKey = key;
    lastFit = [[s.lat, s.lng]];
    if (same && !force) return;
    state.map.invalidateSize();
    withQuietMap(function () {
      state.map.setView([s.lat, s.lng], 15, { animate: false });
      shiftForCover();
    });
  }

  /* Before Start, the map stays on stop 1, or on the stand from the
     link. A GPS fix must not pan it away. No route line yet. */
  function focusFirstPin() {
    if (!state.map || complete()) return;
    var peek = viewingStand();
    if (peek) {
      holdPeekView(peek);
      return;
    }
    if (state.navOn && state.user) return;
    var next = nextStop();
    if (!next || !CrawlLogic.located(next)) return;
    var key = "stop:" + keyOf(next);
    if (fittedKey === key) return;
    fittedKey = key;
    lastFit = [[next.lat, next.lng]];
    state.map.invalidateSize();
    withQuietMap(function () {
      state.map.setView([next.lat, next.lng], 14, { animate: false });
      shiftForCover();
    });
    if (!state.active) revealMap();
  }

  /* On a phone the order list sits under the map. After a new stop 1,
     bring that pin back into view if the map has scrolled away. */
  function revealMap() {
    if (!state.map || window.innerWidth >= 740) return;
    var box = state.map.getContainer();
    if (!box) return;
    var rect = box.getBoundingClientRect();
    if (rect.bottom > 72 && rect.top < window.innerHeight * 0.4) return;
    try { box.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }); } catch (e) {}
  }

  function shiftForCover() {
    if (!state.map) return;
    var cover = document.getElementById("loc-off");
    if (!cover || cover.hidden) return;
    var drop = Math.round(cover.getBoundingClientRect().height / 2);
    if (drop > 10) state.map.panBy([0, -drop], { animate: false });
  }

  function showFinishMap() {
    if (!state.map) return;
    clearYou();
    var pts = state.stands.filter(function (s) {
      return isVis(s) && CrawlLogic.located(s);
    }).map(function (s) { return [s.lat, s.lng]; });
    state.map.invalidateSize();
    if (!pts.length) {
      fittedKey = "finish-empty";
      lastFit = [];
      var first = state.stands.filter(CrawlLogic.located)[0];
      if (first) state.map.setView([first.lat, first.lng], 12, { animate: false });
      return;
    }
    fittedKey = "finish";
    lastFit = pts;
    if (pts.length === 1) state.map.setView(pts[0], 14, { animate: false });
    else state.map.fitBounds(pts, { padding: [36, 36], maxZoom: 14, animate: false });
  }

  function refreshRoute() {
    routeToken += 1;
    dropGroup(overviewLayers);
    var next = nextStop();
    var guiding = !!(state.active && state.navOn && state.user && next && CrawlLogic.located(next));
    if (!guiding) {
      state.legRoute = null;
      state.routeIsStraight = false;
      show(el.note, false);
      drawLive(null);
      if (state.halo && state.map) {
        state.map.removeLayer(state.halo);
        state.halo = null;
      }
      focusFirstPin();
      return;
    }
    updateLegReadout();
    loadLeg("stop");
  }

  function ensureRouteCache() {
    if (state.routeCache) return Promise.resolve(state.routeCache);
    if (!state.routeCachePromise) {
      var routeQuery = window.CrawlLogic && CrawlLogic.lineupQuery ? CrawlLogic.lineupQuery() : "";
      state.routeCachePromise = fetch("/data/crawl-routes.json" + routeQuery).then(function (r) {
        if (!r.ok) throw new Error("routes");
        return r.json();
      }).then(function (data) {
        state.routeCache = data && data.routes ? data : { routes: {} };
        return state.routeCache;
      }).catch(function () {
        state.routeCache = { routes: {} };
        return state.routeCache;
      });
    }
    return state.routeCachePromise;
  }

  function osrmAt(base, points, withSteps) {
    var path = points.map(function (p) {
      return p.lng.toFixed(5) + "," + p.lat.toFixed(5);
    }).join(";");
    var q = "?overview=full&geometries=geojson" + (withSteps ? "&steps=true" : "");
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 4000) : null;
    return fetch(base + path + q, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error("osrm");
        return r.json();
      }, function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      }).then(function (d) {
        if (!d.routes || !d.routes[0] || !d.routes[0].geometry) throw new Error("osrm");
        var route = d.routes[0];
        return {
          coords: route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }),
          meters: route.distance,
          seconds: route.duration,
          fromOsrm: true,
          cuts: (d.waypoints || []).map(function (w) { return w.waypoint_index; }),
          raw: route
        };
      });
  }

  function voiceHas(id) {
    var clips = state.voiceCatalog && state.voiceCatalog.clips;
    return !!(clips && Object.prototype.hasOwnProperty.call(clips, id));
  }

  function voiceContext() {
    if (voiceCtx) return voiceCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { voiceCtx = new AC(); } catch (e) { voiceCtx = null; }
    return voiceCtx;
  }

  function htmlAudio() {
    if (voiceEl) return voiceEl;
    var audio = document.createElement("audio");
    audio.setAttribute("playsinline", "");
    audio.setAttribute("webkit-playsinline", "");
    audio.preload = "auto";
    voiceEl = audio;
    return audio;
  }

  /* A short silent wav. iPhone treats a one-sample Web Audio blip as
     nothing, and will not play later clips unless a real element has
     played inside the tap. */
  function silentWav() {
    var n = 160;
    var bytes = 44 + n * 2;
    var b = new Uint8Array(bytes);
    function str(o, s) { var i; for (i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); }
    function u32(o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; b[o + 3] = (v >> 24) & 255; }
    function u16(o, v) { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; }
    str(0, "RIFF"); u32(4, bytes - 8); str(8, "WAVE");
    str(12, "fmt "); u32(16, 16); u16(20, 1); u16(22, 1);
    u32(24, 8000); u32(28, 16000); u16(32, 2); u16(34, 16);
    str(36, "data"); u32(40, n * 2);
    var bin = "";
    var i;
    for (i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    return "data:audio/wav;base64," + btoa(bin);
  }

  /* iPhone Safari stays silent unless resume() and a real start() run
     inside the tap, before any fetch. A silent element play does that.
     The spoken clip can then start on the same element. */
  function unlockVoice() {
    var ctx = voiceContext();
    if (ctx) {
      try { if (ctx.resume) ctx.resume(); } catch (e) {}
      try {
        var rate = ctx.sampleRate || 44100;
        var buf = ctx.createBuffer(1, Math.floor(rate * 0.2), rate);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch (e) {}
    }
    try {
      var el = htmlAudio();
      if (!el.getAttribute("data-primed")) {
        el.src = silentWav();
        el.setAttribute("data-primed", "1");
      }
      var p = el.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function clipUrl(text) {
    var id = CrawlLogic.voiceClipId(text);
    var q = "";
    try { q = CrawlLogic.lineupQuery(); } catch (e) { q = ""; }
    return "/audio/nav/" + id + ".mp3" + (q || "");
  }

  function decodeBuf(ctx, ab) {
    var copy = ab.slice(0);
    return new Promise(function (resolve, reject) {
      var ret;
      try {
        ret = ctx.decodeAudioData(copy, function (buf) { resolve(buf); }, function () {
          reject(new Error("decode"));
        });
      } catch (e) {
        reject(e);
        return;
      }
      if (ret && typeof ret.then === "function") ret.then(resolve, reject);
    });
  }

  function rememberBuffer(id, buf) {
    if (!buf) return;
    voiceBuffers[id] = buf;
    voiceOrder.push(id);
    while (voiceOrder.length > 64) {
      var old = voiceOrder.shift();
      if (voiceOrder.indexOf(old) === -1) delete voiceBuffers[old];
    }
  }

  function loadBuffer(text) {
    var id = CrawlLogic.voiceClipId(text);
    if (voiceBuffers[id]) return Promise.resolve(voiceBuffers[id]);
    if (!voiceHas(id)) return Promise.resolve(null);
    var ctx = voiceContext();
    if (!ctx) return Promise.resolve(null);
    return fetch(clipUrl(text)).then(function (r) {
      if (!r.ok) throw new Error("clip");
      return r.arrayBuffer();
    }).then(function (ab) {
      return decodeBuf(ctx, ab);
    }).then(function (buf) {
      rememberBuffer(id, buf);
      return buf;
    }).catch(function () { return null; });
  }

  function pumpVoiceLoads() {
    while (voiceLoading < 2 && voiceLoadQueue.length) {
      var text = voiceLoadQueue.shift();
      voiceLoading++;
      loadBuffer(text).then(function () {
        voiceLoading--;
        pumpVoiceLoads();
      });
    }
  }

  function preloadClip(text) {
    var id = CrawlLogic.voiceClipId(text);
    if (!voiceHas(id) || voiceBuffers[id] || voiceQueued[id]) return;
    voiceQueued[id] = 1;
    voiceLoadQueue.push(text);
    pumpVoiceLoads();
  }

  function playClipHtml(text, events) {
    var el = htmlAudio();
    el.onended = null;
    el.onerror = null;
    if (!el.paused) {
      try { el.pause(); } catch (e) {}
    }
    el.src = clipUrl(text);
    try { el.load(); } catch (e) {}
    var acked = false;
    function alive() { return !(events.alive && !events.alive()); }
    el.onerror = function () {
      if (acked || !alive()) return;
      acked = true;
      if (events.onError) events.onError();
    };
    var p;
    try { p = el.play(); } catch (e) {
      if (events.onError) events.onError();
      return false;
    }
    function started() {
      if (acked || !alive()) return;
      acked = true;
      el.onended = function () {
        if (!alive()) return;
        if (events.onEnd) events.onEnd();
      };
      if (events.onStart) events.onStart();
    }
    if (p && p.then) {
      p.then(started, function () {
        if (acked || !alive()) return;
        acked = true;
        if (events.onBlocked) events.onBlocked();
      });
    } else started();
    return true;
  }

  function playClip(text, events) {
    /* iPhone plays the mp3 on the element that was unlocked by the tap.
       Web Audio stays for other phones, where it already speaks. */
    if (isAppleMobile()) return playClipHtml(text, events);
    var ctx = voiceContext();
    if (!ctx) return false;
    var resumeP = null;
    try { if (ctx.resume) resumeP = ctx.resume(); } catch (e) {}
    if (resumeP && resumeP.catch) resumeP.catch(function () {});

    function start(buf) {
      if (!buf || (events.alive && !events.alive())) {
        if (events.onError) events.onError();
        return;
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      voiceNode = src;
      var acked = false;
      var watch = null;
      function forgetWatch() {
        if (watch) { clearTimeout(watch); watch = null; }
      }
      function ack() {
        if (acked || (events.alive && !events.alive())) return;
        if (ctx.state !== "running") return;
        acked = true;
        forgetWatch();
        src.onended = function () {
          if (voiceNode === src) voiceNode = null;
          if (events.alive && !events.alive()) return;
          if (events.onEnd) events.onEnd();
        };
        if (events.onStart) events.onStart();
      }
      function giveUp() {
        if (acked || (events.alive && !events.alive())) return;
        acked = true;
        forgetWatch();
        src.onended = null;
        try { src.stop(0); } catch (e) {}
        if (voiceNode === src) voiceNode = null;
        if (events.onBlocked) events.onBlocked();
        else if (events.onError) events.onError();
      }
      try {
        src.start(0);
      } catch (e) {
        if (voiceNode === src) voiceNode = null;
        if (events.onError) events.onError();
        return;
      }
      if (resumeP && resumeP.then) {
        resumeP.then(function () { ack(); }, function () { giveUp(); });
      }
      if (ctx.state === "running") ack();
      if (!acked) {
        watch = setTimeout(function () {
          watch = null;
          if (acked) return;
          if (ctx.state === "running") ack();
          else giveUp();
        }, 450);
      }
    }
    var cached = voiceBuffers[CrawlLogic.voiceClipId(text)];
    if (cached) {
      start(cached);
      return true;
    }
    loadBuffer(text).then(function (buf) {
      if (events.alive && !events.alive()) return;
      start(buf);
    });
    return true;
  }

  function stopClip() {
    var src = voiceNode;
    voiceNode = null;
    if (src) {
      src.onended = null;
      try { src.stop(0); } catch (e) {}
    }
    if (voiceEl) {
      voiceEl.onended = null;
      try { voiceEl.pause(); } catch (e) {}
    }
  }

  function speaker() {
    if (state.speaker) return state.speaker;
    if (!CrawlLogic.createClipSpeaker) return null;
    var gap = state.voiceCatalog && state.voiceCatalog.gapMs;
    state.speaker = CrawlLogic.createClipSpeaker({
      gapMs: gap == null ? 170 : gap,
      plan: function (text) { return CrawlLogic.planVoice(text, voiceHas); },
      unlock: unlockVoice,
      play: playClip,
      stop: stopClip,
      preload: preloadClip,
      onStart: function () {
        state.voiceBlocked = false;
        hideVoiceNudge();
      },
      onNeedTap: function () {
        state.voiceBlocked = true;
        showVoiceNudge();
      }
    });
    return state.speaker;
  }

  function warmVoice() {
    var box = speaker();
    if (!box) return;
    var lines = [];
    var next = nextStop();
    var name = shown(next);
    function addName(n) {
      if (!n) return;
      lines.push(CrawlLogic.welcomeLine(n, null));
      lines.push(CrawlLogic.headingLine(n, null));
      lines.push(CrawlLogic.arrivalLine(n, ""));
      lines.push(CrawlLogic.stampSpeech(n, null));
      lines.push("Head toward " + n + ".");
      lines.push("Voice on. Next up is " + n + ".");
    }
    addName(name);
    ["west", "east"].forEach(function (side) {
      var first = (state.routes[side] || [])[0];
      addName(shown(first));
      lines.push(side === "east" ? "Starting from the East side." : "Starting from the West side.");
    });
    if (state.nav && CrawlLogic.legVoiceLines) {
      var legLines = CrawlLogic.legVoiceLines(state.nav);
      var i;
      for (i = 0; i < legLines.length; i++) lines.push(legLines[i]);
    }
    lines.push("Rerouting.");
    lines.push(CrawlLogic.stampSpeech("", null));
    box.preload(lines);
  }

  function speak(text, opts) {
    if (!text) return;
    if ((!opts || !opts.force) && state.voiceOn === false) return;
    var box = speaker();
    if (box) box.speak(text, opts || {});
  }

  function cancelSpeech() {
    if (state.speaker) state.speaker.cancel();
  }

  function showVoiceNudge() {
    if (state.voiceOn === false) return;
    var node = document.getElementById("voice-nudge");
    if (!node) return;
    node.hidden = false;
    node.classList.remove("is-off");
  }

  function hideVoiceNudge() {
    var node = document.getElementById("voice-nudge");
    if (!node) return;
    node.hidden = true;
    node.classList.add("is-off");
  }

  function welcomeNow() {
    var next = nextStop();
    var meters = (state.user && next && CrawlLogic.located(next)) ? CrawlLogic.haversine(state.user, next) : null;
    return CrawlLogic.welcomeLine(shown(next), meters);
  }

  function arrowAngle(modifier) {
    if (modifier === "uturn") return 180;
    if (modifier === "sharp left") return -135;
    if (modifier === "left") return -90;
    if (modifier === "slight left") return -40;
    if (modifier === "sharp right") return 135;
    if (modifier === "right") return 90;
    if (modifier === "slight right") return 40;
    return 0;
  }

  function showAvoidNote() {
    var avoid = document.getElementById("nav-avoid");
    if (!avoid) return;
    var next = nextStop();
    var line = "";
    if (CrawlLogic.isMiniBarnStop(next)) line = CrawlLogic.avoidHandlebarLine();
    else if (CrawlLogic.isLodgeStop && CrawlLogic.isLodgeStop(next)) line = CrawlLogic.lodgeStraightLine();
    avoid.textContent = line;
    avoid.hidden = !line;
  }

  function renderNav() {
    var banner = document.getElementById("nav-banner");
    var guide = document.getElementById("nav-resume");
    document.body.classList.toggle("nav-on", !!(state.navOn && state.active));
    if (guide) guide.classList.toggle("is-off", !(state.active && !state.navOn));
    if (!banner) return;
    if (geo.denied() && !state.user) {
      banner.hidden = true;
      banner.classList.add("is-off");
      return;
    }
    var popup = document.getElementById("celebrate");
    if (!state.navOn || !state.active || (popup && popup.open)) {
      banner.hidden = true;
      banner.classList.add("is-off");
      return;
    }
    banner.hidden = false;
    banner.classList.remove("is-off");
    var holdReroute = state.rerouting || (state.rerouteUntil && Date.now() < state.rerouteUntil);
    var street = document.getElementById("nav-street");
    var dist = document.getElementById("nav-turn-dist");
    var eta = document.getElementById("nav-eta");
    var time = document.getElementById("nav-time");
    var arrow = document.getElementById("nav-arrow");
    var voiceBtn = document.getElementById("nav-voice");
    var voiceLabel = document.getElementById("nav-voice-label");
    if (voiceBtn) voiceBtn.classList.toggle("is-muted", state.voiceOn === false);
    if (voiceLabel) voiceLabel.textContent = state.voiceOn === false ? "Turn voice on" : "Mute voice";
    if (holdReroute) {
      banner.classList.add("is-rerouting");
      if (street) street.textContent = "Rerouting";
      if (dist) dist.textContent = "Finding a new way.";
      var holdThen = document.getElementById("nav-then");
      if (holdThen) { holdThen.textContent = ""; holdThen.hidden = true; }
      showAvoidNote();
      if (arrow) arrow.style.transform = "";
      if (eta) eta.textContent = "";
      if (time) time.textContent = "";
      return;
    }
    banner.classList.remove("is-rerouting");
    var card = CrawlLogic.navBanner(state.navProgress, state.nav);
    if (!card) {
      if (street) street.textContent = "Finding the way";
      if (dist) dist.textContent = "";
      var emptyThen = document.getElementById("nav-then");
      if (emptyThen) { emptyThen.textContent = ""; emptyThen.hidden = true; }
      showAvoidNote();
      if (eta) eta.textContent = "";
      if (time) time.textContent = "";
      return;
    }
    if (arrow) {
      var svg = arrow.querySelector("svg");
      var deg = CrawlLogic.maneuverArrow ? CrawlLogic.maneuverArrow(card) : arrowAngle(card.modifier);
      if (card.head) {
        var ahead = bearingAhead();
        if (ahead != null) deg = ahead;
      }
      if (svg) svg.style.transform = "rotate(" + deg + "deg)";
    }
    var miles = CrawlLogic.formatMiles(card.distance);
    var leftNow = state.nav ? (state.navProgress ? state.navProgress.distanceToEnd : state.nav.meters) : null;
    if (!miles && leftNow != null) miles = CrawlLogic.formatMiles(leftNow);
    if (street) street.textContent = card.arriving ? "Arriving" : (card.street || "Continue");
    if (dist) dist.textContent = card.arriving ? "" : (miles || "Now");
    var thenLine = document.getElementById("nav-then");
    if (thenLine) {
      thenLine.textContent = !card.arriving && card.thenText ? card.thenText : "";
      thenLine.hidden = !thenLine.textContent;
    }
    showAvoidNote();
    if (state.nav) {
      var left = state.navProgress ? state.navProgress.distanceToEnd : state.nav.meters;
      var ratio = state.nav.meters > 1 ? left / state.nav.meters : 1;
      var seconds = state.nav.seconds * ratio;
      var stand = state.nav.standName || "the stop";
      var remain = [CrawlLogic.formatMiles(left), CrawlLogic.formatEta(seconds)].filter(Boolean).join(" · ");
      if (eta) eta.textContent = remain;
      if (time) time.textContent = "to " + stand;
    } else {
      if (eta) eta.textContent = "";
      if (time) time.textContent = "";
    }
    var keep = banner.querySelector(".nav-keep");
    if (keep) {
      if (state.keepNoted) keep.hidden = true;
      else {
        keep.hidden = false;
        if (!state.keepTimer) {
          state.keepTimer = setTimeout(function () {
            state.keepTimer = null;
            state.keepNoted = true;
            var node = document.querySelector(".nav-keep");
            if (node) node.hidden = true;
          }, 8000);
        }
      }
    }
    var chip = document.getElementById("nav-stamps");
    if (chip) {
      var stamped = visitedCount();
      chip.hidden = stamped < 1;
      chip.textContent = stamped === 1 ? "\u2605 1 stamp" : "\u2605 " + stamped + " stamps";
      banner.classList.toggle("has-stamps", stamped > 0);
    }
  }

  function applyNavProgress() {
    if (!state.nav || !state.user || state.nav.fallback) {
      if (state.nav && state.nav.fallback && state.user) {
        var dest = state.nav.coords && state.nav.coords[1];
        var dist = dest ? CrawlLogic.haversine(state.user, { lat: dest[0], lng: dest[1] }) : null;
        state.navProgress = {
          stepIndex: 0,
          offMeters: 0,
          along: 0,
          distanceToManeuver: dist,
          distanceToEnd: dist,
          total: dist
        };
      }
      return;
    }
    state.navProgress = CrawlLogic.routeProgress(state.user, state.nav, state.navAlong);
    state.navAlong = state.navProgress.along;
  }

  function speakDue(includeDepart) {
    if (!state.nav || !state.navProgress) return;
    if (includeDepart && !state.navSpoken.depart) {
      state.navSpoken.depart = 1;
      speak(state.nav.fallback
        ? "Head toward " + (state.nav.standName || "the next stop") + "."
        : CrawlLogic.departPrompt(state.nav));
      return;
    }
    var prompts = CrawlLogic.duePrompts(state.navProgress, state.nav, state.navSpoken);
    if (!prompts.length) return;
    if (prompts[0].id === "arrive") {
      var arriveKey = nextStop() ? keyOf(nextStop()) : "";
      if (arrival && !arrival.shouldAnnounce(arriveKey)) return;
      if (arrival) arrival.markAnnounced(arriveKey);
    }
    speak(prompts[0].text);
  }

  function approachPoints(next) {
    if (CrawlLogic.isMiniBarnStop(next)) {
      return [state.user, CrawlLogic.whirlwindApproach(), next];
    }
    if (CrawlLogic.isLodgeStop && CrawlLogic.isLodgeStop(next) && CrawlLogic.lodgeApproach) {
      return [state.user, CrawlLogic.lodgeApproach(), next];
    }
    return [state.user, next];
  }

  function lodgeRouteOk(route, next) {
    if (!CrawlLogic.isLodgeStop || !CrawlLogic.isLodgeStop(next)) return true;
    if (CrawlLogic.arrivesPastRanger) return CrawlLogic.arrivesPastRanger(route);
    return !(CrawlLogic.turnsAtRanger && CrawlLogic.turnsAtRanger(route));
  }

  /* A via point adds an "arrive" in the middle. That is not the stand. */
  function dropViaArrivals(parsed) {
    var steps = (parsed && parsed.steps) || [];
    var out = [];
    var i;
    for (i = 0; i < steps.length; i++) {
      if (steps[i] && steps[i].type === "arrive" && i < steps.length - 1) continue;
      if (steps[i] && steps[i].type === "depart" && i > 0) continue;
      out.push(steps[i]);
    }
    parsed.steps = out;
    return parsed;
  }

  function waitMs(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function fetchLiveRoute(points) {
    var plan = CrawlLogic.routeAttemptPlan();
    function attempt(i) {
      if (i >= plan.length) return Promise.reject(new Error("route"));
      var step = plan[i];
      var base = step.provider === "fossgis" ? ROUTERS[1] : ROUTERS[0];
      return waitMs(step.wait).then(function () {
        return osrmAt(base, points, true);
      }).catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  }

  function useLeg(parsed, next, speakDepart) {
    if (CrawlLogic.isMiniBarnStop(next)) parsed.avoidHandlebar = true;
    if (CrawlLogic.isLodgeStop && CrawlLogic.isLodgeStop(next)) parsed.lodgeStraight = true;
    state.legLoading = false;
    state.rerouting = false;
    state.nav = parsed;
    state.nav.coords = parsed.anchored ? parsed.coords : lineFromUser(parsed.coords);
    state.nav.standName = shown(next);
    state.nav.sells = (next && next.sells) || "";
    if (speakDepart) {
      var keepArrive = !!(next && arrival && arrival.announced(keyOf(next)));
      state.navSpoken = {};
      if (keepArrive) state.navSpoken.arrive = 1;
      state.navAlong = null;
      state.offStreak = 0;
      state.navZoomed = false;
    }
    applyNavProgress();
    updateLegReadout();
    drawLive(coordsAhead(state.nav.coords));
    if (speakDepart && state.skipDepart) {
      state.skipDepart = false;
      state.navSpoken.depart = 1;
    } else if (speakDepart) speakDue(true);
    if (parsed.avoidHandlebar && !state.navSpoken.avoidHandlebar) {
      state.navSpoken.avoidHandlebar = 1;
      speak(CrawlLogic.avoidHandlebarLine(), { force: true });
    }
    if (parsed.lodgeStraight && !state.navSpoken.lodgeStraight) {
      state.navSpoken.lodgeStraight = 1;
      speak(CrawlLogic.lodgeStraightLine(), { force: true });
    }
    renderNav();
    if (state.rerouteUntil && state.rerouteUntil > Date.now()) {
      setTimeout(renderNav, state.rerouteUntil - Date.now() + 30);
    }
    followDriver();
    warmVoice();
  }

  function loadLeg(reason) {
    var next = nextStop();
    if (!state.navOn || !state.active || !state.user || !next || !CrawlLogic.located(next)) return;
    var key = keyOf(next);
    if (reason !== "reroute" && state.nav && state.routedKey === key && !state.navMiss) return;
    if (reason === "reroute" && Date.now() - (state.lastNavFetch || 0) < 8000) return;
    if (state.legLoading && state.routedKey === key && reason !== "reroute") return;
    var token = ++navToken;
    state.routedKey = key;
    ensureRouteCache().then(function () {
      if (token !== navToken) return null;
      var cached = reason === "reroute" ? null : CrawlLogic.savedLegFromUser(state.routeCache, state.user, state.stands, next);
      if (cached && CrawlLogic.isMiniBarnStop(next) && !CrawlLogic.arrivesByWhirlwind(cached)) cached = null;
      if (cached && !lodgeRouteOk(cached, next)) cached = null;
      if (cached) {
        state.navMiss = false;
        state.lastNavFetch = Date.now();
        useLeg(cached, next, true);
        return { kept: true };
      }
      var cover = reason === "reroute" ? null : CrawlLogic.savedRoadCovering(state.routeCache, state.user, next);
      if (cover && !lodgeRouteOk(cover, next)) cover = null;
      if (cover) {
        state.navMiss = false;
        useLeg(cover, next, true);
      }
      state.legLoading = true;
      state.lastNavFetch = Date.now();
      state.rerouting = reason === "reroute";
      if (state.rerouting) state.rerouteUntil = Date.now() + 1200;
      renderNav();
      var livePoints = (CrawlLogic.isLodgeStop && CrawlLogic.isLodgeStop(next))
        ? approachPoints(next)
        : [state.user, next];
      return fetchLiveRoute(livePoints).then(function (direct) {
        if (!direct || token !== navToken) return { skip: true };
        var parsed = dropViaArrivals(CrawlLogic.parseOsrmRoute(direct.raw, shown(next)));
        parsed.fallback = false;
        parsed.cached = false;
        /* Handlebar Road may be the road the driver is already on.
           That is fine when the route then leaves it for Highland
           Valley and enters the market on Whirlwind Lane. */
        if (CrawlLogic.isLodgeStop && CrawlLogic.isLodgeStop(next) && !lodgeRouteOk(parsed, next)) {
          return fetchLiveRoute(approachPoints(next)).then(function (viaLodge) {
            if (!viaLodge || token !== navToken) return { skip: true };
            var lodgeParsed = dropViaArrivals(CrawlLogic.parseOsrmRoute(viaLodge.raw, shown(next)));
            lodgeParsed.fallback = false;
            lodgeParsed.cached = false;
            return lodgeParsed;
          });
        }
        if (!CrawlLogic.isMiniBarnStop(next) || CrawlLogic.arrivesByWhirlwind(parsed)) return parsed;
        return fetchLiveRoute(approachPoints(next)).then(function (via) {
          if (!via || token !== navToken) return { skip: true };
          var second = dropViaArrivals(CrawlLogic.parseOsrmRoute(via.raw, shown(next)));
          second.fallback = false;
          second.cached = false;
          if (CrawlLogic.arrivesByWhirlwind(second)) return second;
          return null;
        });
      });
    }).then(function (parsed) {
      if (token !== navToken || !parsed || parsed.kept || parsed.skip) return;
      state.navMiss = false;
      useLeg(parsed, next, true);
    }).catch(function () {
      if (token !== navToken) return;
      state.legLoading = false;
      state.rerouting = false;
      state.navMiss = false;
      if (state.nav && state.nav.coords && state.nav.coords.length > 8 && !state.nav.fallback) {
        applyNavProgress();
        renderNav();
        return;
      }
      var saved = CrawlLogic.savedLegFromUser(state.routeCache, state.user, state.stands, next);
      if (saved && CrawlLogic.isMiniBarnStop(next) && !CrawlLogic.arrivesByWhirlwind(saved)) saved = null;
      if (saved && !lodgeRouteOk(saved, next)) saved = null;
      if (!saved) saved = CrawlLogic.savedRoadCovering(state.routeCache, state.user, next);
      if (saved && !lodgeRouteOk(saved, next)) saved = null;
      if (saved && saved.coords && saved.coords.length > 8) {
        useLeg(saved, next, true);
        return;
      }
      /* No road route. Do not draw a straight line across open land. */
      state.nav = null;
      drawLive(null);
      renderNav();
    });
  }

  function maybeReroute() {
    if (!state.active || !state.navOn || !state.user || !state.nav || state.nav.fallback || state.rerouting || state.legLoading) return;
    if (!state.navProgress) return;
    state.offStreak = CrawlLogic.offRouteStreak(state.offStreak, state.navProgress.offMeters, state.user.accuracy);
    if (!CrawlLogic.shouldReroute(state.offStreak, Date.now() - (state.lastNavFetch || 0))) return;
    state.offStreak = 0;
    speak("Rerouting.");
    loadLeg("reroute");
  }

  var recenterTimer = null;

  function noteMapTouch() {
    state.follow = false;
    stopFollowGlide();
    var btn = document.getElementById("recenter");
    if (btn && state.navOn) {
      btn.hidden = false;
      btn.classList.remove("is-off");
    }
    if (recenterTimer) clearTimeout(recenterTimer);
    recenterTimer = setTimeout(function () {
      recenterTimer = null;
      if (!state.navOn) return;
      state.follow = true;
      followDriver();
      var again = document.getElementById("recenter");
      if (again) { again.hidden = true; again.classList.add("is-off"); }
    }, 10000);
  }

  function stopFollowGlide() {
    if (followRaf) cancelAnimationFrame(followRaf);
    followRaf = 0;
    followGoal = null;
    followFrom = null;
    shownFrom = null;
    shownTo = null;
  }

  /* Where the map center has to sit so the car stays low on the screen,
     a little back from the direction of travel. North stays up. */
  function followTarget() {
    var map = state.map;
    var size = map.getSize();
    if (!size || !size.y) return null;
    var zNow = map.getZoom();
    var zoom = (!state.navZoomed || zNow < 15) ? 16 : zNow;
    var ll = L.latLng(state.user.lat, state.user.lng);
    var banner = document.getElementById("nav-banner");
    var mapRect = map.getContainer().getBoundingClientRect();
    var visibleTop = 8;
    if (banner && !banner.hidden) {
      visibleTop = Math.max(8, banner.getBoundingClientRect().bottom - mapRect.top + 12);
    }
    var visibleH = size.y - visibleTop;
    if (visibleH < 80) return null;
    var x = size.x / 2;
    var y = visibleTop + visibleH * 0.62;
    /* Sit back along the road still to be driven, and stay inside the
       band under the banner. The phone's heading points the other way
       once the driver has gone straight through a turn, and following
       that heading leaves only the piece already driven on screen. */
    var bearing = bearingAhead(140);
    if ((bearing == null || !isFinite(bearing)) && state.heading != null && isFinite(state.heading)) {
      bearing = state.heading;
    }
    if (bearing != null && isFinite(bearing)) {
      var rad = bearing * Math.PI / 180;
      var fx = Math.sin(rad);
      var fy = -Math.cos(rad);
      var back = Math.min(size.x, visibleH) * 0.28;
      x = size.x / 2 - fx * back;
      y = visibleTop + visibleH * 0.58 - fy * back;
    }
    var margin = 28;
    if (x < margin) x = margin;
    if (x > size.x - margin) x = size.x - margin;
    if (y < visibleTop + margin) y = visibleTop + margin;
    if (y > size.y - margin) y = size.y - margin;
    var userPx = map.project(ll, zoom);
    var half = size.divideBy(2);
    var goalPx = userPx.add(L.point(half.x - x, half.y - y));
    return { ll: map.unproject(goalPx, zoom), zoom: zoom };
  }

  /* Leaflet's setView snaps the pane to a whole pixel. The leftover
     fraction is applied on the pane itself so the map keeps moving on
     the frames in between those pixels. */
  function placeFollowFrame(lat, lng, zoom) {
    var map = state.map;
    withQuietMap(function () {
      map.setView([lat, lng], zoom, { animate: false });
    });
    if (!map.project || !map._getMapPanePos) return;
    var want = map.project([lat, lng], zoom);
    var got = map.project(map.getCenter(), zoom);
    var dx = want.x - got.x;
    var dy = want.y - got.y;
    if (!isFinite(dx) || !isFinite(dy)) return;
    if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02) return;
    var pos = map._getMapPanePos();
    var pane = map.getPane("mapPane");
    if (!pane || !pos) return;
    pane.style.transform = "translate3d(" + (pos.x - dx) + "px," + (pos.y - dy) + "px,0)";
  }

  function glideFollow(now) {
    followRaf = 0;
    if (!state.follow || !state.map || !state.navOn || !followGoal || !followFrom) return;
    var t = now || (window.performance && performance.now ? performance.now() : Date.now());
    var u = followDur > 0 ? (t - followT0) / followDur : 1;
    if (u < 0) u = 0;
    if (u > 1) u = 1;
    var lat = followFrom.lat + (followGoal.lat - followFrom.lat) * u;
    var lng = followFrom.lng + (followGoal.lng - followFrom.lng) * u;
    var z = followFromZoom + (followZoomGoal - followFromZoom) * u;
    placeFollowFrame(lat, lng, z);
    if (state.you && shownFrom && shownTo) {
      state.you.setLatLng([
        shownFrom.lat + (shownTo.lat - shownFrom.lat) * u,
        shownFrom.lng + (shownTo.lng - shownFrom.lng) * u
      ]);
    }
    /* Keep going until this fix's time is used up, so the map does not
       finish early and sit still until the next GPS update. */
    if (u < 1) followRaf = requestAnimationFrame(glideFollow);
  }

  function followDriver() {
    /* Each GPS fix starts a steady glide that lasts about as long as
       the gap since the previous fix. The car marker uses the same
       clock, so it stays put on the screen while the map moves. North
       stays up. A finger on the map turns follow off and the glide stops. */
    if (!state.follow || !state.map || !state.user || !state.navOn) {
      stopFollowGlide();
      return;
    }
    var target = followTarget();
    if (!target) return;
    if (!state.navZoomed || state.map.getZoom() < 15) state.navZoomed = true;
    var map = state.map;
    var here = map.latLngToContainerPoint(map.getCenter());
    var there = map.latLngToContainerPoint(target.ll);
    var dist = Math.hypot(there.x - here.x, there.y - here.y);
    var now = window.performance && performance.now ? performance.now() : Date.now();
    var gap = followT0 ? now - followT0 : 1000;
    if (gap < 400) gap = 400;
    if (gap > 1500) gap = 1500;
    var carFrom = state.you ? state.you.getLatLng() : null;
    var carMoved = !carFrom || Math.abs(carFrom.lat - state.user.lat) + Math.abs(carFrom.lng - state.user.lng) > 1e-8;
    if (dist < 1 && Math.abs(map.getZoom() - target.zoom) < 0.02 && !carMoved) return;
    followFrom = map.getCenter();
    followFromZoom = map.getZoom();
    followGoal = target.ll;
    followZoomGoal = target.zoom;
    shownFrom = carFrom ? { lat: carFrom.lat, lng: carFrom.lng } : { lat: state.user.lat, lng: state.user.lng };
    shownTo = { lat: state.user.lat, lng: state.user.lng };
    followT0 = now;
    followDur = gap;
    if (!followRaf) followRaf = requestAnimationFrame(glideFollow);
  }

  /* Compass bearing of the road still ahead, so a "head out" arrow
     matches the line on the map. Up on the arrow is north. */
  /* Compass bearing of the road still ahead. reach is how far down that
     road to look. The banner arrow uses a short reach so it matches the
     next turn. The camera uses a longer one so the line to the stop, not
     only the spur already driven, sits in the forward part of the screen. */
  function bearingAhead(reach) {
    var coords = state.nav && state.nav.coords;
    if (!state.user || !coords || coords.length < 2) return null;
    var need = reach || 70;
    var traveled = 0;
    var start = 0;
    var along = state.navProgress && isFinite(state.navProgress.along) ? state.navProgress.along : 0;
    var i;
    for (i = 0; i < coords.length - 1; i++) {
      var seg = CrawlLogic.haversine(
        { lat: coords[i][0], lng: coords[i][1] },
        { lat: coords[i + 1][0], lng: coords[i + 1][1] }
      );
      if (traveled + seg >= along) { start = i; break; }
      traveled += seg;
    }
    var from = { lat: coords[start][0], lng: coords[start][1] };
    var goal = null;
    var hop = 0;
    for (i = start; i < coords.length - 1; i++) {
      var b = { lat: coords[i + 1][0], lng: coords[i + 1][1] };
      hop += CrawlLogic.haversine(i === start ? from : { lat: coords[i][0], lng: coords[i][1] }, b);
      goal = b;
      if (hop >= need) break;
    }
    if (!goal) return null;
    return CrawlLogic.bearing(state.user, goal);
  }

  function followEdge() {
    if (!state.follow || !state.map || !state.user) return;
    if (!state.map.getBounds().contains([state.user.lat, state.user.lng])) {
      state.map.panTo([state.user.lat, state.user.lng], { animate: !reduced, duration: reduced ? 0 : 0.4 });
    }
  }

  /* ---- location, arrival, wake lock ---- */

  function updateHeading(here) {
    var h = null;
    if (typeof here.heading === "number" && isFinite(here.heading) && here.heading >= 0 && here.speed > 0.4) {
      h = here.heading;
    } else if (state.user && CrawlLogic.haversine(state.user, here) >= 8) {
      h = CrawlLogic.bearing(state.user, here);
    }
    if (h != null) state.heading = h;
  }

  function onPos(pos) {
    var here = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : null,
      heading: pos.coords.heading,
      speed: typeof pos.coords.speed === "number" ? pos.coords.speed : 0
    };
    updateHeading(here);
    var firstFix = !state.user;
    if (state.active && state.user) {
      var step = CrawlLogic.haversine(state.user, here);
      var acc = here.accuracy == null ? 30 : here.accuracy;
      if (step >= 8 && step < 400 && acc <= 80) state.milesM += step;
    }
    state.user = here;
    if (state.waitTimer) { clearTimeout(state.waitTimer); state.waitTimer = null; }
    geo.noteFix(Date.now());
    clearRetry();
    paintPaused("");
    if (el.status && /Finding you|Tap Directions anytime|Turn on location/.test(el.status.textContent || "")) setStatus("");
    showHere(false);
    drawUser();
    if (state.navOn && !state.legLoading) {
      var target = nextStop();
      if (!state.nav || !target || state.routedKey !== keyOf(target)) loadLeg("start");
    }
    applyNavProgress();
    updateLegReadout();
    if (state.navOn) {
      maybeReroute();
      if (!state.rerouting) speakDue(false);
      renderNav();
      followDriver();
      /* The road line is last. A problem drawing it must not skip the
         voice prompt or the camera move for this fix. Keep drawing while
         a new route is on the way, or the old line stays behind the car
         and Leaflet clips it to an empty path. */
      if (state.nav && state.nav.coords) drawLive(coordsAhead(state.nav.coords));
    } else if (firstFix && !state.active) {
      refreshRoute();
    }
    maybeArrive();
  }

  function showHere(on) {
    var node = document.getElementById("here-fallback");
    if (!node) return;
    node.classList.toggle("is-off", !on);
  }

  function choosingOrder() {
    return !state.active && !state.ended && !state.welcomed;
  }

  function paintPaused(kind) {
    var box = document.getElementById("loc-off");
    if (!box) return;
    /* Before Start, the screen is only for picking an order. Arrival
       and the location card wait until the tour is actually running. */
    if (choosingOrder()) kind = "";
    var text = document.getElementById("loc-paused");
    var actions = box.querySelector(".loc-off-actions");
    if (!kind) {
      box.hidden = true;
      box.classList.add("is-off");
      return;
    }
    box.hidden = false;
    box.classList.remove("is-off");
    if (text) {
      text.textContent = kind === "denied"
        ? "Location is off. Turn it on in your phone's Settings to get directions."
        : "Location paused. Tap to try again.";
    }
    if (actions) actions.hidden = kind !== "denied";
    var sheetNav = document.getElementById("own-nav");
    if (sheetNav && kind === "denied") sheetNav.classList.add("is-off");
  }

  function onPosErr(err) {
    var code = err && err.code;
    var decision = geo.noteError(code);
    if (decision.denied) {
      clearRetry();
      stopWatchOnly();
      clearYou();
      state.user = null;
      refreshRoute();
      setStatus("");
      showHere(false);
      paintPaused("denied");
      return;
    }
    /* A timeout or a miss is not the end of the tour. Try again.
       Before the tour starts, keep quiet: no car until a real fix. */
    scheduleRetry(decision.wait);
    if (state.active) paintPaused(geo.banner(Date.now(), true));
  }

  function clearRetry() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }

  function scheduleRetry(wait) {
    clearRetry();
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if ((!state.active && !state.locating) || geo.denied() || complete()) return;
      armWatch();
    }, wait);
  }

  function stopWatchOnly() {
    watchGen += 1;
    if (state.watchId != null && navigator.geolocation && navigator.geolocation.clearWatch) {
      navigator.geolocation.clearWatch(state.watchId);
    }
    state.watchId = null;
  }

  function armWatch() {
    if ((!state.active && !state.locating) || geo.denied() || complete()) return;
    stopWatchOnly();
    if (!navigator.geolocation || !navigator.geolocation.watchPosition) {
      if (state.active) paintPaused(state.user ? "" : "paused");
      return;
    }
    var gen = watchGen;
    var opts = CrawlLogic.geoWatchOptions();
    geo.noteArmed(Date.now());
    state.watchId = navigator.geolocation.watchPosition(function (pos) {
      if (gen !== watchGen) return;
      onPos(pos);
    }, function (err) {
      if (gen !== watchGen) return;
      onPosErr(err);
    }, opts);
    if (!state.user && state.active) setStatus("Finding you…");
  }

  function restartWatch() {
    if (!state.active || geo.denied() || complete()) return;
    clearRetry();
    armWatch();
    requestWake();
  }

  function tickWatch() {
    if (!state.active || complete()) return;
    var visible = !document.hidden && document.visibilityState !== "hidden";
    var decision = geo.tick(Date.now(), visible, true);
    paintPaused(decision.banner);
    if (decision.banner && el.status && /Finding you/.test(el.status.textContent || "")) setStatus("");
    if (decision.restart) restartWatch();
  }

  function ensureWatchdog() {
    if (watchDogTimer) return;
    watchDogTimer = setInterval(tickWatch, 5000);
  }

  function onForeground() {
    try {
      if (voiceCtx && voiceCtx.resume && state.voiceOn !== false) voiceCtx.resume();
    } catch (e) { /* voice can wait for the next tap */ }
    if (!state.active || complete()) return;
    var now = Date.now();
    requestWake();
    if (geo.denied()) {
      paintPaused("denied");
      return;
    }
    if (now - foregroundAt < 1500) return;
    foregroundAt = now;
    restartWatch();
  }

  function requestWake() {
    if (!state.active) return;
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    navigator.wakeLock.request("screen").then(function (lock) {
      state.wakeLock = lock;
      if (lock.addEventListener) {
        lock.addEventListener("release", function () {
          if (state.wakeLock === lock) state.wakeLock = null;
          if (state.active && document.visibilityState === "visible") requestWake();
        });
      }
    }).catch(function () {});
  }

  function releaseWake() {
    var lock = state.wakeLock;
    state.wakeLock = null;
    if (lock && lock.release) lock.release().catch(function () {});
  }

  function startWatch() {
    if (!tourAllowed || complete()) return;
    state.active = true;
    save();
    requestWake();
    ensureWatchdog();
    if (state.watchId == null) armWatch();
    render();
    refreshRoute();
    if (state.map && state.map.invalidateSize) {
      state.map.invalidateSize();
      setTimeout(function () { if (state.map) state.map.invalidateSize(); }, 80);
    }
    if (state.navOn) loadLeg("start");
  }

  function stopWatch() {
    stopWatchOnly();
    clearRetry();
    if (watchDogTimer) { clearInterval(watchDogTimer); watchDogTimer = null; }
    if (state.waitTimer) { clearTimeout(state.waitTimer); state.waitTimer = null; }
    releaseWake();
    paintPaused("");
  }

  function closeMore() {
    var panel = document.getElementById("more-panel");
    if (panel) panel.hidden = true;
    state.orderOpen = false;
    var order = document.getElementById("order-panel");
    if (order) order.hidden = true;
  }

  function openSummary() {
    if (!state.endedAt) state.endedAt = Date.now();
    state.ended = true;
    state.active = false;
    state.navOn = false;
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    state.rerouting = false;
    cancelSpeech();
    stopWatch();
    closeMore();
    if (el.dialog && el.dialog.open && el.dialog.close) el.dialog.close();
    state.celebrating = false;
    var recenterDone = document.getElementById("recenter");
    if (recenterDone) { recenterDone.hidden = true; recenterDone.classList.add("is-off"); }
    save();
    setStatus("");
    render();
    pinTourSheetTop();
    refreshRoute();
    showFinishMap();
    setTimeout(showFinishMap, 250);
  }

  function askEndTour() {
    if (state.ended || complete()) return;
    askConfirm({
      title: "End the tour?",
      body: "Are you sure? This will stop your current tour. You'll see your crawl recap, then you can start over.",
      yes: "Yes, end tour",
      no: "No, keep going"
    }).then(function (ok) {
      if (ok) openSummary();
    });
  }

  function endTour() {
    closeMore();
    state.active = false;
    state.navOn = false;
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    cancelSpeech();
    stopWatch();
    state.follow = true;
    fittedKey = "";
    state.lastSkipped = null;
    if (state.locating && !geo.denied()) armWatch();
    save();
    setStatus(welcomeBack(visitedCount()));
    render();
    refreshRoute();
  }

  function finishTour() {
    openSummary();
    if (!state.confettiPlayed) {
      state.confettiPlayed = true;
      var burst = document.getElementById("finish-confetti");
      if (burst && !reduced) {
        burst.hidden = false;
        burst.classList.add("is-on");
        setTimeout(function () {
          burst.classList.remove("is-on");
          burst.hidden = true;
        }, 1600);
      }
    }
  }

  function roadMeters() {
    if (state.nav && isFinite(state.nav.meters) && !state.nav.fallback) return state.nav.meters;
    var route = state.legRoute;
    if (route && route.fromOsrm && isFinite(route.meters)) return route.meters;
    return null;
  }

  function roadSeconds() {
    if (state.nav && isFinite(state.nav.seconds) && !state.nav.fallback) return state.nav.seconds;
    var route = state.legRoute;
    if (route && route.fromOsrm && isFinite(route.seconds)) return route.seconds;
    return null;
  }

  function legFigures() {
    if (state.nav && state.navProgress && isFinite(state.navProgress.distanceToEnd) && !state.nav.fallback) {
      var left = Math.max(0, state.navProgress.distanceToEnd);
      var total = state.nav.meters > 1 ? state.nav.meters : left;
      var ratio = total > 1 ? left / total : 1;
      var seconds = (isFinite(state.nav.seconds) ? state.nav.seconds : 0) * ratio;
      return { meters: left, seconds: seconds };
    }
    var meters = roadMeters();
    if (meters == null) return null;
    var whole = roadSeconds();
    if (whole == null) whole = CrawlLogic.estimateSeconds(meters);
    return { meters: meters, seconds: whole };
  }

  function secondsBetween(from, to) {
    if (!from || !to || !state.routeCache || !CrawlLogic.cachedLeg) return null;
    var leg = CrawlLogic.cachedLeg(state.routeCache, from, to);
    if (leg && isFinite(leg.seconds)) return leg.seconds;
    return null;
  }

  function updateLegReadout() {
    if (!el.meta) return;
    if (!state.active) { el.meta.textContent = ""; return; }
    var fig = legFigures();
    if (!fig) {
      el.meta.textContent = "";
      return;
    }
    el.meta.textContent = CrawlLogic.formatMiles(fig.meters) + " \u00b7 " + CrawlLogic.formatEta(fig.seconds);
  }

  function maybeArrive() {
    if (!state.active || state.celebrating || !state.user) return;
    var next = nextStop();
    if (!next || !CrawlLogic.located(next)) return;
    var key = keyOf(next);
    if (state.visited[key] || (arrival && arrival.arrived(key))) return;
    var d = CrawlLogic.haversine(state.user, next);
    if (state.holdUnstamp && state.holdUnstamp[key]) {
      if (d > (CrawlLogic.arriveMeters ? CrawlLogic.arriveMeters(next) : CrawlLogic.ARRIVE_METERS)) {
        delete state.holdUnstamp[key];
      } else return;
    }
    var limit = CrawlLogic.arriveMeters ? CrawlLogic.arriveMeters(next) : CrawlLogic.ARRIVE_METERS;
    if (arrival ? arrival.shouldStamp(key, d, state.user.accuracy, limit) : CrawlLogic.shouldArrive(d, state.user.accuracy, limit)) stamp(next);
  }

  function stamp(stand) {
    var key = keyOf(stand);
    if (!tourAllowed || !stand || state.visited[key] || state.celebrating) return;
    if (arrival && !arrival.markArrived(key)) return;
    state.visited[key] = true;
    if (state.visitOrder.indexOf(key) < 0) state.visitOrder.push(key);
    state.celebrating = true;
    normalize();
    save();
    var nxt = nextStop();
    var nextSeconds = secondsBetween(stand, nxt);
    state.nav = null;
    state.navProgress = null;
    state.legRoute = null;
    state.routedKey = "";
    if (el.celName) el.celName.textContent = shown(stand);
    if (el.celDetail) {
      el.celDetail.textContent = nxt
        ? "Next stop is " + shown(nxt) + "."
        : finishMessage();
    }
    if (el.celNext) el.celNext.textContent = nxt ? "On to the next stop" : "Done";
    if (arrival) arrival.markAnnounced(key);
    if (!state.navSpoken.arrive) {
      state.navSpoken.arrive = 1;
      speak(CrawlLogic.arrivalLine(shown(stand), stand && stand.sells));
    }
    speak(CrawlLogic.stampSpeech(nxt ? shown(nxt) : "", nextSeconds));
    if (nxt) state.skipDepart = true;
    state.lastSkipped = null;
    var keepStops = !!state.orderOpen;
    closeMore();
    if (keepStops) state.orderOpen = true;
    paintStamp(stand);
    openCelebrate();
    pressStamp();
    if (!reduced) {
      try { if (navigator.vibrate) navigator.vibrate(16); } catch (e) { /* no haptic */ }
    }
    render();
    refreshRoute();
    if (!state.user) {
      fittedKey = "";
      focusFirstPin();
    }
  }

  function standByKey(key) {
    var i;
    for (i = 0; i < state.stands.length; i++) {
      if (keyOf(state.stands[i]) === key) return state.stands[i];
    }
    return null;
  }

  function markPassportStamp(stand, opts) {
    opts = opts || {};
    if (!stand) return;
    var key = keyOf(stand);
    if (state.skipped[key]) delete state.skipped[key];
    if (state.holdUnstamp) delete state.holdUnstamp[key];
    var next = nextStop();
    var isCurrent = !!(next && keyOf(next) === key);
    if (isCurrent && (state.active || state.welcomed) && !opts.quiet) {
      stamp(stand);
      return;
    }
    if (state.visited[key]) return;
    state.visited[key] = true;
    if (state.visitOrder.indexOf(key) < 0) state.visitOrder.push(key);
    if (arrival) arrival.markArrived(key);
    if (state.lastSkipped && state.lastSkipped.key === key) state.lastSkipped = null;
    save();
    setStatus("Stamped " + shown(stand) + ".");
    render();
    refreshRoute();
    if (complete()) finishTour();
    else if (state.navOn && state.active && isCurrent) loadLeg("start");
  }

  function unstampStand(stand) {
    if (!stand) return;
    var key = keyOf(stand);
    if (!state.visited[key]) return;
    var wasDone = !!(state.ended || complete());
    delete state.visited[key];
    state.visitOrder = (state.visitOrder || []).filter(function (k) { return k !== key; });
    if (arrival && arrival.unmarkArrived) arrival.unmarkArrived(key);
    state.holdUnstamp = state.holdUnstamp || {};
    if (state.user && CrawlLogic.located(stand) && CrawlLogic.located(state.user)) {
      var d = CrawlLogic.haversine(state.user, stand);
      var limit = CrawlLogic.arriveMeters ? CrawlLogic.arriveMeters(stand) : CrawlLogic.ARRIVE_METERS;
      if (d <= limit) state.holdUnstamp[key] = true;
    }
    if (wasDone) {
      state.ended = false;
      state.endedAt = 0;
    }
    if (state.celebrating) closeCelebrate();
    save();
    setStatus(shown(stand) + " is not stamped.");
    render();
    refreshRoute();
  }

  function togglePassportStamp(key) {
    var stand = standByKey(key);
    if (!stand) return;
    if (isVis(stand)) unstampStand(stand);
    else markPassportStamp(stand);
  }

  function stampNode() {
    return document.querySelector("#celebrate .stamp");
  }

  function paintStamp(stand) {
    var node = stampNode();
    if (!node || !window.CrawlLogic || !CrawlLogic.stampMarkup) return;
    node.classList.remove("is-pressed");
    node.innerHTML = CrawlLogic.stampMarkup(stand, { id: "arrive" });
    node.classList.toggle("has-logo", !!CrawlLogic.standLogo(stand));
    var img = node.querySelector("image");
    if (!img) return;
    img.addEventListener("error", function () {
      node.innerHTML = CrawlLogic.stampMarkup(stand, { id: "arrive", forceName: true });
      node.classList.remove("has-logo");
      pressStamp();
    });
  }

  function pressStamp() {
    var node = stampNode();
    if (!node || reduced) return;
    node.classList.remove("is-pressed");
    void node.offsetWidth;
    node.classList.add("is-pressed");
  }

  function openCelebrate() {
    var dialog = el.dialog;
    celebrateClosedOnce = false;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else dialog.setAttribute("open", "");
    if (el.celNext) focusQuiet(el.celNext);
  }

  function onCelebrateClosed() {
    if (celebrateClosedOnce) return;
    celebrateClosedOnce = true;
    state.celebrating = false;
    if (state.visitOrder.length) {
      state.visited[state.visitOrder[state.visitOrder.length - 1]] = true;
    }
    if (complete()) finishTour();
    render();
    pinTourSheetTop();
    if (state.navOn && state.active) loadLeg("start");
    maybeArrive();
  }

  function closeCelebrate() {
    var dialog = el.dialog;
    if (dialog) {
      try {
        if (typeof dialog.close === "function" && dialog.open) dialog.close();
      } catch (e) { /* iPhone can ignore close(); the tour still advances. */ }
      dialog.removeAttribute("open");
    }
    onCelebrateClosed();
  }

  /* ---- order ---- */

  function applySuggestion() {
    state.custom = false;
    state.stands = state.original.slice();
    save();
    render();
    refreshRoute();
  }

  function applyStart(which) {
    var id = which === "east" ? "east" : "west";
    var list = state.routes[id] || [];
    state.start = id;
    state.custom = false;
    state.original = list.slice();
    state.stands = list.slice();
    state.legRoute = null;
    state.routeIsStraight = false;
    state.routedKey = "";
    fittedKey = "";
    if (!state.active) state.follow = true;
    closeMore();
    speak(id === "east" ? "Starting from the East side." : "Starting from the West side.", { force: true, gesture: true });
    save();
    render();
    refreshRoute();
  }

  function moveKey(key, dir) {
    var i = -1;
    var n;
    for (n = 0; n < state.stands.length; n++) if (keyOf(state.stands[n]) === key) i = n;
    if (i < 0) return;
    if (isDone(state.stands[i])) return;
    var j = i + dir;
    if (j < 0 || j >= state.stands.length) return;
    if (isDone(state.stands[j])) return;
    var beforeLead = nextStop();
    var tmp = state.stands[i];
    state.stands[i] = state.stands[j];
    state.stands[j] = tmp;
    state.custom = true;
    normalize();
    var lead = nextStop();
    if (!beforeLead || !lead || keyOf(beforeLead) !== keyOf(lead)) {
      fittedKey = "";
      previewLead = "";
      if (state.navOn) {
        state.nav = null;
        state.navProgress = null;
        state.routedKey = "";
        state.navMiss = false;
      }
    }
    save();
    render();
    refreshRoute();
  }

  /* In-app yes/no. The browser's own "farmstand.tv says" box is not used. */
  function askConfirm(opts) {
    var dlg = document.getElementById("ask");
    var title = document.getElementById("ask-title");
    var body = document.getElementById("ask-body");
    var yes = document.getElementById("ask-yes");
    var no = document.getElementById("ask-no");
    opts = opts || {};
    if (!dlg || !dlg.showModal || !title || !yes || !no) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var settled = false;
      var opener = document.activeElement;
      function finish(ok) {
        if (settled) return;
        settled = true;
        dlg.removeEventListener("close", onClose);
        dlg.removeEventListener("cancel", onCancel);
        dlg.removeEventListener("click", onBackdrop);
        yes.removeEventListener("click", onYes);
        no.removeEventListener("click", onNo);
        if (dlg.open && dlg.close) dlg.close();
        /* Dialog close puts focus back on Skip this stop and scrolls
           that button into view. Keep the focus, leave the sheet put. */
        if (opener && opener !== document.body && opener !== document.documentElement) {
          focusQuiet(opener);
        }
        resolve(!!ok);
      }
      function onYes() { finish(true); }
      function onNo() { finish(false); }
      function onClose() { finish(false); }
      function onCancel(e) {
        if (e && e.preventDefault) e.preventDefault();
        finish(false);
      }
      function onBackdrop(e) {
        if (e.target === dlg) finish(false);
      }
      title.textContent = opts.title || "";
      if (body) {
        body.textContent = opts.body || "";
        body.hidden = !opts.body;
      }
      yes.textContent = opts.yes || "Yes";
      no.textContent = opts.no || "No";
      yes.addEventListener("click", onYes);
      no.addEventListener("click", onNo);
      dlg.addEventListener("close", onClose);
      dlg.addEventListener("cancel", onCancel);
      dlg.addEventListener("click", onBackdrop);
      dlg.showModal();
    });
  }

  function skipStop() {
    var next = nextStop();
    if (!next) return;
    var name = shown(next);
    askConfirm({
      title: "Skip " + name + "?",
      body: "You can come back to it later.",
      yes: "Skip this stop",
      no: "Keep going"
    }).then(function (ok) {
      if (!ok) return;
      doSkip(next);
    });
  }

  function doSkip(next) {
    if (!next || nextStop() !== next) return;
    cancelSpeech();
    state.skipped[keyOf(next)] = true;
    state.lastSkipped = { key: keyOf(next), name: shown(next) };
    state.nav = null;
    state.navProgress = null;
    state.legRoute = null;
    state.routedKey = "";
    normalize();
    save();
    var nxt = nextStop();
    if (!nxt || complete()) {
      speak(CrawlLogic.stampSpeech("", null), { force: true, gesture: true });
      finishTour();
      return;
    }
    closeMore();
    setStatus("");
    render();
    pinTourSheetTop();
    var saved = state.routeCache && CrawlLogic.savedLegFromUser(state.routeCache, state.user, state.stands, nxt);
    state.skipDepart = true;
    speak(CrawlLogic.headingLine(shown(nxt), saved ? saved.seconds : null), { force: true, gesture: true });
    refreshRoute();
    if (!state.user) {
      fittedKey = "";
      focusFirstPin();
    }
    if (state.navOn) loadLeg("start");
  }

  function goHereNext(key) {
    var i = -1;
    var n;
    for (n = 0; n < state.stands.length; n++) if (keyOf(state.stands[n]) === key) i = n;
    if (i < 0 || isDone(state.stands[i])) return;
    var target = state.stands.splice(i, 1)[0];
    var at = state.stands.length;
    for (n = 0; n < state.stands.length; n++) {
      if (!isDone(state.stands[n])) { at = n; break; }
    }
    state.stands.splice(at, 0, target);
    state.custom = true;
    state.nav = null;
    state.routedKey = "";
    hidePinCard();
    closeMore();
    setStatus("");
    save();
    if (!state.active || !state.navOn) beginTour();
    else { render(); loadLeg("start"); }
  }

  function returnToSkipped() {
    state.skipped = {};
    state.lastSkipped = null;
    state.ended = false;
    state.endedAt = 0;
    state.active = false;
    state.navOn = false;
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    state.welcomed = true;
    closeMore();
    setStatus("");
    save();
    render();
    beginTour();
  }

  function startFresh() {
    askConfirm({
      title: "Start a new tour?",
      body: "Today’s stamps and skips will be cleared.",
      yes: "Start a new tour",
      no: "Keep this tour"
    }).then(function (ok) {
      if (ok) doStartFresh();
    });
  }

  function doStartFresh() {
    state.active = false;
    state.navOn = false;
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    state.visited = {};
    state.skipped = {};
    if (arrival) arrival.reset();
    state.welcomed = false;
    state.custom = false;
    state.stands = (state.routes[state.start] || state.original).slice();
    state.original = state.stands.slice();
    state.celebrating = false;
    state.lastSkipped = null;
    state.confettiPlayed = false;
    state.keepNoted = false;
    if (state.keepTimer) { clearTimeout(state.keepTimer); state.keepTimer = null; }
    state.follow = true;
    fittedKey = "";
    state.ended = false;
    state.endedAt = 0;
    state.startedAt = 0;
    state.milesM = 0;
    state.visitOrder = [];
    cancelSpeech();
    closeMore();
    setStatus("");
    save();
    render();
    pinTourSheetTop();
    refreshRoute();
  }

  function recapText() {
    var facts = summaryFacts();
    return CrawlLogic.crawlRecap(facts);
  }

  var RECAP_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

  function emailRecap() {
    var form = document.getElementById("recap-mail");
    if (!form) return;
    form.hidden = false;
    var input = document.getElementById("recap-email");
    if (input) input.focus();
  }

  function recapPayload(email) {
    var facts = summaryFacts();
    var open = (CrawlLogic.previewBase && CrawlLogic.previewBase()) ||
      CrawlLogic.standsRevealed({ showStands: state.showStands, revealAt: state.revealAt });
    return {
      email: email,
      names: facts.names,
      ms: facts.ms,
      meters: facts.meters,
      side: facts.side,
      first: facts.first || "",
      last: facts.last || "",
      finishedAll: !!facts.finishedAll,
      promo: open ? String(state.recapPromo || "") : "",
      preview: (CrawlLogic.previewToken && CrawlLogic.previewToken()) || ""
    };
  }

  function sendRecap(ev) {
    if (ev) ev.preventDefault();
    var input = document.getElementById("recap-email");
    var msg = document.getElementById("recap-mail-msg");
    var btn = document.getElementById("recap-send");
    var email = input ? input.value.trim() : "";
    function say(text) { if (msg) msg.textContent = text; }
    if (!RECAP_EMAIL.test(email)) {
      say("That isn’t an email address.");
      return;
    }
    if (btn) btn.disabled = true;
    say("Sending…");
    fetch("/api/send-recap", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(recapPayload(email))
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { ok: r.ok, status: r.status, j: j };
      });
    }).then(function (x) {
      if (btn) btn.disabled = false;
      if (x.ok && x.j && x.j.sent === true) {
        say("Sent! Check your inbox.");
        return;
      }
      if (x.status === 429) {
        say("Too many sends at once. Wait a minute and try again.");
        return;
      }
      say((x.j && x.j.error) || "The recap didn’t send. Try again.");
    }).catch(function () {
      if (btn) btn.disabled = false;
      say("The recap didn’t send. Try again.");
    });
  }

  function copyRecap() {
    var body = recapText();
    var btn = document.getElementById("btn-copy");
    function done(ok) {
      if (btn) btn.textContent = ok ? "Recap copied" : "Copy my recap";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(body).then(function () { done(true); }).catch(function () { done(false); });
      return;
    }
    done(false);
  }

  function sharePassport() {
    var url = "https://farmstand.tv/crawl2026";
    var data = {
      title: "Ramona Farm Stand Christmas Crawl",
      text: "Merry Christmas from the Ramona Farm Stand Christmas Crawl.",
      url: url
    };
    if (navigator.share) {
      navigator.share(data).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        var share = document.getElementById("btn-share");
        if (share) share.textContent = "Link copied";
      }).catch(function () {});
    }
  }

  function undoSkip(key) {
    if (!state.skipped[key]) return;
    delete state.skipped[key];
    if (state.lastSkipped && state.lastSkipped.key === key) state.lastSkipped = null;
    setStatus("");
    save();
    render();
    pinTourSheetTop();
    refreshRoute();
  }

  function commitDomOrder() {
    if (!el.order) return;
    var by = {};
    state.stands.forEach(function (s) { by[keyOf(s)] = s; });
    var next = [];
    Array.prototype.forEach.call(el.order.querySelectorAll("li"), function (li) {
      var s = by[li.getAttribute("data-key")];
      if (s) next.push(s);
    });
    state.stands.forEach(function (s) {
      if (next.indexOf(s) < 0) next.push(s);
    });
    var previous = nextStop();
    state.stands = next;
    state.custom = true;
    normalize();
    var lead = nextStop();
    if (!previous || !lead || keyOf(previous) !== keyOf(lead)) {
      fittedKey = "";
      if (state.navOn) {
        state.nav = null;
        state.navProgress = null;
        state.routedKey = "";
        state.navMiss = false;
      }
    }
    save();
    render();
    refreshRoute();
    if (state.active && state.navOn && lead && (!previous || keyOf(previous) !== keyOf(lead))) {
      speak(CrawlLogic.headingLine(shown(lead), roadSeconds()), { force: true, gesture: true });
    }
  }

  /* While a finger is still down, move the highlighted stop 1 pin.
     The list itself is not rebuilt until the finger lifts. */
  function previewLeadPin() {
    /* A stand from the link stays on the map while the list is dragged. */
    if (viewingStand()) return;
    if (!state.map || !state.markers || !el.order || state.active) return;
    var rows = el.order.children;
    var key = "";
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-visited") === "1") continue;
      key = rows[i].getAttribute("data-key") || "";
      break;
    }
    if (!key || key === previewLead) return;
    var stand = null;
    for (i = 0; i < state.stands.length; i++) if (keyOf(state.stands[i]) === key) stand = state.stands[i];
    if (!stand || !CrawlLogic.located(stand)) return;
    previewLead = key;
    fittedKey = "";
    state.markers.clearLayers();
    L.marker([stand.lat, stand.lng], {
      icon: pinIcon(1, "next", true),
      title: shown(stand),
      zIndexOffset: 400
    }).addTo(state.markers);
    state.map.invalidateSize();
    withQuietMap(function () {
      state.map.setView([stand.lat, stand.lng], 14, { animate: false });
      shiftForCover();
    });
  }

  function focusStand(key) {
    var s = null;
    var i;
    for (i = 0; i < state.stands.length; i++) if (keyOf(state.stands[i]) === key) s = state.stands[i];
    if (!s || !s._marker || !state.map) return;
    state.follow = false;
    state.map.flyTo([s.lat, s.lng], 15, { duration: reduced ? 0 : 0.55, animate: !reduced });
    openStandInfo(s);
  }

  function ensureFix(cb) {
    if (state.user) { cb(state.user); return; }
    if (!navigator.geolocation) { cb(null); return; }
    setStatus("Finding you…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      onPos(pos);
      setStatus("");
      cb(state.user);
    }, function () {
      setStatus("We’ll keep this order.");
      cb(null);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
  }

  function startOver() {
    askConfirm({
      title: "Start over?",
      body: "This clears the tour on this phone.",
      yes: "Start over",
      no: "Keep going"
    }).then(function (ok) {
      if (ok) doStartOver();
    });
  }

  function doStartOver() {
    state.active = false;
    stopWatch();
    state.visited = {};
    state.skipped = {};
    if (arrival) arrival.reset();
    state.custom = false;
    state.stands = state.original.slice();
    state.celebrating = false;
    state.user = null;
    state.heading = null;
    state.legRoute = null;
    state.lastOrigin = null;
    state.routedKey = "";
    fittedKey = "";
    clearYou();
    if (el.dialog && el.dialog.open && el.dialog.close) el.dialog.close();
    setStatus("");
    save();
    render();
    refreshRoute();
    if (state.locating && !geo.denied()) armWatch();
  }

  function recenter() {
    state.follow = true;
    fittedKey = "";
    var next = nextStop();
    if (state.active && state.user && next && CrawlLogic.located(next)) {
      fitIfNew([[state.user.lat, state.user.lng], [next.lat, next.lng]], "recenter-" + Date.now());
    } else if (state.user) {
      fitIfNew([[state.user.lat, state.user.lng]], "recenter-" + Date.now());
    } else {
      var pts = state.stands.filter(CrawlLogic.located).map(function (s) { return [s.lat, s.lng]; });
      fitIfNew(pts, "recenter-" + Date.now());
    }
  }

  function openHash() {
    var s = standFromHash();
    if (!s || !s._marker || !state.map) return;
    if (!state.active) {
      peekDismissed = false;
      holdPeekView(s, true);
      openStandInfo(s);
      return;
    }
    state.follow = false;
    state.map.setView([s.lat, s.lng], 15, { animate: !reduced });
    openStandInfo(s);
  }

  /* ---- sheet ---- */

  function visitedStands() {
    var by = {};
    state.stands.forEach(function (s) { by[keyOf(s)] = s; });
    var out = [];
    var seen = {};
    (state.visitOrder || []).forEach(function (k) {
      var s = by[k];
      if (s && isVis(s) && !seen[k]) { seen[k] = 1; out.push(s); }
    });
    state.stands.forEach(function (s) {
      var k = keyOf(s);
      if (isVis(s) && !seen[k]) { seen[k] = 1; out.push(s); }
    });
    return out;
  }

  function traveledMeters() {
    if (state.milesM >= 40) return state.milesM;
    var stops = visitedStands();
    var total = 0;
    var i;
    for (i = 0; i < stops.length - 1; i++) {
      var leg = state.routeCache && CrawlLogic.cachedLeg
        ? CrawlLogic.cachedLeg(state.routeCache, stops[i], stops[i + 1])
        : null;
      if (leg && isFinite(leg.meters)) total += leg.meters;
    }
    return total || state.milesM || 0;
  }

  function summaryFacts() {
    var stops = visitedStands();
    var names = stops.map(shown);
    var ms = state.startedAt && state.endedAt ? Math.max(0, state.endedAt - state.startedAt) : 0;
    var side = state.start === "east" ? "East" : "West";
    return {
      names: names,
      ms: ms,
      meters: traveledMeters(),
      side: side,
      first: names[0] || shown(state.stands[0]),
      last: names.length ? names[names.length - 1] : "",
      pace: CrawlLogic.crawlPace(names.length, ms),
      finishedAll: complete(),
      rank: CrawlLogic.crawlRank(names.length)
    };
  }

  function fillSummary(on) {
    var box = document.getElementById("crawl-summary");
    if (!box) return;
    box.hidden = !on;
    if (!on) return;
    var facts = summaryFacts();
    var rank = document.getElementById("sum-rank");
    if (rank) {
      rank.textContent = facts.rank;
      rank.hidden = !facts.rank;
    }
    var title = document.getElementById("sum-title");
    if (title) title.textContent = CrawlLogic.summaryHeadline(facts.names.length, facts.finishedAll);
    var stats = document.getElementById("sum-stats");
    if (stats) {
      var bits = [
        ["Time", CrawlLogic.formatCrawlDuration(facts.ms)],
        ["Miles", CrawlLogic.formatCrawlMiles(facts.meters)],
        ["Started", facts.side + " side"]
      ];
      if (facts.names.length) bits.push(["Stamps", String(facts.names.length)]);
      if (facts.first && facts.names.length) bits.push(["First stop", facts.first]);
      if (facts.last && facts.last !== facts.first) bits.push(["Last stop", facts.last]);
      if (facts.pace) bits.push(["Pace", facts.pace]);
      stats.innerHTML = bits.map(function (pair) {
        return "<li><span>" + esc(pair[0]) + "</span><b>" + esc(pair[1]) + "</b></li>";
      }).join("");
    }
    var list = document.getElementById("sum-visited");
    var none = document.getElementById("sum-none");
    var label = document.getElementById("sum-visited-label");
    if (label) label.hidden = !facts.names.length;
    if (list) {
      list.hidden = !facts.names.length;
      list.innerHTML = facts.names.map(function (name) {
        return '<li><span class="sum-check" aria-hidden="true">\u2713</span><span>' + esc(name) + "</span></li>";
      }).join("");
    }
    if (none) none.hidden = !!facts.names.length;
    var lodge = document.getElementById("sum-lodge");
    if (lodge) {
      var open = (CrawlLogic.previewBase && CrawlLogic.previewBase()) ||
        CrawlLogic.standsRevealed({ showStands: state.showStands, revealAt: state.revealAt });
      var promo = open ? String(state.recapPromo || "") : "";
      lodge.hidden = !promo;
      lodge.textContent = promo ? promo + " · Farm stand" : "";
    }
  }

  function render() {
    normalize();
    var next = nextStop();
    var nVis = visitedCount();
    var done = complete();
    var summary = done || state.ended;

    var doneLine = nVis === 0 ? "" : (nVis === 1 ? "1 stamp" : nVis + " stamps");
    if (el.progress) el.progress.textContent = doneLine;
    var dots = document.getElementById("stamp-dots");
    var cardLabel = document.getElementById("stamp-card-label");
    if (dots) {
      var marks = "";
      state.stands.forEach(function (s, i) {
        var cls = isVis(s) ? "is-on" : (isSkipped(s) ? "is-skip" : "");
        var word = isVis(s) ? "Stamped." : (isSkipped(s) ? "Skipped." : "");
        var label = shown(s) + (word ? ". " + word : ".");
        var mini = isVis(s) && window.CrawlLogic && CrawlLogic.stampMarkup
          ? '<span class="stamp-mini" aria-hidden="true">' +
            CrawlLogic.stampMarkup(s, { id: "slot" + i, mini: true }) + "</span>"
          : "";
        var num = isSkipped(s) ? "Skipped" : String(i + 1);
        marks += '<span class="stamp-mark ' + cls + '" role="img" aria-label="' + esc(label) + '">' +
          '<span class="stamp-num" aria-hidden="true">' + esc(num) + "</span>" + mini + "</span>";
      });
      dots.innerHTML = marks;
    }
    if (cardLabel) cardLabel.textContent = done ? "Your passport" : "Collect a stamp at every stop.";

    if (el.idle) {
      if (!state.stands.length) {
        el.idle.textContent = "Refresh the page.";
        show(el.idle, true);
      } else if (done || state.welcomed || nVis > 0) {
        show(el.idle, false);
      } else if (!state.active) {
        var leadAt = state.stands[0] || next;
        var leadName = shown(leadAt);
        el.idle.textContent = leadName
          ? "The tour starts at " + leadName + "."
          : "The tour starts at Mini Barn Market.";
        show(el.idle, true);
      } else {
        show(el.idle, false);
      }
    }

    show(el.leg, !!next && !summary);
    if (next && el.name) {
      el.kicker.textContent = (!state.active && !state.welcomed && nVis === 0) ? "First stop" : "Next stop";
      el.name.textContent = shown(next);
      el.addr.textContent = next.address || "";
      el.hours.textContent = next.hours || "";
      show(el.hours, !!next.hours);
      if (el.nav) el.nav.textContent = "Resume the tour";
      if (state.active) updateLegReadout();
      else if (el.meta) el.meta.textContent = "";
      if (!state.active) show(el.hours, false);
    }
    /* In-app directions, not Apple or Google Maps. The Maps handoff
       stays on the “unavailable” line only. */
    show(el.nav, !!(state.active && next && !state.navOn));
    show(el.stamp, !!(next && !summary));
    if (el.stamp) el.stamp.textContent = "Stamp this stop";
    show(el.skip, !!(state.active && next));
    show(el.note, false);
    if (!state.active && next && next.sells && el.note) {
      el.note.textContent = next.sells;
      show(el.note, true);
    }

    var locked = !tourAllowed && !done && !summary;
    show(el.start, !summary && ((!state.active && !done) || locked));
    if (el.start) {
      el.start.disabled = locked;
      el.start.textContent = locked
        ? "The tour opens Saturday at 9 AM."
        : ((state.welcomed || nVis > 0 || skipCount() > 0) ? "Resume the tour" : "Start the tour");
    }
    /* Phones pin that button to the bottom edge. Drop the class once the
       tour is running, or finished, so the bar is gone and Directions,
       Skip, and End sit in the sheet instead of under it. A locked bar
       stays put, but it cannot start tracking. */
    document.body.classList.toggle("tour-can-start", !summary && ((!state.active && !done) || locked));
    document.body.classList.toggle("tour-is-locked", locked);
    document.body.classList.toggle("tour-done", !!summary);
    document.body.classList.toggle("is-fresh", !state.active && !done && !state.welcomed && nVis === 0 && skipCount() === 0);
    if (summary) setStatus("");
    else if (!state.active && !done && (state.welcomed || nVis > 0)) setStatus(welcomeBack(nVis));
    show(el.end, state.active && !summary);
    var endTourBtn = document.getElementById("btn-end-tour");
    show(endTourBtn, !summary && (state.active || state.welcomed));
    if (el.orderBtn) show(el.orderBtn, !done && unvisited().length > 1);
    var stopsBtn = document.getElementById("btn-stops");
    if (stopsBtn) {
      show(stopsBtn, !summary && !choosingOrder() && state.stands.length > 0);
      stopsBtn.textContent = state.orderOpen ? "Hide stops" : "Stamp stops";
    }
    var fresh = document.getElementById("btn-fresh");
    var back = document.getElementById("btn-back");
    var skippedLeft = skipCount();
    if (back) {
      back.textContent = "Go back to skipped stops";
      /* Skipping the last stop marks the tour ended, and End the tour
         does too. The way back stays on the recap while skips remain. */
      show(back, !!summary && skippedLeft > 0);
    }
    if (fresh) {
      show(fresh, summary);
      fresh.classList.toggle("is-quiet", !!summary);
    }
    var moreBtn = document.getElementById("btn-more");
    if (moreBtn) show(moreBtn, !!state.active && !done);
    var ownBtn = document.getElementById("own-nav");
    if (ownBtn) show(ownBtn, !!(next && CrawlLogic.located(next) && !geo.denied()));
    var share = document.getElementById("btn-share");
    if (share) show(share, !!summary);
    fillSummary(summary);
    var skipNote = document.getElementById("skip-note");
    var skipText = document.getElementById("skip-note-text");
    var skipStill = !!(state.lastSkipped && state.skipped[state.lastSkipped.key] && state.active && !done);
    if (skipNote) {
      skipNote.hidden = !skipStill;
      skipNote.classList.toggle("is-off", !skipStill);
    }
    if (skipText && skipStill) skipText.textContent = "Skipped " + state.lastSkipped.name + ".";

    if (el.order) {
      /* Rebuilding the rows must not snap the list back to Mini Barn
         Market. Keep the place the visitor had scrolled to. */
      var keptScroll = el.order.scrollTop;
      el.order.innerHTML = state.stands.map(function (s, i) {
        var key = keyOf(s);
        var vis = isVis(s);
        var isNext = next && keyOf(next) === key;
        var cls = (vis ? "is-visited" : "") + (isNext ? " is-next" : "");
        var skipped = isSkipped(s);
        var label = shown(s) + (vis
          ? ". Stamped."
          : skipped
            ? ". Skipped."
            : ". Drag the handle to move it. Alt and the arrow keys move it.");
        var side = '<button type="button" class="ord-stamp' + (vis ? " is-on" : "") +
          '" data-stamp="' + esc(key) + '" aria-pressed="' + (vis ? "true" : "false") +
          '" aria-label="' + (vis ? "Remove stamp from " : "Stamp ") + esc(shown(s)) + '">' +
          (vis ? "Stamped" : "Stamp") + "</button>" +
          (skipped && !vis
            ? '<button type="button" class="undo-skip" data-key="' + esc(key) + '">Undo skip</button>'
            : "");
        var handle = (vis || skipped)
          ? ""
          : '<button type="button" class="drag-handle" aria-label="Drag to move"></button>';
        var num = vis
          ? '<span class="ord-num ord-check" aria-hidden="true">\u2713</span>'
          : '<span class="ord-num">' + (i + 1) + "</span>";
        return '<li class="' + cls + '" tabindex="0" data-key="' + esc(key) + '" data-visited="' + (vis || skipped ? "1" : "0") + '" aria-label="' + esc(label) + '">' +
          num +
          '<span class="ord-text"><span class="ord-name">' + esc(shown(s)) +
            (isHq(s) ? ' <span class="hq-chip">Crawl HQ</span>' : "") + "</span>" +
            (s.address ? '<span class="ord-addr">' + esc(s.address) + "</span>" : "") +
          "</span>" + side + handle + "</li>";
      }).join("");
      if (keptScroll) {
        var maxScroll = Math.max(0, el.order.scrollHeight - el.order.clientHeight);
        el.order.scrollTop = keptScroll > maxScroll ? maxScroll : keptScroll;
      }
    }

    var toggle = document.getElementById("start-toggle");
    var ask = document.getElementById("start-ask");
    var help = document.getElementById("start-help");
    var choosing = !state.active && !done && !state.welcomed;
    document.body.classList.toggle("is-choosing", choosing);
    if (ask) ask.hidden = !choosing;
    if (help) {
      help.hidden = !choosing;
      if (choosing) {
        help.textContent = locked
          ? "Tap Stamp to mark a stop. Keep this order, or drag a stop to move it."
          : "Tap Stamp to mark a stop. Keep this order, or drag a stop to move it. Then tap Start the tour.";
      }
    }
    var orderPanel = document.getElementById("order-panel");
    if (orderPanel) orderPanel.hidden = summary ? true : (choosing ? false : !state.orderOpen);
    if (toggle) {
      var canonical = (state.routes[state.start] || [])[0];
      toggle.hidden = !choosing;
      var progress = state.active ? CrawlLogic.tourProgressLine({
        active: state.active,
        done: done,
        stamped: nVis,
        skipped: skipCount(),
        visited: nVis,
        custom: state.custom,
        startName: shown(canonical),
        nextName: shown(next)
      }) : "";
      if (state.active && !done && state.user && next) {
        var away = legFigures();
        if (away) progress = progress + " \u00b7 " + CrawlLogic.formatMiles(away.meters);
      }
      var westName = shown((state.routes.west || [])[0]) || "Mini Barn Market";
      var eastName = shown((state.routes.east || [])[0]) || "Amor Mi Vida Farm";
      toggle.innerHTML = CrawlLogic.startToggleHtml(
        [
          { id: "west", label: "West side: " + westName },
          { id: "east", label: "East side: " + eastName }
        ],
        state.start,
        progress
      );
    }
    var peek = viewingStand();
    if (!state.active && !(peek && !peekDismissed)) hidePinCard();
    paintPaused(summary ? "" : (geo.denied() ? "denied" : geo.banner(Date.now(), state.active && !done)));

    renderMarkers();
    if (peek && !peekDismissed) openStandInfo(peek);
    renderNav();
    settleOrderScroll();
  }

  function beginTour() {
    var firstWords = !state.welcomed && visitedCount() === 0 && skipCount() === 0;
    state.navOn = true;
    drawUser();
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    state.navMiss = false;
    state.welcomed = true;
    if (!state.startedAt) state.startedAt = Date.now();
    state.ended = false;
    state.endedAt = 0;
    state.follow = true;
    setStatus("");
    var next = nextStop();
    var saved = state.routeCache && next && state.user
      ? CrawlLogic.savedLegFromUser(state.routeCache, state.user, state.stands, next)
      : null;
    var meters = saved ? saved.meters : roadMeters();
    var seconds = saved ? saved.seconds : roadSeconds();
    var line = firstWords
      ? CrawlLogic.welcomeLine(shown(next), meters)
      : CrawlLogic.headingLine(shown(next), seconds);
    if (!firstWords) state.skipDepart = true;
    speak(line, { force: true, gesture: true });
    closeMore();
    startWatch();
    pinTourSheetTop();
    if (state.map) {
      setTimeout(function () {
        if (!state.map) return;
        state.map.invalidateSize();
        followDriver();
      }, 80);
    }
  }

  function replayVoice() {
    var box = speaker();
    if (!box || !box.pending || !box.pending()) return false;
    state.voiceBlocked = false;
    hideVoiceNudge();
    box.retry();
    return true;
  }

  function voiceTap() {
    state.voiceOn = true;
    if (replayVoice()) {
      save();
      renderNav();
      return;
    }
    var next = nextStop();
    var meters = (state.user && next && CrawlLogic.located(next)) ? CrawlLogic.haversine(state.user, next) : null;
    var line;
    if (!state.welcomed && visitedCount() === 0 && skipCount() === 0) line = CrawlLogic.welcomeLine(shown(next), roadMeters());
    else if (!next) line = CrawlLogic.stampSpeech("", null);
    else {
      var dist = CrawlLogic.spokenDistance(meters);
      line = dist
        ? "Voice on. Next up is " + shown(next) + ", about " + dist + " away."
        : "Voice on. Next up is " + shown(next) + ".";
    }
    speak(line, { force: true, gesture: true });
    save();
    renderNav();
  }

  function endNav() {
    state.navOn = false;
    state.rerouting = false;
    state.nav = null;
    state.navProgress = null;
    state.routedKey = "";
    state.navMiss = false;
    cancelSpeech();
    setStatus("Directions ended.");
    var recenterBtn = document.getElementById("recenter");
    if (recenterBtn) { recenterBtn.hidden = true; recenterBtn.classList.add("is-off"); }
    save();
    render();
    refreshRoute();
    fitYouAndNext();
  }

  function fitYouAndNext() {
    var next = nextStop();
    if (!state.map || !next || !CrawlLogic.located(next)) return;
    var pts = [[next.lat, next.lng]];
    if (state.user && CrawlLogic.located(state.user)) pts.push([state.user.lat, state.user.lng]);
    fittedKey = "you-next";
    lastFit = pts;
    if (pts.length === 1) state.map.setView(pts[0], 14, { animate: false });
    else state.map.fitBounds(pts, { padding: [48, 48], maxZoom: 15, animate: false });
  }

  function toggleVoice() {
    state.voiceOn = state.voiceOn === false;
    if (state.voiceOn) voiceTap();
    else {
      state.voiceBlocked = false;
      if (state.speaker && state.speaker.clearPending) state.speaker.clearPending();
      cancelSpeech();
      hideVoiceNudge();
      save();
      renderNav();
    }
  }

  function bind() {
    var pinX = document.getElementById("pin-card-x");
    if (pinX) pinX.addEventListener("click", dismissPinCard);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") dismissPinCard();
    });
    var phoneQuery = window.matchMedia("(max-width: 63.99rem)");
    if (phoneQuery.addEventListener) {
      phoneQuery.addEventListener("change", function () {
        hidePinCard();
        renderMarkers();
        var peek = viewingStand();
        if (peek && !peekDismissed) openStandInfo(peek);
      });
    }
    window.addEventListener("hashchange", function () {
      peekDismissed = false;
      fittedKey = "";
      render();
      refreshRoute();
    });
    var toggle = document.getElementById("start-toggle");
    if (toggle) toggle.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest("[data-start]") : null;
      if (!btn) return;
      applyStart(btn.getAttribute("data-start"));
    });
    var paused = document.getElementById("loc-paused");
    if (paused) paused.addEventListener("click", function () {
      geo.allow();
      if (!state.active) return;
      foregroundAt = 0;
      restartWatch();
    });
    document.addEventListener("pointerdown", function (e) {
      if (!state.voiceBlocked || state.voiceOn === false) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest("#nav-voice") || t.closest("#voice-tap") || t.closest("#btn-start") || t.closest("#leg-nav")) return;
      replayVoice();
    }, true);
    if (el.start) el.start.addEventListener("click", function () {
      unlockVoice();
      beginTour();
    });
    if (el.nav) el.nav.addEventListener("click", beginTour);
    document.addEventListener("click", function (e) {
      var t = e.target;
      var closest = t.closest ? t.closest.bind(t) : function () { return null; };
      var again = closest(".pop-restart");
      if (again) { e.preventDefault(); beginTour(); return; }
      var go = closest(".pop-gonext");
      if (go) { e.preventDefault(); goHereNext(go.getAttribute("data-key")); return; }
      var own = closest(".own-nav");
      if (own) {
        e.preventDefault();
        var key = own.getAttribute("data-key");
        var stand = nextStop();
        if (key) {
          var i;
          for (i = 0; i < state.stands.length; i++) {
            if (keyOf(state.stands[i]) === key) stand = state.stands[i];
          }
        }
        openMapPicker(stand);
        return;
      }
      var stampBtn = closest("[data-stamp]");
      if (stampBtn) { e.preventDefault(); togglePassportStamp(stampBtn.getAttribute("data-stamp")); return; }
      var undo = closest(".undo-skip");
      if (undo) { e.preventDefault(); undoSkip(undo.getAttribute("data-key")); return; }
      var reset = closest("[data-reset]");
      if (reset) {
        var which = reset.getAttribute("data-reset");
        askConfirm({
          title: "Change the start?",
          body: "This replaces your order.",
          yes: "Change the start",
          no: "Keep this order"
        }).then(function (ok) {
          if (ok) applyStart(which);
        });
      }
    });
    var navVoice = document.getElementById("nav-voice");
    var navEnd = document.getElementById("nav-end");
    var navResume = document.getElementById("nav-resume");
    if (navVoice) navVoice.addEventListener("click", toggleVoice);
    var voiceTapBtn = document.getElementById("voice-tap");
    if (voiceTapBtn) voiceTapBtn.addEventListener("click", voiceTap);
    if (navEnd) navEnd.addEventListener("click", endTour);
    if (navResume) navResume.addEventListener("click", beginTour);
    if (el.end) el.end.addEventListener("click", endTour);
    var endTourBtn = document.getElementById("btn-end-tour");
    if (endTourBtn) endTourBtn.addEventListener("click", askEndTour);
    var emailBtn = document.getElementById("btn-email");
    if (emailBtn) emailBtn.addEventListener("click", emailRecap);
    var recapMail = document.getElementById("recap-mail");
    if (recapMail) recapMail.addEventListener("submit", sendRecap);
    var copyBtn = document.getElementById("btn-copy");
    if (copyBtn) copyBtn.addEventListener("click", copyRecap);
    var fresh = document.getElementById("btn-fresh");
    if (fresh) fresh.addEventListener("click", startFresh);
    var back = document.getElementById("btn-back");
    if (back) back.addEventListener("click", returnToSkipped);
    var mapsX = document.getElementById("maps-pick-x");
    var mapsPick = document.getElementById("maps-pick");
    if (mapsX && mapsPick) mapsX.addEventListener("click", function () {
      if (mapsPick.close) mapsPick.close();
      else mapsPick.removeAttribute("open");
    });
    var more = document.getElementById("btn-more");
    if (more) more.addEventListener("click", function () {
      var panel = document.getElementById("more-panel");
      if (!panel) return;
      panel.hidden = !panel.hidden;
    });
    var recenter = document.getElementById("recenter");
    if (recenter) recenter.addEventListener("click", function () {
      state.follow = true;
      recenter.hidden = true;
      recenter.classList.add("is-off");
      followDriver();
    });
    if (el.stamp) el.stamp.addEventListener("click", function () {
      var next = nextStop();
      if (next) markPassportStamp(next);
    });
    var stopsBtn = document.getElementById("btn-stops");
    if (stopsBtn) stopsBtn.addEventListener("click", function () {
      state.orderOpen = !state.orderOpen;
      render();
      if (state.orderOpen && el.order) {
        try { el.order.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" }); } catch (e) {}
      }
    });
    if (el.skip) el.skip.addEventListener("click", skipStop);
    var skipUndo = document.getElementById("skip-undo");
    if (skipUndo) skipUndo.addEventListener("click", function () {
      if (state.lastSkipped) undoSkip(state.lastSkipped.key);
    });
    var shareBtn = document.getElementById("btn-share");
    if (shareBtn) shareBtn.addEventListener("click", sharePassport);
    var hereBtn = document.getElementById("here-btn");
    if (hereBtn) hereBtn.addEventListener("click", function () {
      var next = nextStop();
      if (next) markPassportStamp(next);
    });
    if (el.orderBtn) el.orderBtn.addEventListener("click", function () {
      state.orderOpen = !state.orderOpen;
      render();
      if (state.orderOpen && el.order) {
        try { el.order.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" }); } catch (e) {}
      }
    });
    if (el.celNext) el.celNext.addEventListener("click", closeCelebrate);
    if (el.dialog) el.dialog.addEventListener("close", onCelebrateClosed);

    if (el.order) {
      el.order.addEventListener("click", function (e) {
        if (suppressClick) { suppressClick = false; return; }
        var li = e.target.closest ? e.target.closest("li") : null;
        if (!li || (e.target.closest && e.target.closest("button, a"))) return;
        if (!state.active) return;
        focusStand(li.getAttribute("data-key"));
      });
      el.order.addEventListener("keydown", function (e) {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        var li = e.target.closest ? e.target.closest("li") : null;
        if (!li || li.getAttribute("data-visited") === "1") return;
        e.preventDefault();
        var key = li.getAttribute("data-key");
        moveKey(key, e.key === "ArrowUp" ? -1 : 1);
        focusRow(key);
      });
      el.order.addEventListener("pointerdown", onOrderPointerDown);
      el.order.addEventListener("contextmenu", function (e) {
        if (drag) e.preventDefault();
      });
    }

    document.addEventListener("pointermove", onOrderPointerMove);
    document.addEventListener("pointerup", onOrderPointerUp);
    if (el.order) el.order.addEventListener("scroll", function () {
      onOrderScroll();
      markOrderScroll();
    }, { passive: true });
    document.addEventListener("pointercancel", onOrderPointerUp);

    document.addEventListener("touchmove", function (e) {
      if (drag && drag.lifted && e.cancelable) e.preventDefault();
    }, { passive: false });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") onForeground();
    });
    window.addEventListener("pageshow", function () { onForeground(); });
    window.addEventListener("focus", function () { onForeground(); });
  }

  /* Press-and-hold, then drag. Touch waits ~360ms so a scroll still works.
     A mouse can drag as soon as it moves. The page does not scroll underneath
     a lifted card; we scroll it ourselves when the finger nears the edge. */
  function onOrderPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var handle = e.target.closest && e.target.closest(".drag-handle");
    if (!handle && e.target.closest && e.target.closest("button, a")) return;
    var row = e.target.closest ? e.target.closest("#tour-order li") : null;
    if (!row || row.getAttribute("data-visited") === "1") return;
    if (drag && drag.lifted) return;
    var rect = row.getBoundingClientRect();
    drag = {
      pointer: e.pointerId,
      pointerType: e.pointerType || "mouse",
      row: row,
      x: e.clientX,
      y: e.clientY,
      yNow: e.clientY,
      xNow: e.clientX,
      offsetY: e.clientY - rect.top,
      currentDY: 0,
      lifted: false,
      moved: false,
      fromHandle: !!handle,
      timer: handle ? null : setTimeout(liftRow, HOLD_MS)
    };
    if (handle && e.cancelable) e.preventDefault();
  }

  function dist2(e) {
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    return dx * dx + dy * dy;
  }

  function liftRow() {
    if (!drag || drag.lifted) return;
    if (drag.timer) { clearTimeout(drag.timer); drag.timer = null; }
    drag.lifted = true;
    drag.scrollHold = el.order ? el.order.scrollTop : 0;
    drag.row.classList.add("is-lifted");
    document.documentElement.classList.add("is-reordering");
    previewLead = "";
    try {
      if (document.documentElement.setPointerCapture) document.documentElement.setPointerCapture(drag.pointer);
    } catch (err) {}
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (err2) {}
    stickRow();
    autoScrollStart();
  }

  function cancelHold() {
    if (!drag || drag.lifted) return;
    if (drag.timer) clearTimeout(drag.timer);
    drag = null;
  }

  function positions() {
    var rows = el.order.children;
    var out = [];
    var i;
    for (i = 0; i < rows.length; i++) out.push({ el: rows[i], top: rows[i].getBoundingClientRect().top });
    return out;
  }

  function flipRows(prev) {
    /* While the finger is down, rows must stay where the layout puts
       them. A slide makes the row under the finger one slot off. */
    if (reduced || (drag && drag.lifted)) return;
    var i;
    for (i = 0; i < prev.length; i++) {
      var node = prev[i].el;
      if (!node || node.classList.contains("is-lifted")) continue;
      var dy = prev[i].top - node.getBoundingClientRect().top;
      if (!dy) continue;
      node.style.transition = "none";
      node.style.transform = "translateY(" + dy + "px)";
      node.getBoundingClientRect();
      node.style.transition = "transform .2s ease";
      node.style.transform = "";
    }
  }

  function renumberRows() {
    if (!el.order) return;
    var rows = el.order.children;
    var seen = false;
    var i;
    for (i = 0; i < rows.length; i++) {
      var num = rows[i].querySelector(".ord-num");
      if (num) num.textContent = String(i + 1);
      var vis = rows[i].getAttribute("data-visited") === "1";
      var isNext = !vis && !seen;
      if (!vis) seen = true;
      rows[i].classList.toggle("is-next", isNext);
    }
  }

  function stickRow() {
    if (!drag || !drag.lifted) return;
    var rect = drag.row.getBoundingClientRect();
    var layoutTop = rect.top - (drag.currentDY || 0);
    var dy = drag.yNow - drag.offsetY - layoutTop;
    drag.currentDY = dy;
    drag.row.style.transform = "translateY(" + dy.toFixed(1) + "px) scale(1.03)";
  }

  function orderScrollMax(list) {
    return Math.max(0, list.scrollHeight - list.clientHeight);
  }

  function setOrderScroll(list, top) {
    var max = orderScrollMax(list);
    if (top < 0) top = 0;
    if (top > max) top = max;
    if (Math.abs(list.scrollTop - top) < 1) return false;
    drag.scrollFixing = true;
    drag.scrollHold = top;
    list.scrollTop = top;
    drag.scrollHold = list.scrollTop;
    drag.scrollFixing = false;
    return true;
  }

  /* The finger lands on the row it is over. The top half of a row means
     "before it", the bottom half means "after it". */
  function placeRow(x, y) {
    if (!drag || !drag.lifted || !el.order) return;
    drag.xNow = x;
    drag.yNow = y;
    var list = el.order;
    var rows = list.children;
    var others = [];
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i] === drag.row) continue;
      if (rows[i].getAttribute("data-visited") === "1") continue;
      others.push(rows[i]);
    }
    if (!others.length) { stickRow(); return; }
    var listRect = list.getBoundingClientRect();
    if (y < listRect.top || y >= listRect.bottom) { stickRow(); return; }
    var hit = null;
    var hitRect = null;
    for (i = 0; i < others.length; i++) {
      var r = others[i].getBoundingClientRect();
      if (r.bottom <= listRect.top + 1 || r.top >= listRect.bottom - 1) continue;
      if (y >= r.top && y < r.bottom) { hit = others[i]; hitRect = r; break; }
    }
    if (!hit) { stickRow(); return; }
    var placeBefore = y < (hitRect.top + hitRect.bottom) / 2;
    if (placeBefore && drag.row.nextSibling === hit) { stickRow(); return; }
    if (!placeBefore && hit.nextSibling === drag.row) { stickRow(); return; }
    var heldScroll = list.scrollTop;
    var before = orderSig();
    var prev = positions();
    list.insertBefore(drag.row, placeBefore ? hit : hit.nextSibling);
    var max = orderScrollMax(list);
    if (heldScroll > max) heldScroll = max;
    if (heldScroll < 0) heldScroll = 0;
    if (list.scrollTop !== heldScroll) list.scrollTop = heldScroll;
    drag.scrollHold = list.scrollTop;
    if (orderSig() !== before) {
      renumberRows();
      flipRows(prev);
      drag.moved = true;
      previewLeadPin();
    }
    stickRow();
  }

  function orderSig() {
    var rows = el.order.children;
    var s = "";
    var i;
    for (i = 0; i < rows.length; i++) s += rows[i].getAttribute("data-key") + "\n";
    return s;
  }

  /* The order list is only as tall as the screen leaves it. Show that
     more stops sit below, until the last row is in view. */
  function markOrderScroll() {
    var list = el.order;
    var hint = document.getElementById("order-more");
    if (!list) return;
    var more = list.scrollHeight > list.clientHeight + 8;
    var atEnd = !more || (list.scrollTop + list.clientHeight >= list.scrollHeight - 8);
    var show = more && !atEnd;
    list.classList.toggle("can-scroll", show);
    if (hint) hint.hidden = !show;
  }

  function settleOrderScroll() {
    markOrderScroll();
    requestAnimationFrame(markOrderScroll);
  }

  function autoScrollStart() {
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    function frame() {
      if (!drag || !drag.lifted) { scrollRaf = 0; return; }
      var y = drag.yNow;
      var list = el.order;
      var rect = list ? list.getBoundingClientRect() : null;
      var edge = rect ? Math.min(72, Math.max(52, rect.height * 0.28)) : 52;
      var maxStep = 11;
      var dy = 0;
      if (rect && rect.height > edge * 2) {
        if (y < rect.top + edge) dy = -Math.max(4, Math.ceil((rect.top + edge - y) / edge * maxStep));
        else if (y > rect.bottom - edge) dy = Math.max(4, Math.ceil((y - (rect.bottom - edge)) / edge * maxStep));
      }
      if (dy && list && list.scrollHeight > list.clientHeight + 4) {
        if (setOrderScroll(list, list.scrollTop + dy)) placeRow(drag.xNow, drag.yNow);
      }
      scrollRaf = requestAnimationFrame(frame);
    }
    scrollRaf = requestAnimationFrame(frame);
  }

  /* The list scrolls itself by about one row when a card moves upward.
     That puts the finger over the card that just slipped. Undo it. */
  function onOrderScroll() {
    if (!drag || !drag.lifted || drag.scrollHold == null || !el.order || drag.scrollFixing) return;
    if (Math.abs(el.order.scrollTop - drag.scrollHold) <= 1) return;
    drag.scrollFixing = true;
    el.order.scrollTop = drag.scrollHold;
    drag.scrollFixing = false;
  }

  function onOrderPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.lifted) {
      if (drag.pointerType === "mouse" || drag.fromHandle) {
        if (dist2(e) > 25) liftRow();
      } else if (dist2(e) > 144) {
        cancelHold();
        return;
      }
      if (!drag || !drag.lifted) return;
    }
    if (e.cancelable) e.preventDefault();
    placeRow(e.clientX, e.clientY);
  }

  function finishDrag() {
    if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
    document.documentElement.classList.remove("is-reordering");
    var info = drag;
    drag = null;
    if (!info) return;
    if (info.timer) clearTimeout(info.timer);
    var row = info.row;
    if (!info.lifted) return;
    suppressClick = true;
    row.classList.remove("is-lifted");
    row.style.transform = "";
    if (info.moved) commitDomOrder();
    setTimeout(function () { suppressClick = false; }, 280);
  }

  function onOrderPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    finishDrag();
  }

  function focusRow(key) {
    if (!el.order) return;
    var rows = el.order.querySelectorAll("li");
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-key") === key) { rows[i].focus(); return; }
    }
  }

  function boot(pack) {
    state.placeholder = pack.placeholder;
    state.missing = pack.missing || [];
    var westList = (pack.orders && pack.orders.west) || pack.route || pack.matched || [];
    var eastList = (pack.orders && pack.orders.east) || westList.slice().reverse();
    state.routes = { west: westList.slice(), east: eastList.slice() };
    state.routeChoices = pack.routeChoices || [
      { id: "west", label: "West start" },
      { id: "east", label: "East start" }
    ];
    var raw = loadSaved();
    var resumed = CrawlLogic.resumeTour(raw, state.routes.west, state.routes.east);
    state.start = resumed.start;
    state.custom = resumed.custom;
    state.original = state.routes[resumed.start].slice();
    state.stands = resumed.order.slice();
    state.visited = resumed.visited;
    state.skipped = {};
    ((raw && raw.skipped) || []).forEach(function (k) { state.skipped[String(k)] = true; });
    if (arrival) {
      arrival.reset();
      Object.keys(state.visited || {}).forEach(function (k) {
        if (state.visited[k]) arrival.markArrived(k);
      });
    }
    state.firstStop = pack.firstStop || "mini-barn-market";
    state.startedAt = raw && raw.startedAt || 0;
    state.endedAt = raw && raw.endedAt || 0;
    state.milesM = raw && raw.milesM || 0;
    state.visitOrder = (raw && raw.visitOrder) || [];
    state.ended = !!(raw && raw.ended);
    state.revealAt = pack.revealAt || "";
    state.showStands = pack.showStands === true;
    state.lineup = pack.lineup || [];
    state.recapPromo = pack.recapPromo || "";
    state.active = !!(tourAllowed && resumed.started && !complete() && !state.ended);
    if (!state.placeholder) {
      Array.prototype.forEach.call(document.querySelectorAll("[data-ph]"), function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
    }
    if (el.missing && state.missing.length) {
      el.missing.hidden = false;
      el.missing.textContent = "Not on the map yet: " +
        state.missing.map(function (m) { return m && m.name ? m.name : String(m); }).join(", ") + ".";
    }
    normalize();
    if (state.active && complete()) state.active = false;
    var prefs = CrawlLogic.navPrefs(raw);
    state.voiceOn = prefs.voice;
    state.navOn = !!(state.active && prefs.nav);
    state.welcomed = !!(raw && raw.welcomed);
    initMap();
    bind();
    ensureRouteCache();
    render();
    refreshRoute();
    openHash();
    if (tourAllowed && !complete()) state.locating = true;
    if (state.active) startWatch();
    else if (state.locating) armWatch();
    if (state.active && state.voiceOn !== false) showVoiceNudge();
    warmVoice();
    /* ?start=1 comes from the big button. Begin at once so they are not
       asked to tap Start a second time. */
    if (tourAllowed && /[?&]start=1(?:&|$)/.test(location.search)) {
      if (!complete()) beginTour();
      try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) { /* keep the query */ }
    }
  }

  function fail() {
    grab();
    if (el.progress) el.progress.textContent = "";
    if (el.idle) el.idle.textContent = "Refresh the page.";
  }

  function loadVoiceCatalog() {
    if (state.voiceCatalogPromise) return state.voiceCatalogPromise;
    var catalogUrl = "/data/nav-voice.json";
    try {
      if (CrawlLogic.lineupQuery) catalogUrl += CrawlLogic.lineupQuery() || "";
    } catch (e) {}
    state.voiceCatalogPromise = fetch(catalogUrl).then(function (r) {
      if (!r.ok) throw new Error("voice");
      return r.json();
    }).then(function (data) {
      state.voiceCatalog = data || {};
      return state.voiceCatalog;
    }).catch(function () {
      state.voiceCatalog = { clips: {} };
      return state.voiceCatalog;
    });
    return state.voiceCatalogPromise;
  }

  grab();
  if (el.progress) el.progress.textContent = "Loading…";
  Promise.all([CrawlData.loadCrawl(), loadVoiceCatalog()]).then(function (pair) {
    var pack = pair[0];
    var base = CrawlLogic.previewBase();
    var revealed = !!(base || CrawlLogic.standsRevealed(pack));
    tourAllowed = !!(base || CrawlLogic.tourUnlocked(pack));
    if (!revealed) {
      location.replace("/crawl2026");
      return;
    }
    if (base) {
      Array.prototype.forEach.call(document.querySelectorAll('a[href="/crawl2026"], a[href="/crawl2026/"]'), function (a) {
        a.setAttribute("href", base + "/");
      });
    }
    boot(pack);
  }).catch(fail);
})();
