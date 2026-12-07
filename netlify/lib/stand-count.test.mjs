import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyStandCount,
  countRamonaStands,
  isRamonaStand,
  STAND_COUNT_TOKEN,
} from "./stand-count.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const standsPath = join(root, "data/stands.json");

test("Ramona is the city, not a street in another town", function () {
  assert.equal(isRamonaStand({ address: "2176 Ramona St, Ramona, CA 92065" }), true);
  assert.equal(isRamonaStand({ address: "17066 Whirlwind ln, Ramona CA 92065" }), true);
  assert.equal(isRamonaStand({ address: "100 Ramona St, San Diego, CA 92101" }), false);
  assert.equal(isRamonaStand({ address: "5178 Japatul Spur Alpine, CA 91901" }), false);
  assert.equal(isRamonaStand({ address: "25700 Highway 79, Santa Ysabel, CA 92070" }), false);
  assert.equal(isRamonaStand({ address: "Mountain road Poway, CA 92064" }), false);
  assert.equal(isRamonaStand({ city: "Ramona", address: "no street yet" }), true);
  assert.equal(isRamonaStand({ city: "Alpine", address: "1 Main, Ramona, CA 92065" }), false);
});

test("adding a Ramona stand to the directory data raises the exact count, then the file is restored", function () {
  const original = readFileSync(standsPath, "utf8");
  const before = countRamonaStands(JSON.parse(original));
  assert.ok(before > 0);
  try {
    const data = JSON.parse(original);
    data.stands.push({
      name: "ZZ Test Stand",
      address: "1 Test Lane, Ramona, CA 92065",
      lat: 33.04,
      lng: -116.87,
    });
    writeFileSync(standsPath, JSON.stringify(data, null, 2) + "\n");
    const reread = JSON.parse(readFileSync(standsPath, "utf8"));
    const after = countRamonaStands(reread);
    assert.equal(after, before + 1);
    assert.equal(
      reread.stands.filter(function (s) { return s.name === "ZZ Test Stand"; }).length,
      1
    );

    const filled = applyStandCount(
      STAND_COUNT_TOKEN + " farm stands sit on this plateau, and the number keeps moving. " +
        "Ramona, which is home to " + STAND_COUNT_TOKEN + " farm stands.",
      after
    );
    assert.equal(
      filled,
      after + " farm stands sit on this plateau, and the number keeps moving. " +
        "Ramona, which is home to " + after + " farm stands."
    );
    assert.equal(filled.includes(STAND_COUNT_TOKEN), false);
    assert.equal(filled.includes(String(before)), false);
    assert.equal(/self-guided/i.test(filled), false);
    assert.equal(/more than/i.test(filled), false);
  } finally {
    writeFileSync(standsPath, original);
  }
  assert.equal(readFileSync(standsPath, "utf8"), original);
});

test("a stand outside Ramona does not change the count", function () {
  const data = JSON.parse(readFileSync(standsPath, "utf8"));
  const before = countRamonaStands(data);
  data.stands.push({ name: "ZZ Alpine", address: "9 Spur, Alpine, CA 91901" });
  assert.equal(countRamonaStands(data), before);
});

test("one stand is singular, and a missing count is left untouched", function () {
  assert.equal(
    applyStandCount("home to " + STAND_COUNT_TOKEN + " farm stands", 1),
    "home to 1 farm stand"
  );
  assert.equal(
    applyStandCount(STAND_COUNT_TOKEN + " farm stands sit on this plateau", 1),
    "1 farm stand sits on this plateau"
  );
  assert.equal(applyStandCount("home to " + STAND_COUNT_TOKEN + " farm stands", 0).includes(STAND_COUNT_TOKEN), true);
});

test("the pages carry the token and do not hardcode a stand count", function () {
  const pages = ["index.html", "maps.html"].map(function (name) {
    return readFileSync(join(root, name), "utf8");
  });
  const home = pages[0];
  const map = pages[1];

  for (const html of pages) {
    assert.equal(/self-guided/i.test(html), false);
    assert.equal(/more than thirty/i.test(html), false);
    assert.equal(/\d+\s+farm stands/i.test(html), false);
    assert.ok(html.includes('name="description"'));
    assert.ok(html.includes('property="og:description"'));
    assert.ok(html.includes('name="twitter:description"'));
    assert.ok(html.includes("application/ld+json"));
    assert.ok(html.includes("Ramona, which is home to " + STAND_COUNT_TOKEN + " farm stands"));
  }

  assert.ok(map.includes(STAND_COUNT_TOKEN + " farm stands sit on this plateau, and the number keeps moving."));
  assert.ok(home.includes("Ramona, which is home to " + STAND_COUNT_TOKEN + " farm stands, all on one map"));

  const shown = applyStandCount(map, 43);
  assert.match(shown, /43 farm stands sit on this plateau, and the number keeps moving\./);
  assert.match(shown, /Ramona, which is home to 43 farm stands/);
  assert.equal(shown.includes(STAND_COUNT_TOKEN), false);
  assert.equal(/self-guided/i.test(shown), false);
});
