import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const L = require("./crawl-logic.js");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("arrival radius stays inside 75–100 m", function () {
  assert.ok(L.ARRIVE_METERS >= 75 && L.ARRIVE_METERS <= 100);
});

test("matches a stand by name, id, or slug and reports typos", function () {
  var stands = [
    { id: 4, name: "Mini Barn Market", slug: "mini-barn", lat: 33.02, lng: -116.93 },
    { name: "Rad Living Ranch", lat: 33.03, lng: -116.96 },
    { name: "Olive & Oak Bakery", lat: 33.04, lng: -116.86 }
  ];
  var found = L.matchParticipants(stands, ["rad living ranch", "4", "olive-and-oak-bakery", "Not A Stand"]);
  assert.deepEqual(found.matched.map(function (s) { return s.name; }), [
    "Rad Living Ranch",
    "Mini Barn Market",
    "Olive & Oak Bakery"
  ]);
  assert.deepEqual(found.missing, ["Not A Stand"]);
  assert.equal(L.standKey(found.matched[1]), "id:4");
  assert.equal(L.standKey(found.matched[0]), "name:rad living ranch");
});

test("a positive Ramona longitude is treated as a missing minus sign", function () {
  var s = L.saneStand({ name: "Early Light", lat: 33.03, lng: 116.81 });
  assert.ok(s.lng < 0);
  var far = L.saneStand({ name: "Elsewhere", lat: 40, lng: -73 });
  assert.equal(far.outOfRange, true);
});

test("routeOffset is on the public helper and measures a point on the line", function () {
  assert.equal(typeof L.routeOffset, "function");
  var off = L.routeOffset({ lat: 33.02, lng: -116.93 }, [[33.02, -116.93], [33.03, -116.93]]);
  assert.ok(off);
  assert.ok(off.meters < 5);
  assert.ok(off.along < 30);
  var ahead = L.routeOffset({ lat: 33.025, lng: -116.93 }, [[33.02, -116.93], [33.03, -116.93]]);
  assert.ok(ahead.along > 400);
  assert.ok(ahead.remain > 0);
});

test("haversine and bearing agree with a north and an east step", function () {
  var d = L.haversine({ lat: 33, lng: -116 }, { lat: 34, lng: -116 });
  assert.ok(d > 110000 && d < 112000);
  assert.ok(L.bearing({ lat: 33, lng: -116 }, { lat: 34, lng: -116 }) < 1);
  var east = L.bearing({ lat: 33, lng: -116 }, { lat: 33, lng: -115 });
  assert.ok(Math.abs(east - 90) < 1);
});

test("suggested order starts at the nearest stand and does not mutate the list", function () {
  var origin = { lat: 33.0, lng: -116.9 };
  var far = { name: "Far", lat: 33.02, lng: -116.9 };
  var near = { name: "Near", lat: 33.005, lng: -116.9 };
  var input = [far, near];
  var opt = L.optimizeOrder(origin, input);
  assert.deepEqual(opt.map(function (s) { return s.name; }), ["Near", "Far"]);
  assert.deepEqual(input.map(function (s) { return s.name; }), ["Far", "Near"]);
  assert.deepEqual(L.optimizeOrder(null, input).map(function (s) { return s.name; }), ["Far", "Near"]);
});

test("a saved tour drops unknown stops and keeps new ones", function () {
  var stands = [
    { name: "Alpha", lat: 1, lng: 2 },
    { name: "Beta", lat: 3, lng: 4 },
    { name: "Gamma", lat: 5, lng: 6 }
  ];
  var saved = L.reconcile({
    order: ["name:beta", "name:gone", "name:alpha"],
    visited: ["name:beta"],
    started: true
  }, stands);
  assert.deepEqual(saved.order.map(function (s) { return s.name; }), ["Beta", "Alpha", "Gamma"]);
  assert.equal(saved.visited["name:beta"], true);
  assert.equal(saved.visited["name:alpha"], undefined);
  assert.equal(saved.started, true);
});

test("geofence stamps a close, sharp fix and refuses a vague one", function () {
  assert.equal(L.shouldArrive(90, 20), true);
  assert.equal(L.shouldArrive(90.1, 20), false);
  assert.equal(L.shouldArrive(40, 100), false);
  assert.equal(L.shouldArrive(40, null), true);
  assert.equal(L.shouldArrive(40, NaN), true);
  assert.equal(L.isLittleFarmPets({ name: "Little Farm Pets" }), true);
  assert.equal(L.arriveMeters({ name: "Little Farm Pets" }), 150);
  assert.equal(L.arriveMeters({ name: "Mini Barn Market" }), L.ARRIVE_METERS);
  assert.equal(L.shouldArrive(120, 20), false);
  assert.equal(L.shouldArrive(120, 20, L.arriveMeters({ name: "Little Farm Pets" })), true);
  assert.equal(L.shouldArrive(150.1, 20, 150), false);
});

test("a manual passport stamp can be toggled and does not stick after unstamp", function () {
  var saved = L.toggleSavedVisit({ visited: [], visitOrder: [], skipped: ["name:little farm pets"] }, "name:little farm pets", true);
  assert.deepEqual(saved.visited, ["name:little farm pets"]);
  assert.deepEqual(saved.visitOrder, ["name:little farm pets"]);
  assert.deepEqual(saved.skipped, []);
  var cleared = L.toggleSavedVisit(saved, "name:little farm pets", false);
  assert.deepEqual(cleared.visited, []);
  assert.deepEqual(cleared.visitOrder, []);
  var guard = L.createArrivalGuard();
  assert.equal(guard.markArrived("name:little farm pets"), true);
  assert.equal(guard.shouldStamp("name:little farm pets", 20, 8, 150), false);
  guard.unmarkArrived("name:little farm pets");
  assert.equal(guard.arrived("name:little farm pets"), false);
  assert.equal(guard.shouldStamp("name:little farm pets", 20, 8, 150), true);
  var tour = readFileSync(join(root, "js/crawl-tour.js"), "utf8");
  var map = readFileSync(join(root, "crawl2026/map.html"), "utf8");
  var landing = readFileSync(join(root, "js/crawl.js"), "utf8");
  assert.match(map, /Stamp this stop/);
  assert.match(map, /id="btn-stops"/);
  assert.match(map, /id="leg-stamp"/);
  assert.match(tour, /togglePassportStamp/);
  assert.match(tour, /data-stamp/);
  assert.equal(landing.indexOf("toggleSavedVisit"), -1);
  assert.equal(landing.indexOf("Show on the map"), -1);
  assert.equal(readFileSync(join(root, "crawl-sw.js"), "utf8").indexOf('xmas-crawl-15') >= 0, true);
});

test("the crawl wrap-up is past tense and the tour url redirects", function () {
  var page = readFileSync(join(root, "crawl2026/index.html"), "utf8");
  var home = readFileSync(join(root, "index.html"), "utf8");
  var toml = readFileSync(join(root, "netlify.toml"), "utf8");
  var landing = readFileSync(join(root, "js/crawl.js"), "utf8");
  var digital = readFileSync(join(root, "crawl2026/digital-map.html"), "utf8");
  var gate = readFileSync(join(root, "netlify/edge-functions/crawl-map-gate.js"), "utf8");
  var sw = readFileSync(join(root, "crawl-sw.js"), "utf8");
  var forbidden = [
    "OPEN NOW", "Coming soon", "Start the tour", "Plan your route",
    "Show on the map", "self-guided", "Carissa", "Cory", "single-handedly",
    "single handled", "619-866-8446", "Pop-up stand"
  ];
  [page, landing, digital].forEach(function (src) {
    forbidden.forEach(function (word) {
      assert.equal(src.indexOf(word), -1, word);
    });
  });
  assert.match(page, /That&rsquo;s a wrap!/);
  assert.match(page, /Thank you for joining the 2026 Ramona Farm Stand Christmas Crawl/);
  assert.match(page, /The 21 stands that <em class="lit">took part\./);
  assert.match(page, /By the numbers/);
  assert.match(page, /1,052/);
  assert.match(page, /4,986/);
  assert.match(page, /64,017/);
  assert.match(page, /2,500&ndash;4,000\+/);
  assert.match(page, /\$150K&ndash;\$350K\+/);
  assert.match(page, /What the crawl brought <em class="lit">to Ramona\./);
  assert.match(page, /View the 2026 Christmas Crawl map/);
  assert.equal(page.indexOf("/crawl2026/map"), -1);
  assert.equal(page.indexOf("How it works"), -1);
  var homeCrawl = home.split('class="crawl-home"')[1].split("</section>")[0];
  assert.match(homeCrawl, /That&rsquo;s a wrap/);
  assert.match(homeCrawl, /href="\/crawl2026\/"/);
  assert.equal(homeCrawl.indexOf("/crawl2026/map"), -1);
  assert.equal(digital.indexOf("/crawl2026/map"), -1);
  ["/crawl2026/map", "/crawl2026/map/", "/crawl2026/map/*", "/crawl2026/map.html"].forEach(function (from) {
    var at = toml.indexOf('from = "' + from + '"');
    assert.ok(at >= 0, from);
    var block = toml.slice(at, at + 180);
    assert.match(block, /to = "\/crawl2026\/"/);
    assert.match(block, /status = 301/);
    assert.match(block, /force = true/);
  });
  assert.equal(toml.indexOf('to = "/crawl2026/map.html"'), -1);
  assert.equal(gate.indexOf("path:"), -1);
  var shell = sw.split("SHELL = [")[1].split("];")[0];
  assert.equal(shell.indexOf("/crawl2026/map"), -1);
  assert.match(sw, /Response\.redirect\("\/crawl2026\/", 301\)/);
});

test("west crawl arrival fires once and Next advances from Indian Iron Farms", function () {
  var config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
  var stands = JSON.parse(readFileSync(join(root, "data/stands.json"), "utf8")).stands;
  var west = L.routeForStart(L.matchParticipants(stands, config.participants).matched, config, "west");
  assert.equal(west.length, 21);
  assert.equal(west[0].crawlName || west[0].name, "Mini Barn Market");
  assert.equal(west[1].crawlName || west[1].name, "Little Farm Pets");
  assert.equal(west[2].crawlName || west[2].name, "Indian Iron Farms");
  assert.equal(west[3].crawlName || west[3].name, "The Lodge");
  assert.equal(west[3].lat, 32.998177);
  assert.equal(west[3].lng, -116.944861);

  var guard = L.createArrivalGuard();
  var visited = {};
  var announcements = [];
  function tick(stand, accuracy) {
    var next = L.nextOpenStop(west, visited, {});
    if (!next) return null;
    var key = L.standKey(next);
    var d = L.haversine(stand, next);
    if (guard.shouldAnnounce(key) && d <= L.NAV_ARRIVE_M) {
      guard.markAnnounced(key);
      announcements.push(L.displayName(next));
    }
    if (guard.shouldStamp(key, d, accuracy == null ? 8 : accuracy)) {
      guard.markArrived(key);
      visited[key] = true;
      return next;
    }
    return null;
  }
  function hold(stand, n) {
    var fired = 0;
    var i;
    for (i = 0; i < n; i++) if (tick(stand)) fired++;
    return fired;
  }

  assert.equal(hold(west[0], 4), 1);
  assert.equal(L.displayName(L.nextOpenStop(west, visited, {})), "Little Farm Pets");

  assert.equal(hold(west[1], 5), 1);
  assert.equal(L.displayName(L.nextOpenStop(west, visited, {})), "Indian Iron Farms");

  var iron = { lat: west[2].lat, lng: west[2].lng };
  assert.equal(hold(iron, 6), 1);
  assert.equal(tick({ lat: iron.lat + 0.0012, lng: iron.lng }, 8), null);
  assert.equal(hold(iron, 4), 0);
  assert.deepEqual(announcements, ["Mini Barn Market", "Little Farm Pets", "Indian Iron Farms"]);
  assert.equal(L.displayName(L.nextOpenStop(west, visited, {})), "The Lodge");
  assert.equal(hold(iron, 5), 0);
  assert.equal(L.displayName(L.nextOpenStop(west, visited, {})), "The Lodge");
  assert.equal(visited[L.standKey(west[2])], true);

  var manualVisited = {};
  var first = L.advanceTourStop(west, manualVisited, {});
  assert.equal(L.displayName(first.left), "Mini Barn Market");
  assert.equal(L.displayName(first.next), "Little Farm Pets");
  var second = L.advanceTourStop(west, manualVisited, {});
  assert.equal(L.displayName(second.next), "Indian Iron Farms");
  var third = L.advanceTourStop(west, manualVisited, {});
  assert.equal(L.displayName(third.left), "Indian Iron Farms");
  assert.equal(L.displayName(third.next), "The Lodge");
  assert.equal(L.displayName(L.nextOpenStop(west, manualVisited, {})), "The Lodge");

  var guard2 = L.createArrivalGuard();
  var key = L.standKey(west[2]);
  assert.equal(guard2.shouldStamp(key, 20, 6), true);
  assert.equal(guard2.markArrived(key), true);
  assert.equal(guard2.shouldStamp(key, 20, 6), false);
  assert.equal(guard2.markArrived(key), false);
  assert.equal(guard2.shouldAnnounce(key), false);
});

test("the lodge approach stays straight past the ranger station", function () {
  var oldPark = {
    coords: [[32.99906, -116.94164], [32.99839, -116.94153], [32.99706, -116.94337], [32.99682, -116.94432]],
    steps: [
      { type: "turn", modifier: "left", lat: 32.999056, lng: -116.941643, name: "" },
      { type: "arrive", modifier: "left", lat: 32.99682, lng: -116.94432 }
    ]
  };
  var straight = {
    coords: [[32.999056, -116.941643], [32.99890, -116.94315], [32.998754, -116.944532], [32.998177, -116.944861]],
    steps: [
      { type: "turn", modifier: "slight right", name: "Dos Picos Park Road", lat: 32.999756, lng: -116.928308 },
      { type: "arrive", modifier: "left", lat: 32.998754, lng: -116.944532 }
    ]
  };
  assert.equal(L.turnsAtRanger(oldPark), true);
  assert.equal(L.arrivesPastRanger(oldPark), false);
  assert.equal(L.turnsAtRanger(straight), false);
  assert.equal(L.arrivesPastRanger(straight), true);
  assert.equal(L.lodgePin().lat, 32.998177);
  assert.equal(L.lodgePin().lng, -116.944861);
  assert.match(L.lodgeStraightLine(), /straight past the ranger station/);
  var inboundBanner = L.navBanner(
    { stepIndex: 0, distanceToManeuver: 400, distanceToEnd: 5000 },
    {
      lodgeStraight: true,
      standName: "Next",
      steps: [
        { type: "depart", modifier: "right", name: "Air Mail Lane", distance: 293, startM: 0, endM: 293 },
        { type: "turn", modifier: "left", name: "Route 67", distance: 1682, startM: 293, endM: 1975, lat: 33.01099, lng: -116.93142 },
        { type: "arrive", modifier: "left", name: "Dos Picos Park Road", distance: 0, startM: 5202, endM: 5202 }
      ]
    }
  );
  assert.equal(inboundBanner.street, "Turn left onto Route 67");
  var rangerBanner = L.navBanner(
    { stepIndex: 0, distanceToManeuver: 200, distanceToEnd: 4000 },
    {
      lodgeStraight: true,
      standName: "Next",
      steps: [
        { type: "depart", modifier: "straight", name: "Dos Picos Park Road", distance: 200, startM: 0, endM: 200 },
        { type: "turn", modifier: "left", name: "", distance: 76, startM: 200, endM: 276, lat: 32.999056, lng: -116.941643 },
        { type: "arrive", modifier: "left", name: "", distance: 0, startM: 276, endM: 276 }
      ]
    }
  );
  assert.equal(rangerBanner.street, "Continue straight past the ranger station");
  var cache = JSON.parse(readFileSync(join(root, "data/crawl-routes.json"), "utf8"));
  var inbound = cache.routes["indian-iron-farms|the-lodge"];
  assert.ok(inbound);
  var last = inbound.coords[inbound.coords.length - 1];
  assert.ok(L.haversine({ lat: last[0], lng: last[1] }, L.lodgePin()) < 120);
});

test("distance and time read in plain units", function () {
  assert.equal(L.formatMiles(1609.344), "1.0 mi");
  assert.equal(L.formatMiles(10), "50 ft");
  assert.equal(L.formatEta(20), "under a minute");
  assert.equal(L.formatEta(120), "about 2 min");
  assert.ok(L.estimateSeconds(1609) > 60);
});

test("urls that are not http(s) are dropped", function () {
  assert.equal(L.safeUrl("javascript:alert(1)"), "");
  assert.equal(L.safeUrl("minibarnmarket.com"), "https://minibarnmarket.com");
  assert.equal(L.telHref("(760) 232-6999"), "tel:7602326999");
});

test("the crawl lineup matches stands we already have an address for", function () {
  var config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
  var stands = JSON.parse(readFileSync(join(root, "data/stands.json"), "utf8")).stands;
  assert.equal(config.placeholder, false);
  assert.match(config.date, /December 19 and 20/);
  assert.match(config.time, /9 AM/);
  assert.match(config.prizes, /#RamonaFarmStandCrawl/);
  assert.equal(config.participants.length, 21);
  assert.equal(config.firstStop, "mini-barn-market");
  assert.equal(config.showStands, false);
  assert.equal(config.revealAt, "2026-12-18T07:00:00-08:00");
  assert.equal(config.tourOpensAt, "2026-12-19T00:00:00-08:00");
  var beforeReveal = Date.parse("2026-12-18T06:59:00-08:00");
  var atReveal = Date.parse("2026-12-18T07:00:00-08:00");
  var beforeTour = Date.parse("2026-12-18T23:59:00-08:00");
  var atTour = Date.parse("2026-12-19T00:00:00-08:00");
  var morningTour = Date.parse("2026-12-19T08:07:00-08:00");
  assert.equal(L.standsRevealed(config, beforeReveal), false);
  assert.equal(L.standsRevealed(config, atReveal), true);
  assert.equal(L.tourUnlocked(config, beforeTour), false);
  assert.equal(L.tourUnlocked(config, atTour), true);
  assert.equal(L.tourUnlocked(config, morningTour), true);
  assert.equal(L.standsRevealed({ showStands: true, revealAt: config.revealAt }, beforeReveal), true);
  assert.equal(L.gateOpen("nope", atTour), false);
  assert.equal(L.standCountLine(config.participants.length),
    "The full list of stands will be revealed Friday, December 18.");
  assert.equal(L.standCountLine(1),
    "The full list of stands will be revealed Friday, December 18.");
  var extra = [
    { name: "The Coop", lat: 33.0106976, lng: -116.87, instagram: "https://www.instagram.com/Instathe_coop_farm_stand/" },
    { name: "Magnolia Ln Market", lat: 33.0516902, lng: -116.86 },
    { name: "Happy Homestead Farmstand", lat: 33.0520769, lng: -116.87 },
    { name: "The Corner Coop & Bakery", lat: 33.0247051, lng: -116.87, instagram: "https://www.instagram.com/thecornercoopandbakery/" },
    { name: "Sophia's Sweet & Savory Kitchen", lat: 33.039415, lng: -116.87 },
    { name: "Meyers Homestead", lat: 33.026124, lng: -116.9, instagram: "https://www.instagram.com/meyers_homestead/" }
  ];
  var found = L.matchParticipants(stands.concat(extra), config.participants);
  assert.deepEqual(found.missing, []);
  assert.equal(found.matched.length, 21);
  var pets = found.matched.filter(function (s) { return s.name === "Little Farm Pets"; })[0];
  assert.equal(pets.address, "18453 Chablis Rd Ramona, CA 92065");
  assert.equal(pets.lat, 33.016279);
  assert.equal(pets.lng, -116.931177);
  assert.equal(pets.sells, "Goat Milk Soaps");
  assert.equal(pets.hours, undefined);
  var brew = found.matched.filter(function (s) { return s.name === "Heartmamabrew"; })[0];
  assert.equal(brew.crawlName, "Heart Mama Brew");
  assert.equal(brew.address, "416 12th st Ramona, CA 92065");
  assert.equal(brew.hours, "Daily hours vary");
  assert.equal(brew.sells, "Coffee, lemonade, matcha , dirty sodas");
  var sweet = found.matched.filter(function (s) { return s.name === "Sweet Heart Farms"; })[0];
  assert.equal(sweet.address, "2238 San Vicente Road Ramona, CA 92065");
  assert.equal(sweet.hours, "9am to 7pm daily");
  assert.equal(sweet.sells, "Sourdough, sourdough treats, tinctures, jams, syrups, herbs, dressings etc");
  var pubDir = stands.filter(function (s) { return !s.hold; });
  ["Little Farm Pets", "Heartmamabrew", "Sweet Heart Farms"].forEach(function (name) {
    assert.equal(pubDir.some(function (s) { return s.name === name; }), false, name);
  });
  found.matched.forEach(function (s) { assert.equal(L.located(s), true); });
  var coop = found.matched.filter(function (s) { return s.crawlName === "The Coop Farm Stand"; })[0];
  assert.equal(coop.name, "The Coop Farm Stand");
  assert.equal(coop.logo, "/images/stands/the-coop-farm-stand.webp");
  var barnLogo = found.matched.filter(function (s) { return s.name === "Mini Barn Market"; })[0];
  assert.equal(barnLogo.logo, "/images/stands/mini-barn-market.webp");
  var meyers = found.matched.filter(function (s) { return s.name === "Meyers Homestead"; })[0];
  assert.equal(meyers.logo, "/images/stands/meyers-homestead.webp");
  var amor = found.matched.filter(function (s) { return s.name === "Amor Mi Vida Farm"; })[0];
  assert.equal(amor.logo, "/images/stands/amor-mi-vida-farm.webp");
  var happy = found.matched.filter(function (s) { return s.name === "Happy Homestead Farmstand"; })[0];
  assert.equal(happy.logo, "/images/stands/happy-homestead.webp");
  assert.equal(found.matched.filter(function (s) { return s.name === "California Farm Life"; })[0].logo, undefined);
  var mag = found.matched.filter(function (s) { return s.crawlName === "Magnolia Lane Market"; })[0];
  assert.equal(mag.name, "Magnolia Ln Market");
  var lodge = found.matched.filter(function (s) { return s.crawlName === "The Lodge"; })[0];
  assert.equal(lodge.address, "17753 Dos Picos Park Rd, Ramona, CA 92065");
  assert.equal(lodge.lat, 32.998177);
  assert.equal(lodge.lng, -116.944861);
  assert.equal(lodge.hours, "Saturday and Sunday, December 19 and 20, 9 AM to 5 PM");
  assert.equal(lodge.sells, "Farm stand");
  assert.equal(lodge.logo, undefined);
  assert.equal(lodge.stampName, "The Lodge");
  var feedLodge = L.matchParticipants(
    [{
      name: "The Lodge",
      lat: 32.999286,
      lng: -116.947258,
      address: "17675 Dos Picos Park Road",
      phone: "7602326999",
      hours: "Daily",
      sells: "Pop-up stand"
    }],
    config.participants
  ).matched.filter(function (s) { return s.crawlName === "The Lodge"; })[0];
  assert.equal(feedLodge.lat, 32.998177);
  assert.equal(feedLodge.lng, -116.944861);
  assert.equal(feedLodge.address, "17753 Dos Picos Park Rd, Ramona, CA 92065");
  assert.equal(feedLodge.hours, "Saturday and Sunday, December 19 and 20, 9 AM to 5 PM");
  assert.equal(feedLodge.sells, "Farm stand");
  assert.equal(L.telHref(feedLodge.phone), "tel:+17604408881");
  assert.equal(L.telHref(barnLogo.phone), "tel:7602326999");
  var linked = L.matchParticipants(
    [
      { name: "Indian Iron Farms", lat: 33.01, lng: -116.93, url: "http://www.indianironfarms.com", instagram: "https://www.instagram.com/indianironfarms/" },
      { name: "Sophia's Sweet & Savory Kitchen", lat: 33.04, lng: -116.86, facebook: "https://Sophia'sSweet&SavoryKitchen", instagram: "https://www.instagram.com/sophiassweetsavorykitchen/" },
      { name: "Amor Mi Vida Farm", lat: 33.03, lng: -116.82, url: "https://amormividafarm.net", facebook: "https://www.facebook.com/amormividafarm", instagram: "https://www.instagram.com/amormividafarm/" },
      { name: "Happy Homestead Farmstand", lat: 33.05, lng: -116.85, url: "https://Happy.Homestead.Ramona.Ca" },
      { name: "Early Light Farms", lat: 33.037, lng: -116.815, url: "https://earlylightfarms.com/" }
    ],
    config.participants
  ).matched;
  function byCrawl(name) {
    return linked.filter(function (s) { return s.crawlName === name; })[0];
  }
  assert.equal(byCrawl("Indian Iron Farms").url, "https://www.indianironfarms.com");
  assert.equal(byCrawl("Sophia's Sweet & Savory Kitchen").facebook, undefined);
  assert.match(byCrawl("Sophia's Sweet & Savory Kitchen").instagram, /sophiassweetsavorykitchen/);
  assert.equal(byCrawl("Amor Mi Vida Farm").url, undefined);
  assert.equal(byCrawl("Amor Mi Vida Farm").facebook, "https://www.facebook.com/amormividafarm");
  assert.equal(byCrawl("Happy Homestead").url, undefined);
  assert.equal(byCrawl("Early Light Farms").url, undefined);
  var spelled = L.matchParticipants(
    [
      { name: "Happy Homestead Farmstand", lat: 33.05, lng: -116.85, sells: "Ice cream sandwiches, Jerkey, Granola" },
      { name: "Sophia's Sweet & Savory Kitchen", lat: 33.04, lng: -116.86, sells: "cookies, salted carmel, Candied Pecans" },
      { name: "Amor Mi Vida Farm", lat: 33.03, lng: -116.82, hours: "Sun: 10AM - 5Pm" },
      { name: "Rad Living Ranch", lat: 33.02, lng: -116.9, address: "16796 highland Valley Rd, Ramona, CA 92065" },
      { name: "The Coop", lat: 33.01, lng: -116.9, hours: "25/7 honor systems." }
    ],
    config.participants
  ).matched;
  function spelledName(name) {
    return spelled.filter(function (s) { return s.crawlName === name; })[0];
  }
  assert.match(spelledName("Happy Homestead").sells, /Jerky/);
  assert.equal(spelledName("Happy Homestead").sells.indexOf("Jerkey"), -1);
  assert.match(spelledName("Sophia's Sweet & Savory Kitchen").sells, /salted caramel/);
  assert.match(spelledName("Amor Mi Vida Farm").hours, /5PM/);
  assert.equal(spelledName("Amor Mi Vida Farm").hours.indexOf("5Pm"), -1);
  assert.match(spelledName("Rad Living Ranch").address, /16796 Highland Valley Rd/);
  assert.equal(spelledName("The Coop Farm Stand").hours, "25/7 honor systems.");
  var barnAddr = found.matched.filter(function (s) { return s.name === "Mini Barn Market"; })[0];
  assert.ok(barnAddr.address.indexOf("Dos Picos") === -1);
  ["Early Light Farms", "La Hacienda Farm Stand", "MMM Farmstand"].forEach(function (name) {
    var s = found.matched.filter(function (row) { return row.name === name || row.crawlName === name; })[0];
    assert.ok(s, name);
    assert.equal(s.logo, undefined);
    assert.equal(L.located(s), true);
  });
  var pub = L.publicLineup(config);
  assert.equal(pub.participants.length, 14);
  assert.equal(pub.routes.east.order[0], "Amor Mi Vida Farm");
  assert.equal(pub.routes.east.order.length, 14);
  var hidden = [
    "Sweet Heart Farms", "Heart Mama Brew", "Heartmamabrew", "Early Light Farms",
    "Little Farm Pets", "La Hacienda Farm Stand", "MMM Farm Stand", "MMM Farmstand",
    "The Lodge", "17753 Dos Picos", "sweetheartfarmss", "heartmamabrew",
    "earlylightfarms", "littlefarm_pets", "la_chispa_farm", "heathers_homesteading"
  ];
  var pubBlob = JSON.stringify(pub);
  hidden.forEach(function (n) { assert.equal(pubBlob.indexOf(n), -1, n); });
  assert.equal(JSON.stringify(config).indexOf("The Lodge") > -1, true);
  var shared = L.matchParticipants(
    [{ name: "Mini Barn Market", lat: 33.02, lng: -116.93, address: "barn road", instagram: "https://www.instagram.com/minibarnmarket/" }],
    [
      { name: "The Lodge", instagram: "minibarnmarket", lat: 32.998177, lng: -116.944861, address: "17753 Dos Picos Park Rd, Ramona, CA 92065", sells: "Farm stand" },
      { name: "Mini Barn Market", instagram: "minibarnmarket" }
    ]
  );
  assert.equal(shared.missing.length, 0);
  assert.equal(shared.matched[0].address, "17753 Dos Picos Park Rd, Ramona, CA 92065");
  assert.equal(shared.matched[0].name, "The Lodge");
  assert.equal(shared.matched[1].address, "barn road");
  assert.equal(shared.matched[1].name, "Mini Barn Market");
  var shuffled = found.matched.slice().reverse();
  var pinned = L.pinFirst(shuffled, "mini-barn-market");
  assert.equal(pinned[0].name, "Mini Barn Market");
  assert.equal(pinned[1].name, shuffled[0].name);
  var route = L.routeFromFirst(shuffled, "mini-barn-market");
  assert.equal(route[0].name, "Mini Barn Market");
  assert.equal(route.length, found.matched.length);
  assert.equal(route.filter(function (s) { return s.name === "Mini Barn Market"; }).length, 1);
  assert.ok(config.hideHours.indexOf("mini-barn-market") !== -1);
  var barn = found.matched.filter(function (s) { return s.name === "Mini Barn Market"; })[0];
  assert.ok(barn.hours);
  L.applyHideHours(found.matched, config.hideHours);
  assert.equal(barn.hours, "");
  var kept = found.matched.filter(function (s) { return s.name !== "Mini Barn Market" && s.hours; });
  assert.ok(kept.length > 0);
});

test("suggested drive keeps the configured stop first and leaves from there", function () {
  var barn = { name: "Mini Barn Market", lat: 33.02, lng: -116.93 };
  var near = { name: "Near", lat: 33.03, lng: -116.93 };
  var mid = { name: "Mid", lat: 33.05, lng: -116.93 };
  var far = { name: "Far", lat: 33.09, lng: -116.93 };
  var route = L.routeFromFirst([far, mid, near, barn], "mini-barn-market");
  assert.deepEqual(route.map(function (s) { return s.name; }), ["Mini Barn Market", "Near", "Mid", "Far"]);
});

function names(list) {
  return list.map(function (s) { return s.name; });
}

test("west keeps the published list and east starts at Amor Mi Vida Farm", function () {
  var config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
  var published = config.participants.map(function (p) { return p.name; });
  var ghosts = published.map(function (name) { return { name: name }; });
  assert.equal(config.routes.west.label, "West start");
  assert.equal(config.routes.east.label, "East start");
  assert.equal(config.routes.west.order, undefined);
  assert.equal(config.routes.west.startId, undefined);
  assert.equal(config.routes.east.startId, undefined);
  assert.equal(config.firstStop, "mini-barn-market");
  var west = L.routeForStart(ghosts, config, "west");
  var east = L.routeForStart(ghosts, config, "east");
  assert.deepEqual(names(west), published);
  assert.equal(west[0].name, "Mini Barn Market");
  assert.equal(L.isFirstStop(west[0], config.firstStop), true);
  assert.equal(east[0].name, "Amor Mi Vida Farm");
  assert.equal(east.length, published.length);
  assert.deepEqual(names(east), config.routes.east.order);
  published.forEach(function (name) {
    assert.equal(names(east).filter(function (n) { return n === name; }).length, 1);
  });
  assert.match(L.welcomeLine(L.displayName(east[0]), null), /Your first stop is Amor Mi Vida Farm/);
  assert.equal(L.routeSpec(config, "nope").id, "west");
  assert.equal(L.startCaption(false, west[0].name), "Starting at Mini Barn Market");
  assert.equal(L.startCaption(false, east[0].name), "Starting at Amor Mi Vida Farm");
  assert.equal(L.startCaption(true, "Mini Barn Market"), "Your order");
  var html = L.startToggleHtml([
    { id: "west", label: config.routes.west.label },
    { id: "east", label: config.routes.east.label }
  ], "east", "Starting at Amor Mi Vida Farm");
  assert.match(html, /data-start="east"[^>]*aria-pressed="true"/);
  assert.match(html, /Starting at Amor Mi Vida Farm/);
  assert.equal(html.indexOf("self-guided"), -1);
  assert.equal(/\d+ stands/.test(html), false);
});

test("startId rotates and an explicit order replaces the flip", function () {
  var barn = { name: "Mini Barn Market" };
  var alpha = { name: "Alpha" };
  var beta = { name: "Beta" };
  var gamma = { name: "Gamma" };
  var stands = [barn, alpha, beta, gamma];
  var base = { firstStop: "mini-barn-market" };
  var west = L.routeForStart(stands, base, "west");
  var east = L.routeForStart(stands, base, "east");
  assert.deepEqual(names(west), ["Mini Barn Market", "Alpha", "Beta", "Gamma"]);
  assert.deepEqual(names(east), ["Gamma", "Beta", "Alpha", "Mini Barn Market"]);
  assert.deepEqual(names(stands), ["Mini Barn Market", "Alpha", "Beta", "Gamma"]);

  var rotated = L.routeForStart(stands, {
    firstStop: "mini-barn-market",
    routes: { west: { startId: "beta" }, east: { startId: "beta" } }
  }, "west");
  assert.deepEqual(names(rotated), ["Beta", "Gamma", "Mini Barn Market", "Alpha"]);
  var eastFrom = L.routeForStart(stands, {
    firstStop: "mini-barn-market",
    routes: { east: { startId: "beta" } }
  }, "east");
  assert.deepEqual(names(eastFrom), ["Beta", "Alpha", "Mini Barn Market", "Gamma"]);
  var unknown = L.routeForStart(stands, {
    firstStop: "mini-barn-market",
    routes: { east: { startId: "not-a-stand" } }
  }, "east");
  assert.deepEqual(names(unknown), names(east));

  var custom = L.routeForStart(stands, {
    firstStop: "mini-barn-market",
    routes: {
      west: { startId: "gamma", order: ["gamma", "alpha"] },
      east: { order: ["Mini Barn Market", "Gamma"] }
    }
  }, "west");
  assert.deepEqual(names(custom), ["Gamma", "Alpha", "Mini Barn Market", "Beta"]);
  var eastOrder = L.routeForStart(stands, {
    firstStop: "mini-barn-market",
    routes: { east: { order: ["Mini Barn Market", "Gamma"] } }
  }, "east");
  assert.deepEqual(names(eastOrder), ["Mini Barn Market", "Gamma", "Beta", "Alpha"]);
  assert.equal(L.routeSpec({ routes: { east: { label: "East side" } } }, "east").label, "East side");
});

test("a dragged order sticks until West or East is tapped", function () {
  var barn = { name: "Mini Barn Market" };
  var alpha = { name: "Alpha" };
  var beta = { name: "Beta" };
  var gamma = { name: "Gamma" };
  var stands = [barn, alpha, beta, gamma];
  var config = { firstStop: "mini-barn-market" };
  var west = L.routeForStart(stands, config, "west");
  var east = L.routeForStart(stands, config, "east");
  var dragged = ["name:beta", "name:mini barn market", "name:alpha", "name:gamma"];
  var saved = L.mergeTourSave(null, {
    start: "west",
    custom: true,
    order: dragged,
    visited: ["name:alpha"],
    skipped: [],
    started: true
  });
  var kept = L.orderForVisit(saved, west, east);
  assert.equal(kept.custom, true);
  assert.equal(kept.start, "west");
  assert.deepEqual(names(kept.order), ["Beta", "Mini Barn Market", "Alpha", "Gamma"]);

  var tapped = L.mergeTourSave(saved, {
    start: "east",
    custom: false,
    order: east.map(function (s) { return L.standKey(s); })
  });
  assert.deepEqual(tapped.visited, ["name:alpha"]);
  assert.equal(tapped.started, true);
  assert.equal(tapped.custom, false);
  var reset = L.orderForVisit(tapped, west, east);
  assert.equal(reset.start, "east");
  assert.equal(reset.custom, false);
  assert.deepEqual(names(reset.order), names(east));

  var back = L.orderForVisit(L.mergeTourSave(tapped, {
    start: "west",
    custom: false,
    order: west.map(function (s) { return L.standKey(s); })
  }), west, east);
  assert.deepEqual(names(back.order), names(west));

  var legacy = L.orderForVisit({
    v: 2,
    order: ["name:gamma", "name:alpha"],
    visited: [],
    started: false
  }, west, east);
  assert.equal(legacy.custom, true);
  assert.deepEqual(names(legacy.order), ["Gamma", "Alpha", "Mini Barn Market", "Beta"]);
  assert.equal(L.TOUR_KEY, "fstv-crawl-2026-v2");
});

test("sitting still does not expire the tour, and the status leaves the start line", function () {
  var barn = { name: "Mini Barn Market", lat: 33.0217514, lng: -116.9316667 };
  var coop = { name: "The Coop", lat: 33.05, lng: -116.9 };
  var west = [barn, coop];
  var east = [coop, barn];
  var saved = L.mergeTourSave(null, {
    start: "west",
    custom: false,
    started: true,
    order: ["name:mini barn market", "name:the coop"],
    visited: ["name:mini barn market"],
    skipped: []
  });
  assert.equal(saved.expires, undefined);
  assert.equal(saved.ttl, undefined);
  var halfHourLater = L.resumeTour(saved, west, east);
  assert.equal(halfHourLater.started, true);
  assert.equal(halfHourLater.custom, false);
  assert.equal(halfHourLater.visited["name:mini barn market"], true);
  assert.equal(halfHourLater.order[0].name, "Mini Barn Market");
  assert.equal(halfHourLater.order[1].name, "The Coop");
  assert.equal(L.shouldArrive(L.haversine(barn, barn), 20), true);
  assert.equal(L.tourProgressLine({
    active: false, visited: 0, startName: "Mini Barn Market"
  }), "Starting at Mini Barn Market");
  assert.equal(L.tourProgressLine({
    active: true, visited: 1, nextName: "The Coop", startName: "Mini Barn Market"
  }), "Next stop, The Coop");
  assert.equal(L.tourProgressLine({
    active: true, visited: 0, nextName: "Mini Barn Market", startName: "Mini Barn Market"
  }), "Next stop, Mini Barn Market");
  assert.equal(L.finishLine(14, 0), "Merry Christmas! You collected every stamp.");
  assert.equal(L.finishLine(3, 2), "Merry Christmas! You collected 3 stamps.");
  assert.equal(L.finishLine(1, 1), "Merry Christmas! You collected 1 stamp.");
  assert.equal(L.finishLine(0, 14), "Merry Christmas! Thanks for crawling with us.");
});

test("the recap promo uses the stand name and stays off the public lineup", async function () {
  var config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
  var gate = await import(pathToFileURL(join(root, "netlify/edge-functions/crawl-lineup-gate.js")).href);
  assert.equal(gate.recapPromoName(config), "The Lodge");
  var renamed = JSON.parse(JSON.stringify(config));
  renamed.participants.forEach(function (p) {
    if (p && p.name === "The Lodge") p.sells = "Farm stand";
  });
  assert.equal(gate.recapPromoName(renamed), "The Lodge");
  var pub = L.publicLineup(Object.assign({}, config, { recapPromo: "The Lodge" }));
  assert.equal(pub.recapPromo, undefined);
  assert.equal(JSON.stringify(pub).indexOf("The Lodge"), -1);
  assert.equal(readFileSync(join(root, "js/crawl-tour.js"), "utf8").indexOf("The Lodge"), -1);
  assert.equal(readFileSync(join(root, "crawl2026/map.html"), "utf8").indexOf("The Lodge"), -1);
  assert.equal(L.summaryHeadline(0, false), "Merry Christmas! Thanks for crawling with us.");
  assert.equal(L.summaryHeadline(2, false), "Merry Christmas! You collected 2 stamps.");
  assert.equal(L.formatCrawlDuration(12 * 60000), "12 min");
  assert.equal(L.formatCrawlDuration(102 * 60000), "1 hr 42 min");
  assert.equal(L.formatCrawlMiles(0), "0.0 mi");
  assert.equal(L.crawlRank(0), "");
  assert.equal(L.crawlRank(2), "Christmas Crawl Explorer");
  assert.equal(L.crawlRank(4), "Ramona Trailblazer");
  assert.equal(L.crawlRank(8), "Farm Stand Legend");
  var recap = L.crawlRecap({
    names: ["Mini Barn Market"],
    ms: 12 * 60000,
    meters: 0,
    side: "West",
    first: "Mini Barn Market",
    finishedAll: false
  });
  assert.match(recap, /1 stamp/);
  assert.equal(recap.indexOf("self-guided"), -1);
  assert.equal(/\d+ stands/.test(recap), false);
});

function FakeGeo() {
  var watchers = [];
  var nextId = 1;
  return {
    watchPosition: function (ok, err, opts) {
      var id = nextId++;
      watchers.push({ id: id, ok: ok, err: err, opts: opts });
      return id;
    },
    clearWatch: function (id) {
      watchers = watchers.filter(function (w) { return w.id !== id; });
    },
    fail: function (code) {
      watchers.slice().forEach(function (w) { w.err({ code: code }); });
    },
    count: function () { return watchers.length; },
    options: function () { return watchers[0] && watchers[0].opts; }
  };
}

/* Same decisions the tour page uses, driven by a fake geolocation. */
function driveWatch(fake, keeper) {
  var watchId = null;
  var gen = 0;
  var retries = [];
  function arm(now) {
    gen += 1;
    var mine = gen;
    if (watchId != null) fake.clearWatch(watchId);
    keeper.noteArmed(now);
    watchId = fake.watchPosition(function () {}, function (err) {
      if (mine !== gen) return;
      var decision = keeper.noteError(err.code);
      if (decision.retry) retries.push(decision.wait);
    }, L.geoWatchOptions());
  }
  return {
    arm: arm,
    retries: retries,
    tick: function (now, visible) {
      var decision = keeper.tick(now, visible, true);
      if (decision.restart) arm(now);
      return decision;
    }
  };
}

test("a stalled watch restarts on a backoff and a 20s watchdog, then asks for a tap", function () {
  var opts = L.geoWatchOptions();
  assert.equal(opts.enableHighAccuracy, true);
  assert.equal(opts.maximumAge, 0);
  assert.equal(opts.timeout, 60000);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(L.geoBackoffMs), [1000, 2000, 5000, 10000, 15000, 15000]);

  var keeper = L.createGeoKeeper();
  var fake = FakeGeo();
  var drive = driveWatch(fake, keeper);
  var t0 = 1000000;
  drive.arm(t0);
  assert.equal(fake.count(), 1);
  assert.equal(fake.options().timeout, 60000);

  fake.fail(3);
  fake.fail(2);
  assert.deepEqual(drive.retries, [1000, 2000]);

  var early = drive.tick(t0 + 19000, true);
  assert.equal(early.restart, false);
  assert.equal(early.banner, "");
  var again = drive.tick(t0 + 20000, true);
  assert.equal(again.restart, true);
  assert.equal(fake.count(), 1);
  var hidden = keeper.tick(t0 + 50000, false, true);
  assert.equal(hidden.restart, false);
  var paused = drive.tick(t0 + 60000, true);
  assert.equal(paused.banner, "paused");
  assert.equal(paused.restart, true);

  keeper.noteFix(t0 + 61000);
  var moving = keeper.tick(t0 + 62000, true, true);
  assert.equal(moving.banner, "");
  assert.equal(moving.restart, false);

  var denied = L.createGeoKeeper();
  var no = denied.noteError(1);
  assert.equal(no.retry, false);
  assert.equal(no.denied, true);
  assert.equal(denied.foreground().restart, false);
  var stuck = denied.tick(t0 + 30 * 60 * 1000, true, true);
  assert.equal(stuck.restart, false);
  assert.equal(stuck.banner, "denied");
  denied.allow();
  assert.equal(denied.foreground().restart, true);
});

function eastOf(lat, lng, meters) {
  var mLng = 111320 * Math.cos(lat * Math.PI / 180);
  return { lat: lat, lng: lng + meters / mLng };
}

function northOf(lat, lng, meters) {
  return { lat: lat + meters / 111320, lng: lng };
}

test("turn prompts, off-route rerouting, and arrival follow the leg", function () {
  var lat = 33.02175;
  var lng = -116.93167;
  var origin = { lat: lat, lng: lng };
  var corner = eastOf(lat, lng, 1600);
  var dest = northOf(corner.lat, corner.lng, 400);
  var coords = [];
  var i;
  for (i = 0; i <= 8; i++) {
    var p = eastOf(lat, lng, 1600 * i / 8);
    coords.push([p.lat, p.lng]);
  }
  for (i = 1; i <= 4; i++) {
    var q = northOf(corner.lat, corner.lng, 400 * i / 4);
    coords.push([q.lat, q.lng]);
  }
  var route = {
    coords: coords,
    meters: 2000,
    seconds: 240,
    standName: "The Coop Farm Stand",
    steps: [
      { type: "depart", modifier: "", name: "Whirlwind Lane", bearing: 90, distance: 1600, startM: 0, endM: 1600 },
      { type: "turn", modifier: "left", name: "Dye Road", bearing: 0, distance: 400, startM: 1600, endM: 2000 },
      { type: "arrive", modifier: "", name: "", bearing: null, distance: 0, startM: 2000, endM: 2000 }
    ]
  };
  assert.equal(L.departPrompt(route), "Head east on Whirlwind Lane.");
  assert.equal(L.roadName("Handlebar Road"), "");
  assert.equal(L.turnClause({ type: "turn", modifier: "left", name: "Handlebar Road" }), "Turn left");
  assert.equal(L.isMiniBarnStop({ name: "Mini Barn Market" }), true);
  assert.equal(L.isMiniBarnStop({ name: "Amor Mi Vida Farm" }), false);
  assert.equal(L.routeUsesHandlebar({ steps: [{ name: "Handlebar Road", type: "turn" }] }), true);
  assert.equal(L.routeUsesHandlebar({ steps: [{ name: "Whirlwind Lane", type: "turn" }] }), false);
  assert.equal(L.arrivesByWhirlwind({
    steps: [
      { type: "turn", name: "Highland Valley Road", distance: 400 },
      { type: "turn", name: "Whirlwind Lane", distance: 200 },
      { type: "arrive", name: "", distance: 0 }
    ]
  }), true);
  assert.equal(L.arrivesByWhirlwind({
    steps: [
      { type: "turn", name: "Handlebar Road", distance: 300 },
      { type: "arrive", name: "", distance: 0 }
    ]
  }), false);
  assert.equal(L.arrivesByWhirlwind({
    steps: [
      { type: "depart", name: "Handlebar Road", distance: 340 },
      { type: "turn", name: "Highland Valley Road", distance: 580 },
      { type: "turn", name: "Whirlwind Lane", distance: 380 },
      { type: "arrive", name: "", distance: 0 }
    ]
  }), true);
  assert.equal(L.voiceLineAllowed(L.avoidHandlebarLine()), true);
  assert.equal(L.voiceLineAllowed("Turn left onto Handlebar Road."), false);
  assert.equal(L.voiceLineAllowed("Head to Red Barn Ranch."), false);
  assert.equal(L.avoidHandlebarLine(), "No Handlebar Road. Make sure to turn onto Whirlwind Lane.");
  var onHandlebar = L.navBanner({
    stepIndex: 0, distanceToManeuver: 340, distanceToEnd: 1300, offMeters: 0, along: 0, total: 1300
  }, {
    avoidHandlebar: true,
    steps: [
      { type: "depart", modifier: "", name: "Handlebar Road", distance: 340, startM: 0, endM: 340 },
      { type: "end of road", modifier: "left", name: "Highland Valley Road", distance: 580, startM: 340, endM: 920 },
      { type: "turn", modifier: "sharp left", name: "Whirlwind Lane", distance: 380, startM: 920, endM: 1300 },
      { type: "turn", modifier: "left", name: "", distance: 8, startM: 1300, endM: 1308 },
      { type: "arrive", name: "", distance: 0, startM: 1308, endM: 1308 }
    ]
  });
  assert.equal(onHandlebar.street, "Turn left onto Highland Valley Road");
  assert.equal(onHandlebar.thenText, "Then turn sharp left onto Whirlwind Lane");
  var onWhirlwind = L.navBanner({
    stepIndex: 2, distanceToManeuver: 320, distanceToEnd: 328, offMeters: 0, along: 980, total: 1308
  }, onHandlebar && {
    avoidHandlebar: true,
    steps: [
      { type: "depart", modifier: "", name: "Handlebar Road", distance: 340, startM: 0, endM: 340 },
      { type: "end of road", modifier: "left", name: "Highland Valley Road", distance: 580, startM: 340, endM: 920 },
      { type: "turn", modifier: "sharp left", name: "Whirlwind Lane", distance: 380, startM: 920, endM: 1300 },
      { type: "turn", modifier: "left", name: "", distance: 8, startM: 1300, endM: 1308 },
      { type: "arrive", name: "", distance: 0, startM: 1308, endM: 1308 }
    ]
  });
  assert.equal(onWhirlwind.street, "Continue on Whirlwind Lane");
  assert.equal(onWhirlwind.thenText, "");
  assert.equal(/turn left$/i.test(onWhirlwind.street), false);
  assert.equal(/17054|red barn/i.test(L.avoidHandlebarLine()), false);

  var spoken = {};
  var said = [];
  function at(eastM, northM) {
    var user = northM
      ? northOf(corner.lat, corner.lng, northM)
      : eastOf(lat, lng, eastM);
    var progress = L.routeProgress(user, route, null);
    L.duePrompts(progress, route, spoken).forEach(function (p) { said.push(p.text); });
    return progress;
  }
  var start = at(0, 0);
  assert.ok(start.distanceToManeuver > 1400);
  assert.deepEqual(said, []);
  at(800, 0);
  assert.deepEqual(said, ["In about half a mile, turn left onto Dye Road."]);
  at(1450, 0);
  assert.equal(said[1], "In about 500 feet, turn left onto Dye Road.");
  at(1575, 0);
  assert.equal(said[2], "Turn left onto Dye Road.");
  var nearEnd = at(0, 320);
  assert.ok(nearEnd.distanceToEnd < L.NAV_ARRIVE_M);
  assert.equal(said[3], "You've arrived at The Coop Farm Stand! Enjoy your visit!");
  at(0, 360);
  assert.equal(said.length, 4);

  var banner = L.navBanner(L.routeProgress(eastOf(lat, lng, 800), route, null), route);
  assert.equal(banner.street, "Turn left onto Dye Road");
  assert.equal(banner.modifier, "left");
  assert.equal(banner.arriving, false);
  assert.equal(banner.thenText, "");
  var twoTurns = {
    coords: route.coords,
    meters: route.meters,
    seconds: route.seconds,
    standName: route.standName,
    steps: [
      route.steps[0],
      { type: "turn", modifier: "left", name: "Dye Road", distance: 200, startM: 1600, endM: 1800 },
      { type: "turn", modifier: "right", name: "Main Street", distance: 200, startM: 1800, endM: 2000 },
      route.steps[2]
    ]
  };
  var earlyBanner = L.navBanner(L.routeProgress(eastOf(lat, lng, 800), twoTurns, null), twoTurns);
  assert.equal(earlyBanner.street, "Turn left onto Dye Road");
  assert.equal(earlyBanner.thenText, "Then turn right onto Main Street");
  assert.equal(banner.head, false);
  assert.equal(L.maneuverArrow(banner), -90);

  var unnamed = {
    coords: route.coords,
    meters: route.meters,
    seconds: route.seconds,
    standName: route.standName,
    steps: [
      { type: "depart", modifier: "left", name: "", bearing: 307, distance: 8, startM: 0, endM: 8 },
      { type: "turn", modifier: "right", name: "Whirlwind Lane", bearing: 32, distance: 1592, startM: 8, endM: 1600 },
      route.steps[1],
      route.steps[2]
    ]
  };
  var leaving = L.navBanner(L.routeProgress(origin, unnamed, null), unnamed);
  assert.equal(leaving.street, "Head northeast on Whirlwind Lane");
  assert.equal(leaving.head, true);
  assert.equal(L.maneuverArrow(leaving), 32);
  assert.equal(leaving.street.indexOf("Coop"), -1);
  assert.equal(L.departPrompt(unnamed), "Head northeast on Whirlwind Lane.");

  assert.equal(L.maneuverArrow({ modifier: "straight" }), 0);
  assert.equal(L.maneuverArrow({ modifier: "slight left" }), -40);
  assert.equal(L.maneuverArrow({ modifier: "left" }), -90);
  assert.equal(L.maneuverArrow({ modifier: "sharp left" }), -135);
  assert.equal(L.maneuverArrow({ modifier: "uturn" }), 180);
  assert.equal(L.maneuverArrow({ modifier: "sharp right" }), 135);
  assert.equal(L.maneuverArrow({ modifier: "right" }), 90);
  assert.equal(L.maneuverArrow({ modifier: "slight right" }), 40);
  assert.equal(L.maneuverArrow({ head: true, bearing: 307 }), 307);
  assert.equal(L.maneuverArrow({ head: true, bearing: -20 }), 340);

  var off = northOf(lat, lng, 90);
  var mid = L.routeProgress(off, route, null);
  assert.ok(mid.offMeters > L.NAV_OFF_M);
  var streak = 0;
  streak = L.offRouteStreak(streak, mid.offMeters, 10);
  streak = L.offRouteStreak(streak, mid.offMeters, 80);
  assert.equal(streak, 1);
  streak = L.offRouteStreak(streak, mid.offMeters, 12);
  streak = L.offRouteStreak(streak, mid.offMeters, 12);
  assert.equal(L.shouldReroute(1, 8000), false);
  assert.equal(L.shouldReroute(streak, 7000), false);
  assert.equal(L.shouldReroute(streak, 8000), true);
  assert.equal(L.offRouteStreak(streak, 10, 10), 0);

  var parsed = L.parseOsrmRoute({
    distance: 2000,
    duration: 240,
    geometry: { coordinates: coords.map(function (c) { return [c[1], c[0]]; }) },
    legs: [{
      steps: [
        { distance: 1600, name: "Whirlwind Lane", maneuver: { type: "depart", location: [lng, lat], bearing_after: 90 } },
        { distance: 400, name: "Dye Road", maneuver: { type: "turn", modifier: "left", location: [corner.lng, corner.lat], bearing_after: 0 } },
        { distance: 0, name: "", maneuver: { type: "arrive", location: [dest.lng, dest.lat] } }
      ]
    }]
  }, "The Coop Farm Stand");
  assert.equal(parsed.steps.length, 3);
  assert.equal(parsed.steps[1].modifier, "left");
  assert.equal(parsed.standName, "The Coop Farm Stand");
  assert.equal(parsed.coords[0][0], lat);

  var saved = L.mergeTourSave({ v: 2, started: true, nav: true, voice: true, order: [], visited: [] }, {
    nav: false,
    voice: false
  });
  assert.equal(saved.nav, false);
  assert.equal(saved.voice, false);
  assert.equal(saved.started, true);
  var prefs = L.navPrefs(saved);
  assert.equal(prefs.nav, false);
  assert.equal(prefs.voice, false);
  assert.equal(L.navPrefs({ started: true }).nav, true);
  assert.equal(L.navPrefs({ started: true }).voice, true);
});

test("planned crawl legs are already saved, and a reroute waits its turn", function () {
  var config = JSON.parse(readFileSync(join(root, "data/crawl2026.json"), "utf8"));
  var cache = JSON.parse(readFileSync(join(root, "data/crawl-routes.json"), "utf8"));
  assert.equal(cache.revealAt, config.revealAt);
  assert.deepEqual((cache.held || []).slice().sort(), [
    "early-light-farms",
    "heart-mama-brew",
    "la-hacienda-farm-stand",
    "little-farm-pets",
    "mmm-farm-stand",
    "sweet-heart-farms",
    "the-lodge"
  ]);
  var westSlugs = config.participants.map(function (p) { return L.slugify(p.name); });
  var eastSlugs = config.routes.east.order.map(function (name) { return L.slugify(name); });
  function has(a, b) {
    assert.ok(cache.routes[a + "|" + b], a + "|" + b);
  }
  var i;
  for (i = 0; i < westSlugs.length - 1; i++) has(westSlugs[i], westSlugs[i + 1]);
  for (i = 0; i < eastSlugs.length - 1; i++) has(eastSlugs[i], eastSlugs[i + 1]);
  for (i = 1; i < westSlugs.length; i++) has(westSlugs[0], westSlugs[i]);
  assert.equal(JSON.stringify(cache).toLowerCase().indexOf("handlebar"), -1);
  var barn = { name: "Mini Barn Market", lat: 33.0217514, lng: -116.9316667 };
  var mid = L.savedRoadCovering(cache, { lat: 33.0205, lng: -116.92869 }, barn);
  assert.ok(mid && mid.anchored);
  assert.ok(mid.meters < 1450 && mid.meters > 1100);
  assert.ok(mid.coords[0][0] > 33.02);
  assert.ok(mid.coords.every(function (c) { return c[0] > 33.0195; }));
  var nearHv = L.savedRoadCovering(cache, { lat: 33.02246, lng: -116.92651 }, barn);
  assert.ok(nearHv && nearHv.meters < 1100 && nearHv.meters > 800);
  var east = L.savedRoadCovering(cache, { lat: 33.0247, lng: -116.9165 }, barn);
  assert.ok(east && east.meters > 2500);
  assert.ok(east.coords[0][0] > 33.024 && east.coords[0][1] > -116.92);
  var leg = L.cachedLeg(cache,
    { crawlName: "Mini Barn Market" },
    { crawlName: "The Coop Farm Stand" });
  assert.ok(leg.coords.length > 2);
  assert.ok(leg.steps.length > 1);
  assert.equal(leg.cached, true);
  assert.equal(leg.standName, "The Coop Farm Stand");
  var plan = L.routeAttemptPlan();
  assert.deepEqual(plan.map(function (p) { return p.provider; }), ["osrm-demo", "osrm-demo", "fossgis"]);
  assert.deepEqual(plan.map(function (p) { return p.wait; }), [0, 1000, 2000]);
  var progress = L.routeProgress({ lat: leg.coords[0][0], lng: leg.coords[0][1] }, leg, null);
  assert.ok(progress.distanceToEnd > 500);

  var barn = { name: "Mini Barn Market", crawlName: "Mini Barn Market", lat: 33.02175, lng: -116.93167 };
  var amor = { name: "Amor Mi Vida Farm", crawlName: "Amor Mi Vida Farm", lat: 33.0367, lng: -116.8238 };
  var atBarn = L.savedLegFromUser(cache, { lat: 33.0219, lng: -116.9316 }, [barn, amor], amor);
  assert.equal(atBarn && atBarn.cached, true);
  assert.equal(L.savedLegFromUser(cache, { lat: 33.05, lng: -116.88 }, [barn, amor], amor), null);
  assert.equal(L.savedLegFromUser(cache, null, [barn, amor], amor), null);
  assert.equal(L.savedLegFromUser(cache, { lat: amor.lat, lng: amor.lng }, [barn, amor], amor), null);
});

test("a directory logo is used in the stamp, and a stand without one falls back to the name", function () {
  var logoStand = {
    name: "Mini Barn Market",
    crawlName: "Mini Barn Market",
    url: "https://www.minibarnmarket.com/",
    logo: "https://minibarnmarket.com/images/logo-fill.png"
  };
  var plain = { name: "Wild Hearts Bakery", url: "https://example.com/visit" };
  assert.equal(L.standLogo(logoStand), "https://minibarnmarket.com/images/logo-fill.png");
  assert.equal(L.standLogo({ name: "Photo", photoUrl: { url: "https://cdn.example.com/a.webp" } }), "https://cdn.example.com/a.webp");
  assert.equal(L.standLogo({ name: "Local", image: "/images/logo.png" }), "/images/logo.png");
  assert.equal(L.standLogo(plain), "");
  assert.equal(L.standLogo({ name: "Bad", logo: "javascript:alert(1)" }), "");
  assert.equal(L.standLogo({ name: "Slip", logo: "/images/../secret.png" }), "");
  assert.equal(L.standLogo(null), "");

  var withLogo = L.stampMarkup(logoStand, { id: "t1" });
  assert.match(withLogo, /STAMPED/);
  assert.match(withLogo, /MINI BARN MARKET/);
  assert.match(withLogo, /CHRISTMAS CRAWL 2026/);
  assert.match(withLogo, /logo-fill\.png/);
  assert.match(withLogo, /fill="#F7F4EA"/);
  var carried = L.matchParticipants(
    [{ name: "Mini Barn Market" }],
    [{ name: "Mini Barn Market", logo: "/images/stands/mini-barn-market.webp" }]
  );
  assert.equal(carried.matched[0].logo, "/images/stands/mini-barn-market.webp");
  var kept = L.matchParticipants(
    [{ name: "Mini Barn Market", logo: "/images/stands/keep.webp" }],
    [{ name: "Mini Barn Market", logo: "/images/stands/other.webp" }]
  );
  assert.equal(kept.matched[0].logo, "/images/stands/keep.webp");
  var bad = L.matchParticipants(
    [{ name: "Mini Barn Market" }],
    [{ name: "Mini Barn Market", logo: "javascript:alert(1)" }]
  );
  assert.equal(bad.matched[0].logo, undefined);
  assert.equal(withLogo.indexOf("self-guided"), -1);
  assert.equal(/\d+ stands/.test(withLogo), false);

  var fallback = L.stampMarkup(plain, { id: "t2" });
  assert.match(fallback, /STAMPED/);
  assert.match(fallback, />Wild Hearts</);
  assert.match(fallback, />Bakery</);
  var coopInk = L.stampMarkup({ crawlName: "The Coop Farm Stand", name: "The Coop" }, { id: "coop" });
  assert.match(coopInk, />The Coop</);
  assert.match(coopInk, />Farm Stand</);
  assert.equal(coopInk.indexOf(">The Coop Farm<"), -1);
  assert.match(fallback, /CHRISTMAS CRAWL 2026/);
  assert.equal(fallback.indexOf("<image"), -1);
  assert.equal(fallback.indexOf("example.com"), -1);

  var broken = L.stampMarkup(logoStand, { id: "t3", forceName: true });
  assert.equal(broken.indexOf("<image"), -1);
  assert.match(broken, />Mini Barn Market</);

  var miniLogo = L.stampMarkup(logoStand, { id: "t4", mini: true });
  var miniName = L.stampMarkup(plain, { id: "t5", mini: true });
  assert.match(miniLogo, /<image /);
  assert.equal(miniName.indexOf("<image"), -1);
  assert.match(miniName, />Wild Hearts</);
  assert.match(miniName, />Bakery</);
  assert.equal(L.stampInitials("The Coop Farm Stand"), "CF");
  assert.equal(L.stampInitials("Olive & Oak Bakery"), "OO");

  var listed = {
    crawlName: "Magnolia Lane Market",
    name: "Magnolia Ln Market",
    stampName: "Magnolia Lane Market Farmstand"
  };
  var magInk = L.stampMarkup(listed, { id: "mag" });
  assert.match(magInk, />Magnolia</);
  assert.match(magInk, />Lane Market</);
  assert.match(magInk, />Farmstand</);
  var sophInk = L.stampMarkup({
    crawlName: "Sophia's Sweet & Savory Kitchen",
    stampName: "Sophia's Sweet & Savory Kitchen"
  }, { id: "soph" });
  assert.match(sophInk, />Sophia's</);
  assert.match(sophInk, />Sweet &amp; Savory</);
  assert.match(sophInk, />Kitchen</);
  assert.equal(sophInk.indexOf(">&"), -1);
  var cornerInk = L.stampMarkup({
    crawlName: "The Corner Coop and Bakery",
    stampName: "The Corner Coop & Bakery"
  }, { id: "corner" });
  assert.match(cornerInk, />The Corner</);
  assert.match(cornerInk, />Coop &amp; Bakery</);
  assert.equal(cornerInk.indexOf(" and "), -1);
  var farmInk = L.stampMarkup({
    crawlName: "California Farm Life",
    stampName: "California Farm Life"
  }, { id: "cfl" });
  assert.match(farmInk, />California</);
  assert.match(farmInk, />Farm Life</);
  assert.equal(farmInk.indexOf("California.farm"), -1);
  var carriedName = L.matchParticipants(
    [{ name: "Magnolia Ln Market" }],
    [{ name: "Magnolia Lane Market", match: "Magnolia Ln Market", stampName: "Magnolia Lane Market Farmstand" }]
  );
  assert.equal(carriedName.matched[0].crawlName, "Magnolia Lane Market");
  assert.equal(carriedName.matched[0].stampName, "Magnolia Lane Market Farmstand");
  assert.equal(carriedName.matched[0].name, "Magnolia Ln Market");
});

test("the host speaks from the tap, and only mentions goods we actually have", function () {
  assert.equal(L.displayName({ stampName: "The Coop", crawlName: "The Coop Farm Stand", name: "The Coop" }), "The Coop Farm Stand");
  assert.equal(L.displayName({ stampName: "MMM Farmstand", crawlName: "MMM Farm Stand", name: "MMM Farmstand" }), "MMM Farm Stand");
  assert.equal(L.displayName({ stampName: "Heartmamabrew", crawlName: "Heart Mama Brew", name: "Heartmamabrew" }), "Heart Mama Brew");
  assert.equal(L.displayName({ stampName: "The Corner Coop & Bakery", crawlName: "The Corner Coop and Bakery", name: "The Corner Coop & Bakery" }), "The Corner Coop and Bakery");
  assert.equal(L.displayName({ stampName: "Magnolia Lane Market Farmstand", crawlName: "Magnolia Lane Market", name: "Magnolia Ln Market" }), "Magnolia Lane Market");
  assert.equal(L.stampMarkup({ crawlName: "The Corner Coop and Bakery", stampName: "The Corner Coop & Bakery" }, { id: "ink" }).indexOf(" and ") === -1, true);
  var welcome = L.welcomeLine("Mini Barn Market", 3200);
  assert.match(welcome, /^Welcome to the Ramona Farm Stand Christmas Crawl!/);
  assert.match(welcome, /Your first stop is Mini Barn Market, about 2 miles away\. Let's go!/);
  assert.equal(welcome.indexOf("self-guided"), -1);
  assert.equal(L.welcomeLine("Mini Barn Market", null),
    "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is Mini Barn Market. Let's go!");
  assert.equal(L.arrivalLine("Wild Hearts Bakery", "bread and pies"),
    "You've arrived at Wild Hearts Bakery! They've got bread and pies.");
  assert.equal(L.arrivalLine("Wild Hearts Bakery", ""),
    "You've arrived at Wild Hearts Bakery! Enjoy your visit!");
  assert.equal(L.stampSpeech("The Coop Farm Stand", 240),
    "Stamped! Next up is The Coop Farm Stand, about 4 minutes.");
  assert.equal(L.stampSpeech("The Coop Farm Stand", null),
    "Stamped! Next up is The Coop Farm Stand.");
  assert.match(L.stampSpeech("", null), /That's every stop!/);
  assert.match(L.stampSpeech("", null), /Merry Christmas!/);
  assert.equal(L.stampSpeech("", null).indexOf("self-guided"), -1);

  var calls = [];
  var heard = false;
  var needTap = false;
  var timers = [];
  function Utterance(text) { this.text = text; }
  var synth = {
    cancel: function () { calls.push("cancel"); },
    resume: function () { calls.push("resume"); },
    speak: function (u) { calls.push("speak:" + u.text); },
    getVoices: function () { return [{ lang: "en-US", name: "Samantha" }, { lang: "en-GB", name: "Daniel" }]; },
    speaking: false,
    paused: true,
    pending: false
  };
  var speaker = L.createSpeaker(synth, Utterance, {
    setTimeout: function (fn, ms) { timers.push({ fn: fn, ms: ms }); return timers.length; },
    clearTimeout: function () {},
    setInterval: function () { return 0; },
    clearInterval: function () {},
    onStart: function () { heard = true; },
    onNeedTap: function () { needTap = true; }
  });
  var line = L.welcomeLine("Mini Barn Market", null);
  function onClick() {
    speaker.speak(line, { gesture: true, force: true });
  }
  onClick();
  assert.deepEqual(calls, ["cancel", "resume", "speak:" + line]);
  assert.equal(speaker.held()[0].voice.name, "Samantha");
  assert.equal(speaker.held()[0].rate, 1);
  assert.equal(timers[0].ms, 1500);
  timers[0].fn();
  assert.equal(needTap, true);
  assert.equal(heard, false);
  speaker.held()[0].onstart();
  assert.equal(heard, true);
});

test("neural clips cover the real cues and drop an unknown street", function () {
  assert.equal(L.voiceClipId("Turn left."), L.voiceClipId("  Turn   left. "));
  assert.notEqual(L.voiceClipId("Turn left."), L.voiceClipId("Turn right."));
  assert.match(L.voiceClipId("Turn left."), /^[0-9a-f]{16}$/);
  assert.equal(L.voiceLineAllowed("a self-guided drive"), false);
  assert.equal(L.voiceLineAllowed("Turn left onto Main Street."), true);
  assert.equal(L.stampSpeech("", null).indexOf("self-guided"), -1);

  function catalog(lines) {
    var has = {};
    lines.forEach(function (line) { has[L.voiceClipId(line)] = 1; });
    return function (id) { return !!has[id]; };
  }

  var welcome = L.welcomeLine("Mini Barn Market", 3200);
  var exact = catalog([welcome]);
  assert.deepEqual(L.planVoice(welcome, exact), [welcome]);

  var split = catalog([
    "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is Mini Barn Market.",
    "About 2 miles away. Let's go!"
  ]);
  assert.deepEqual(L.planVoice(welcome, split), [
    "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is Mini Barn Market.",
    "About 2 miles away. Let's go!"
  ]);

  var unknownName = catalog([
    "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the next stop. Let's go!"
  ]);
  assert.deepEqual(L.planVoice(L.welcomeLine("Not A Real Stand", null), unknownName), [
    "Welcome to the Ramona Farm Stand Christmas Crawl! Your first stop is the next stop. Let's go!"
  ]);

  var turns = catalog([
    "In about 500 feet, turn right.",
    "Turn right.",
    "Turn left.",
    "In about half a mile, bear left."
  ]);
  assert.deepEqual(L.planVoice("In about 500 feet, turn right onto Nowhere Road.", turns), [
    "In about 500 feet, turn right."
  ]);
  assert.deepEqual(L.planVoice("Turn left onto Nowhere Road.", turns), ["Turn left."]);
  assert.deepEqual(L.planVoice("In about half a mile, bear left onto Nowhere Road.", turns), [
    "In about half a mile, bear left."
  ]);
  L.planVoice("In about 500 feet, turn right onto Nowhere Road.", turns).forEach(function (line) {
    assert.equal(turns(L.voiceClipId(line)), true);
    assert.equal(line.indexOf("Nowhere"), -1);
  });
  assert.deepEqual(L.planVoice("Totally unknown sentence.", turns), []);

  var arrive = catalog([
    "You've arrived at Wild Hearts Bakery! Enjoy your visit!",
    "You've arrived at this stand! Enjoy your visit!"
  ]);
  assert.deepEqual(
    L.planVoice("You've arrived at Wild Hearts Bakery! They've got bread and pies.", arrive),
    ["You've arrived at Wild Hearts Bakery! Enjoy your visit!"]
  );
  assert.equal(
    L.planVoice("You've arrived at Wild Hearts Bakery! They've got bread and pies.", arrive).join(" ").indexOf("bread"),
    -1
  );

  var stamp = catalog([
    "Stamped! Next up is Mini Barn Market.",
    "About 4 minutes."
  ]);
  assert.deepEqual(L.planVoice(L.stampSpeech("Mini Barn Market", 240), stamp), [
    "Stamped! Next up is Mini Barn Market.",
    "About 4 minutes."
  ]);

  var route = {
    meters: 2000,
    seconds: 240,
    standName: "The Coop Farm Stand",
    steps: [
      { type: "depart", modifier: "", name: "Whirlwind Lane", bearing: 90, distance: 1600, startM: 0, endM: 1600 },
      { type: "turn", modifier: "left", name: "Dye Road", bearing: 0, distance: 400, startM: 1600, endM: 2000 },
      { type: "arrive", modifier: "", name: "", bearing: null, distance: 0, startM: 2000, endM: 2000 }
    ]
  };
  var cues = L.legVoiceLines(route);
  assert.ok(cues.indexOf("Head east on Whirlwind Lane.") >= 0);
  assert.ok(cues.indexOf("Turn left onto Dye Road.") >= 0);
  assert.ok(cues.indexOf("In about 500 feet, turn left onto Dye Road.") >= 0);
  assert.ok(cues.indexOf("In about half a mile, turn left onto Dye Road.") >= 0);
  assert.ok(cues.indexOf("You've arrived at The Coop Farm Stand! Enjoy your visit!") >= 0);
  cues.forEach(function (line) { assert.equal(L.voiceLineAllowed(line), true); });
});

test("the clip queue unlocks on the tap, paces the next line, and mute stops it", function () {
  var events = [];
  var timers = [];
  var seq = 0;
  var live = null;
  function later(fn, ms) {
    var id = ++seq;
    timers.push({ id: id, fn: fn, ms: ms });
    return id;
  }
  function drop(id) {
    timers = timers.filter(function (t) { return t.id !== id; });
  }
  function fire() {
    var t = timers.shift();
    if (t) t.fn();
  }
  var speaker = L.createClipSpeaker({
    gapMs: 170,
    plan: function (text) {
      if (text === "pair") return ["one", "two"];
      return text ? [text] : [];
    },
    setTimeout: later,
    clearTimeout: drop,
    unlock: function () { events.push("unlock"); },
    stop: function () { events.push("stop"); if (live) live.killed = true; },
    play: function (text, ev) {
      events.push("play:" + text + (ev.gesture ? ":gesture" : ""));
      if (text === "blocked") return false;
      live = { killed: false, end: ev.onEnd, start: ev.onStart };
      ev.onStart();
      return true;
    },
    onStart: function () { events.push("started"); },
    onNeedTap: function () { events.push("need-tap"); }
  });

  speaker.speak("pair", { gesture: true });
  assert.ok(events.indexOf("unlock") >= 0);
  assert.ok(events.indexOf("unlock") < events.indexOf("play:one:gesture"));
  assert.ok(events.indexOf("started") > events.indexOf("play:one:gesture"));
  assert.equal(timers.length, 0);
  live.end();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 170);
  speaker.cancel();
  assert.ok(events.indexOf("stop") >= 0);
  assert.equal(timers.length, 0);
  var plays = events.filter(function (e) { return e.indexOf("play:") === 0; });
  assert.deepEqual(plays, ["play:one:gesture"]);

  events.length = 0;
  speaker.speak("keep", { gesture: true });
  speaker.speak("next");
  assert.deepEqual(events.filter(function (e) { return e.indexOf("play:") === 0; }), ["play:keep:gesture"]);
  live.end();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 170);
  fire();
  assert.ok(events.indexOf("play:next") >= 0);

  events.length = 0;
  speaker.speak("blocked", { gesture: true });
  assert.ok(events.indexOf("need-tap") >= 0);
  assert.equal(events.filter(function (e) { return e.indexOf("play:") === 0; }).length, 1);
});

test("a suspended context keeps the welcome line and asks for a tap", function () {
  var events = [];
  var plays = 0;
  var speaker = L.createClipSpeaker({
    plan: function (text) { return [text]; },
    setTimeout: function () { return 1; },
    clearTimeout: function () {},
    unlock: function () { events.push("unlock"); },
    stop: function () { events.push("stop"); },
    play: function (text, ev) {
      plays += 1;
      events.push("play:" + text);
      if (plays === 1) {
        ev.onBlocked();
        return true;
      }
      ev.onStart();
      return true;
    },
    onStart: function () { events.push("started"); },
    onNeedTap: function () { events.push("need-tap"); }
  });
  speaker.speak("Welcome.", { gesture: true });
  assert.ok(events.indexOf("need-tap") >= 0);
  assert.equal(events.indexOf("started"), -1);
  assert.equal(speaker.pending(), "Welcome.");
  events.length = 0;
  assert.equal(speaker.retry(), true);
  assert.ok(events.indexOf("unlock") < events.indexOf("play:Welcome."));
  assert.ok(events.indexOf("started") >= 0);
  assert.equal(speaker.pending(), null);
});

test("recorded nav audio is real, lightweight, and does not name held stands", function () {
  var hidden = [
    "Sweet Heart Farms", "Heart Mama Brew", "Heartmamabrew", "Early Light Farms",
    "Little Farm Pets", "La Hacienda Farm Stand", "MMM Farm Stand", "MMM Farmstand",
    "The Lodge", "17753 Dos Picos", "sweetheartfarmss", "heartmamabrew"
  ];
  var manifestPath = join(root, "data/nav-voice.json");
  var manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  var gate = readFileSync(join(root, "netlify/edge-functions/crawl-voice-gate.js"), "utf8");
  var logic = readFileSync(join(root, "js/crawl-logic.js"), "utf8");
  var tour = readFileSync(join(root, "js/crawl-tour.js"), "utf8");
  var builder = readFileSync(join(root, "tools/build-nav-voice.mjs"), "utf8");
  var speakerPy = readFileSync(join(root, "tools/speak-nav-voice.py"), "utf8");
  var mapHtml = readFileSync(join(root, "crawl2026/map.html"), "utf8");
  var files = readdirSync(join(root, "audio/nav")).filter(function (name) { return /\.mp3$/i.test(name); });
  var publicText = [
    JSON.stringify(manifest), gate, logic, tour, builder, speakerPy, mapHtml, files.join("\n")
  ].join("\n");
  hidden.forEach(function (name) {
    assert.equal(publicText.indexOf(name), -1, name);
  });
  assert.equal(manifest.voice, "en-US-AvaMultilingualNeural");
  assert.equal(logic.indexOf("speechSynthesis"), -1);
  assert.equal(tour.indexOf("speechSynthesis"), -1);

  assert.equal(Object.prototype.hasOwnProperty.call(manifest, "held"), false);
  var welcome = L.welcomeLine("Mini Barn Market", null);
  var wid = L.voiceClipId(welcome);
  assert.ok(manifest.clips[wid] > 400);
  var secret = L.welcomeLine("Sweet Heart Farms", null);
  var sid = L.voiceClipId(secret);
  assert.equal(manifest.clips[sid], undefined);
  assert.ok(gate.indexOf('"' + sid + '"') >= 0);
  assert.equal(JSON.stringify(manifest).indexOf(sid), -1);
  assert.equal(JSON.stringify(manifest).indexOf("Sweet Heart Farms"), -1);
  var gateIds = [];
  var block = gate.split("nav-voice-held:start")[1].split("nav-voice-held:end")[0];
  block.replace(/"([0-9a-f]{16})"/g, function (_, id) { gateIds.push(id); });
  assert.ok(gateIds.length > 50);
  var manifestText = JSON.stringify(manifest);
  gateIds.forEach(function (id) {
    assert.equal(manifest.clips[id], undefined, id);
    assert.equal(manifestText.indexOf(id), -1, id);
    assert.ok(statSync(join(root, "audio/nav", id + ".mp3")).size > 700);
  });

  var ids = Object.keys(manifest.clips);
  assert.equal(files.length, ids.length + gateIds.length);
  assert.ok(ids.length > 400);
  var total = 0;
  ids.forEach(function (id) {
    assert.match(id, /^[0-9a-f]{16}$/);
    var file = join(root, "audio/nav", id + ".mp3");
    var size = statSync(file).size;
    assert.ok(size > 700, id);
    total += size;
    var head = readFileSync(file).subarray(0, 4);
    var sync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    assert.equal(sync, true, id);
    var blob = readFileSync(file).toString("latin1");
    hidden.forEach(function (name) {
      assert.equal(blob.indexOf(name), -1, id + " " + name);
    });
  });
  assert.ok(total < 24 * 1024 * 1024, "audio is " + total + " bytes");

  function ff(args) {
    return spawnSync("ffmpeg", args, { encoding: "utf8" });
  }
  var welcomeDecode = ff(["-v", "error", "-i", join(root, "audio/nav", wid + ".mp3"), "-f", "null", "-"]);
  assert.equal(welcomeDecode.status, 0, welcomeDecode.stderr);
  var secretDecode = ff(["-v", "error", "-i", join(root, "audio/nav", sid + ".mp3"), "-f", "null", "-"]);
  assert.equal(secretDecode.status, 0, secretDecode.stderr);
  var volumeRun = ff(["-v", "info", "-i", join(root, "audio/nav", wid + ".mp3"), "-af", "volumedetect", "-f", "null", "-"]);
  var volume = (volumeRun.stdout || "") + (volumeRun.stderr || "");
  var mean = volume.match(/mean_volume:\s*(-?\d+(?:\.\d+)?) dB/);
  assert.ok(mean, volume);
  assert.ok(Number(mean[1]) > -40, mean[1]);

  var planned = L.planVoice(welcome, function (id) { return manifest.clips[id] != null; });
  assert.deepEqual(planned, [welcome]);
  var offRoute = L.planVoice("In about 500 feet, turn right onto Nowhere Road.", function (id) {
    return manifest.clips[id] != null;
  });
  assert.deepEqual(offRoute, ["In about 500 feet, turn right."]);
});
