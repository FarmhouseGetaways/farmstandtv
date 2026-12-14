import test from "node:test";
import assert from "node:assert/strict";
import handler from "../crawl-lineup.mjs";
import config from "../../../data/crawl2026.json" with { type: "json" };

const KEY = "h4k9mq2x";

function req(url, referer) {
  return new Request(url, referer ? { headers: { referer } } : undefined);
}

test("the lineup stays shut on the public page until launch", async function () {
  const was = config.showStands;
  config.showStands = false;
  process.env.CRAWL2026_LINEUP = JSON.stringify([{ name: "Secret Stop", lat: 33, lng: -116 }]);
  try {
    const closed = await handler(req("https://farmstand.tv/.netlify/functions/crawl-lineup"));
    assert.equal((await closed.json()).participants, null);
    assert.match(closed.headers.get("cache-control"), /no-store/);

    const wrong = await handler(req("https://farmstand.tv/.netlify/functions/crawl-lineup?k=nope"));
    assert.equal((await wrong.json()).participants, null);

    process.env.CRAWL2026_LINEUP = JSON.stringify({ participants: [{ name: "Secret Stop" }] });
    const preview = await handler(req("https://farmstand.tv/.netlify/functions/crawl-lineup?k=" + KEY));
    const body = await preview.json();
    assert.equal(body.participants.length, 1);
    assert.equal(body.participants[0].name, "Secret Stop");

    process.env.CRAWL2026_LINEUP = JSON.stringify([{ name: "Secret Stop" }]);
    const referred = await handler(req(
      "https://farmstand.tv/.netlify/functions/crawl-lineup",
      "https://farmstand.tv/crawl2026-preview-" + KEY + "/map"
    ));
    assert.equal((await referred.json()).participants[0].name, "Secret Stop");

    process.env.CRAWL2026_LINEUP = "{not json";
    const broken = await handler(req("https://farmstand.tv/.netlify/functions/crawl-lineup?k=" + KEY));
    assert.equal((await broken.json()).participants, null);

    config.showStands = true;
    process.env.CRAWL2026_LINEUP = JSON.stringify([{ name: "Secret Stop" }]);
    const open = await handler(req("https://farmstand.tv/.netlify/functions/crawl-lineup"));
    assert.equal((await open.json()).participants[0].name, "Secret Stop");
  } finally {
    config.showStands = was;
    delete process.env.CRAWL2026_LINEUP;
  }
});
