/* Wrap-up page for /crawl2026. Fills the stand cards from
 * data/crawl2026.json plus the same stand feed the map uses.
 * The tour at /crawl2026/map redirects here.
 */
(function () {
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

  function hiddenAddress(addr) {
    return /17054|handlebar|red barn/i.test(String(addr || ""));
  }

  function publicPhone(phone) {
    var digits = String(phone || "").replace(/\D/g, "");
    if (!digits || digits.indexOf("6198668446") !== -1) return "";
    return String(phone);
  }

  function sellsLine(text) {
    var t = String(text || "").trim();
    if (/pop-?up/i.test(t)) return "Farm stand";
    return t;
  }

  function render(pack) {
    var note = document.getElementById("lineup-note");
    if (note) note.textContent = "Name, address, and what they had.";
    var ordered = (pack.orders && pack.orders.west) || pack.matched || [];
    var missing = pack.missing || [];

    function card(s, i, unmatched) {
      var name = unmatched ? (s.name || String(s)) : (s.crawlName || s.name);
      var bits = ['<li class="crawl-card' + (unmatched ? " crawl-unmatched" : "") + '">',
        '<span class="crawl-num">' + (i + 1) + "</span>",
        "<h3>" + esc(name) +
          (!unmatched && CrawlLogic.isFirstStop(s, pack.firstStop) ? ' <span class="hq-chip">Crawl HQ</span>' : "") +
          "</h3>"];
      if (!unmatched && s.hours) bits.push('<p class="crawl-hours">' + esc(s.hours) + "</p>");
      if (!unmatched && s.address && !hiddenAddress(s.address)) {
        bits.push('<p class="crawl-addr">' + esc(s.address) + "</p>");
      }
      var about = unmatched ? "" : sellsLine(s.sells);
      if (about) bits.push('<p class="crawl-sells">' + esc(about) + "</p>");
      if (unmatched) bits.push('<p class="crawl-addr">Address not listed.</p>');
      var links = [];
      function add(href, label) {
        var u = CrawlLogic.safeUrl(href);
        if (!u) return;
        if (links.some(function (x) { return x.u === u; })) return;
        links.push({ u: u, label: label });
      }
      bits.push('<p class="crawl-links">');
      var ig = unmatched ? (s.instagram || "") : (s.crawlInstagram || "");
      if (ig) add("https://www.instagram.com/" + String(ig).replace(/^@/, "") + "/", "Instagram");
      else if (!unmatched) add(s.instagram, "Instagram");
      if (!unmatched) {
        add(s.url, linkLabel(s.url || ""));
        add(s.facebook, "Facebook");
        var tel = CrawlLogic.telHref(publicPhone(s.phone));
        if (tel) links.push({ u: tel, label: "Call" });
      }
      links.forEach(function (l) {
        var outside = l.u.indexOf("tel:") !== 0;
        bits.push('<a href="' + esc(l.u) + '"' +
          (outside ? ' target="_blank" rel="noopener"' : "") + ">" + esc(l.label) + "</a>");
      });
      bits.push("</p></li>");
      return bits.join("");
    }

    if (!ordered.length && !missing.length) {
      list.innerHTML = '<li class="crawl-empty">Refresh the page.</li>';
      return;
    }
    list.innerHTML = ordered.map(function (s, i) { return card(s, i, false); }).join("") +
      missing.map(function (m, i) {
        var item = m && typeof m === "object" ? m : { name: String(m) };
        return card(item, ordered.length + i, true);
      }).join("");
  }

  CrawlData.loadCrawl().then(render).catch(function () {
    list.innerHTML = '<li class="crawl-empty">Refresh the page.</li>';
  });
})();
