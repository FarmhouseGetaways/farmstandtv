import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deliverRecap, prepareRecap, DEFAULT_FROM } from "./recap-email.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const before = Date.parse("2026-12-18T06:59:00-08:00");
const after = Date.parse("2026-12-18T07:01:00-08:00");

function card(extra) {
  return Object.assign({
    email: "Visitor@Example.com",
    names: ["Mini Barn Market", "Indian Iron Farms"],
    ms: 12 * 60000,
    meters: 1609.344,
    side: "West",
    first: "Mini Barn Market",
    last: "Indian Iron Farms",
    finishedAll: false,
    promo: "The Lodge",
    preview: "",
  }, extra || {});
}

test("a recap letter uses the card and leaves the retreat out before the reveal", function () {
  const early = prepareRecap(card(), before);
  assert.equal(early.ok, true);
  assert.equal(early.to, "visitor@example.com");
  assert.match(early.html, /Merry Christmas! You collected 2 stamps/);
  assert.match(early.html, /Christmas Crawl Explorer/);
  assert.match(early.html, /Mini Barn Market/);
  assert.match(early.html, /Indian Iron Farms/);
  assert.match(early.html, /12 min/);
  assert.match(early.html, /1\.0 mi/);
  assert.match(early.html, /West side/);
  assert.match(early.text, /https:\/\/farmstand\.tv\/crawl2026/);
  assert.match(early.html, /farmstand\.tv/);
  assert.match(early.html, /Mini Barn Market · Crawl HQ/);
  assert.match(early.html, /Farmhouse Getaways/);
  assert.match(early.html, /crawl-2026-qr\.png/);
  assert.equal(early.html.indexOf("The Lodge"), -1);
  assert.equal(early.text.indexOf("The Lodge"), -1);
  assert.equal(early.html.indexOf("self-guided"), -1);
  assert.equal(early.html.indexOf("Red Barn"), -1);
});

test("the retreat line follows the stand name on the preview and after the reveal", function () {
  const preview = prepareRecap(card({ preview: "h4k9mq2x" }), before);
  assert.match(preview.html, /The Lodge · Mountain retreat pop-up/);
  const opened = prepareRecap(card({ promo: "The Lodge", preview: "" }), after);
  assert.match(opened.html, /The Lodge · Mountain retreat pop-up/);
  const wrong = prepareRecap(card({ promo: "Pop-up stand", preview: "h4k9mq2x" }), before);
  assert.equal(wrong.html.indexOf("The Lodge"), -1);
  const none = prepareRecap(card({ names: [] }), before);
  assert.match(none.html, /Merry Christmas! Thanks for crawling with us\./);
});

test("a bad address is refused and a script cannot ride in on a stand name", function () {
  assert.equal(prepareRecap(card({ email: "not an email" }), before).status, 400);
  const messy = prepareRecap(card({
    names: ["Mini Barn <script>alert(1)</script>"],
    first: "Mini Barn <script>",
  }), before);
  assert.equal(messy.html.indexOf("<script>"), -1);
  assert.match(messy.html, /Mini Barn/);
});

test("nothing is called sent unless Resend accepts it", async function () {
  let calls = 0;
  const missing = await deliverRecap(card(), { now: before, fetchImpl: () => { calls += 1; } });
  assert.equal(missing.status, 503);
  assert.equal(missing.sent, undefined);
  assert.equal(calls, 0);

  const refused = await deliverRecap(card(), {
    now: before,
    key: "test-key",
    fetchImpl: async () => ({ ok: false, status: 422, text: async () => "no" }),
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.sent, undefined);

  let sentBody = null;
  const accepted = await deliverRecap(card({ preview: "h4k9mq2x" }), {
    now: before,
    key: "test-key",
    fetchImpl: async (url, init) => {
      sentBody = { url, init };
      return { ok: true, status: 200, text: async () => "{}" };
    },
  });
  assert.equal(accepted.sent, true);
  assert.equal(sentBody.url, "https://api.resend.com/emails/batch");
  const payload = JSON.parse(sentBody.init.body);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].from, DEFAULT_FROM);
  assert.deepEqual(payload[0].to, ["visitor@example.com"]);
  assert.equal(payload[0].reply_to, "farmstandtv@gmail.com");
  assert.match(payload[0].html, /The Lodge · Mountain retreat pop-up/);
  assert.equal(sentBody.init.headers.Authorization, "Bearer test-key");
});

test("the public page does not carry a mail app link or the retreat name", function () {
  const tour = readFileSync(join(root, "js/crawl-tour.js"), "utf8");
  const map = readFileSync(join(root, "crawl2026/map.html"), "utf8");
  assert.equal(tour.indexOf("mailto:"), -1);
  assert.equal(tour.indexOf("The Lodge"), -1);
  assert.equal(map.indexOf("The Lodge"), -1);
  assert.match(map, /id="recap-email"/);
  assert.match(map, /id="recap-send"/);
});
