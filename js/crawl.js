/* Landing page for /crawl2026. Fills the stand cards and the date line
 * from data/crawl2026.json plus the same stand feed the map uses.
 * The tour itself is /crawl2026/map (js/crawl-tour.js).
 */
(function () {
  var previewNow = window.CrawlLogic && CrawlLogic.previewBase ? CrawlLogic.previewBase() : "";
  var tourNow = document.getElementById("tour-link");
  if (tourNow && previewNow) tourNow.href = previewNow + "/map/?start=1";

  var list = document.getElementById("crawl-stands");
  if (!list || !window.CrawlLogic || !window.CrawlData) return;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function linkLabel(url) {
    if (/instagram\.com/i.test(url)) return "Instagram";
    if (/facebook\.com/i.test(url)) return "Facebook";
    return "Website";
  }

  function fillFact(id, value, empty) {
    var el = document.getElementById(id);
    if (el && value) el.textContent = value;
    else if (el && empty) el.textContent = empty;
  }

  function standsOpen(pack) {
    return !!(CrawlLogic.previewBase() || CrawlLogic.standsRevealed(pack));
  }

  function tourOpen(pack) {
    return !!(CrawlLogic.previewBase() || CrawlLogic.tourUnlocked(pack));
  }

  var toggleBound = false;
  var LEDE_OPEN = "The Ramona Farm Stand Christmas Crawl is Saturday and Sunday, December 19 and 20, from 9 AM to 5 PM. Visit Ramona’s participating farm stands, all decorated for the holidays and stocked with local goodies. ";

  function readTour() {
    try {
      var raw = localStorage.getItem(CrawlLogic.TOUR_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      if (!saved || saved.v !== 2) return null;
      return saved;
    } catch (e) { return null; }
  }

  function writeTour(patch) {
    try {
      localStorage.setItem(CrawlLogic.TOUR_KEY, JSON.stringify(CrawlLogic.mergeTourSave(readTour(), patch)));
    } catch (e) {}
  }

  function standLabel(s) {
    return s ? (s.crawlName || s.name || "") : "";
  }

  function renderLineup(pack) {
    var west = (pack.orders && pack.orders.west) || pack.matched || [];
    var east = (pack.orders && pack.orders.east) || west.slice().reverse();
    var choice = CrawlLogic.orderForVisit(readTour(), west, east);
    var choices = [
      { id: "west", label: "West side" },
      { id: "east", label: "East side" }
    ];
    var canonical = (choice.start === "east" ? east : west)[0];
    var savedTour = readTour();
    var resumed = CrawlLogic.resumeTour(savedTour, west, east);
    var seen = 0;
    var upcoming = null;
    var si;
    for (si = 0; si < resumed.order.length; si++) {
      if (resumed.visited[CrawlLogic.standKey(resumed.order[si])]) seen++;
      else if (!upcoming) upcoming = resumed.order[si];
    }
    var box = document.getElementById("start-toggle");
    if (box) {
      box.hidden = false;
      box.innerHTML = CrawlLogic.startToggleHtml(
        choices,
        choice.start,
        CrawlLogic.tourProgressLine({
          active: !!(savedTour && savedTour.started),
          done: resumed.order.length > 0 && seen === resumed.order.length,
          visited: seen,
          custom: choice.custom,
          startName: standLabel(canonical),
          nextName: standLabel(upcoming)
        })
      );
    }
    if (box && !toggleBound) {
      toggleBound = true;
      box.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-start]") : null;
        if (!btn) return;
        var which = btn.getAttribute("data-start") === "east" ? "east" : "west";
        var route = which === "east" ? east : west;
        writeTour({
          start: which,
          custom: false,
          order: route.map(function (s) { return CrawlLogic.standKey(s); })
        });
        renderLineup(pack);
      });
    }
    if (list && !list.getAttribute("data-stamp-bound")) {
      list.setAttribute("data-stamp-bound", "1");
      list.addEventListener("click", function (e) {
        var btn = e.target.closest ? e.target.closest("[data-stamp]") : null;
        if (!btn) return;
        var key = btn.getAttribute("data-stamp");
        var saved = readTour() || {};
        var on = !(saved.visited || []).some(function (k) { return String(k) === key; });
        var next = CrawlLogic.toggleSavedVisit(saved, key, on);
        writeTour({
          visited: next.visited,
          visitOrder: next.visitOrder,
          skipped: next.skipped
        });
        renderLineup(pack);
      });
    }

    var lede = document.getElementById("crawl-lede");
    if (lede && !lede.getAttribute("data-set")) {
      lede.textContent = LEDE_OPEN;
      lede.setAttribute("data-set", "1");
    }
    var goNote = document.querySelector(".tour-go-note");
    if (goNote) goNote.hidden = true;

    var ordered = choice.order;
    var total = ordered.length + pack.missing.length;

    function card(s, i, unmatched) {
      var name = unmatched ? (s.name || String(s)) : (s.crawlName || s.name);
      var key = unmatched ? "" : CrawlLogic.standKey(s);
      var stamped = !!(key && resumed.visited[key]);
      var bits = ['<li class="crawl-card' + (unmatched ? " crawl-unmatched" : "") + (stamped ? " is-stamped" : "") + '">',
        '<span class="crawl-num">' + (stamped ? "\u2713" : (i + 1)) + "</span>",
        "<h3>" + esc(name) +
          (!unmatched && CrawlLogic.isFirstStop(s, pack.firstStop) ? ' <span class="hq-chip">Crawl HQ</span>' : "") + "</h3>"];
      if (!unmatched) {
        bits.push('<button type="button" class="crawl-stamp' + (stamped ? " is-on" : "") +
          '" data-stamp="' + esc(key) + '" aria-pressed="' + (stamped ? "true" : "false") + '">' +
          (stamped ? "Stamped" : "Stamp") + "</button>");
      }
      if (!unmatched && s.hours) bits.push('<p class="crawl-hours">' + esc(s.hours) + "</p>");
      if (!unmatched && s.address) bits.push('<p class="crawl-addr">' + esc(s.address) + "</p>");
      if (!unmatched && s.sells) bits.push('<p class="crawl-sells">' + esc(s.sells) + "</p>");
      if (unmatched) bits.push('<p class="crawl-addr">Not on the map yet.</p>');
      var links = [];
      function add(href, label) {
        var u = CrawlLogic.safeUrl(href);
        if (!u) return;
        if (links.some(function (x) { return x.u === u; })) return;
        links.push({ u: u, label: label });
      }
      if (!unmatched && CrawlLogic.located(s)) {
        bits.push('<p class="crawl-links">');
        var mapBase = (CrawlLogic.previewBase() || "/crawl2026") + "/map";
        bits.push('<a href="' + mapBase + '#' + esc(CrawlLogic.slugify(s.name)) + '">Show on the map</a>');
      } else {
        bits.push('<p class="crawl-links">');
      }
      var ig = unmatched ? (s.instagram || "") : (s.crawlInstagram || "");
      if (ig) add("https://www.instagram.com/" + String(ig).replace(/^@/, "") + "/", "Instagram");
      else if (!unmatched) add(s.instagram, "Instagram");
      if (!unmatched) {
        add(s.url, linkLabel(s.url || ""));
        add(s.facebook, "Facebook");
      }
      links.forEach(function (l) {
        bits.push('<a href="' + esc(l.u) + '" target="_blank" rel="noopener">' + esc(l.label) + "</a>");
      });
      if (!unmatched) {
        var tel = CrawlLogic.telHref(s.phone);
        if (tel) bits.push('<a href="' + esc(tel) + '">Call</a>');
      }
      bits.push("</p></li>");
      return bits.join("");
    }

    if (!total) {
      list.innerHTML = '<li class="crawl-empty">Refresh the page.</li>';
    } else {
      list.innerHTML = ordered.map(function (s, i) { return card(s, i, false); }).join("") +
        pack.missing.map(function (m, i) {
          var item = m && typeof m === "object" ? m : { name: String(m) };
          return card(item, ordered.length + i, true);
        }).join("");
    }

    var miss = document.getElementById("crawl-missing");
    if (miss) miss.hidden = true;
  }

  function show(pack) {
    fillFact("tbd-date", pack.date, "Coming soon");
    fillFact("tbd-time", pack.time, "Coming soon");
    fillFact("tbd-prizes", pack.prizes, "");

    var open = standsOpen(pack);
    var soon = document.getElementById("crawl-soon");
    if (soon) soon.hidden = open;
    if (!open) {
      var soonLine = document.getElementById("crawl-soon-line");
      if (soonLine) soonLine.textContent = CrawlLogic.standCountLine();
    }
    Array.prototype.forEach.call(document.querySelectorAll(".needs-stands"), function (el) {
      el.hidden = !open;
    });
    var base = CrawlLogic.previewBase();
    if (base) {
      Array.prototype.forEach.call(document.querySelectorAll('a[href="/crawl2026"], a[href="/crawl2026/"]'), function (a) {
        a.setAttribute("href", base + "/");
      });
    }
    var wrap = document.querySelector(".tour-go-wrap");
    var link = document.getElementById("tour-link");
    var locked = document.getElementById("tour-locked");
    var count = document.getElementById("tour-locked-count");
    var allowed = open && tourOpen(pack);
    if (wrap) wrap.classList.toggle("is-locked", open && !allowed);
    if (link) link.hidden = !!(open && !allowed);
    if (locked) locked.hidden = !(open && !allowed);
    if (open && !allowed && count && !count.getAttribute("data-armed")) {
      count.setAttribute("data-armed", "1");
      var tickLock = function () {
        var ms = Date.parse(pack.tourOpensAt) - Date.now();
        if (!isFinite(ms) || ms <= 0) { count.textContent = ""; return; }
        var hours = Math.floor(ms / 3600000);
        var days = Math.floor(hours / 24);
        count.textContent = days >= 1
          ? "Opens in " + days + (days === 1 ? " day." : " days.")
          : hours >= 1
            ? "Opens in " + hours + (hours === 1 ? " hour." : " hours.")
            : "Opens in " + Math.max(1, Math.ceil(ms / 60000)) + " minutes.";
      };
      tickLock();
      setInterval(tickLock, 60000);
    }
    if (open) {
      document.body.classList.add("has-tour-go");
      var road = document.querySelector(".road");
      if (road && !road.getAttribute("data-ready")) {
        road.setAttribute("data-ready", "1");
        var light = function () { road.classList.add("lit"); };
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) light();
        else {
          var io = new IntersectionObserver(function (ents) {
            ents.forEach(function (e) {
              if (e.isIntersecting) { light(); io.disconnect(); }
            });
          }, { threshold: 0.3 });
          io.observe(road);
        }
      }
      if (link && allowed) link.href = (base || "/crawl2026") + "/map/?start=1";
      var plan = document.getElementById("plan-route");
      if (plan) {
        plan.setAttribute("href", (base || "/crawl2026") + "/map");
        plan.textContent = "Start the tour";
      }
    }

    if (!pack.placeholder) {
      var note = document.getElementById("lineup-note");
      if (note) note.textContent = "Here are the stands taking part, with their address and hours.";
      Array.prototype.forEach.call(document.querySelectorAll("[data-ph]"), function (el) {
        el.parentNode.removeChild(el);
      });
    }

    if (open) renderLineup(pack);
  }

  function fail() {
    list.innerHTML = '<li class="crawl-empty">Refresh the page.</li>';
  }

  CrawlData.loadCrawl().then(show).catch(fail);
})();
