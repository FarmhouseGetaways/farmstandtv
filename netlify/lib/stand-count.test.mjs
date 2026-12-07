import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyStandCount, countStands, STAND_COUNT_TOKEN } from "./stand-count.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const standsPath = join(root, "data/stands.json");

test("every stand in the directory counts, whichever town it is in", function () {
  const data = {
    stands: [
      { name: "A", address: "1 Oak, Ramona, CA 92065" },
      { name: "B", address: "2 Spur, Alpine, CA 91901" },
      { name: "C", address: "3 Road, Poway, CA 92064" },
      { name: "D", address: "4 Highway, Santa Ysabel, CA 92070" },
    ],
  };
  assert.equal(countStands(data), 4);
  assert.equal(countStands(data.stands), 4);
  assert.equal(countStands({ stands: [null, { name: "E" }] }), 1);
});

test("adding a stand outside Ramona raises the exact count, then the file is restored", function () {
  const original = readFileSync(standsPath, "utf8");
  const before = countStands(JSON.parse(original));
  assert.ok(before > 0);
  try {
    const data = JSON.parse(original);
    data.stands.push({
      name: "ZZ Test Stand",
      address: "9 Test Spur, Alpine, CA 91901",
      lat: 32.84,
      lng: -116.76,
    });
    writeFileSync(standsPath, JSON.stringify(data, null, 2) + "\n");
    const reread = JSON.parse(readFileSync(standsPath, "utf8"));
    const after = countStands(reread);
    assert.equal(after, before + 1);
    assert.equal(
      reread.stands.filter(function (s) { return s.name === "ZZ Test Stand"; }).length,
      1
    );

    const filled = applyStandCount(
      STAND_COUNT_TOKEN + " farm stands sit on this plateau, and the number keeps moving. " +
        STAND_COUNT_TOKEN + " farm stands in and around Ramona.",
      after
    );
    assert.equal(
      filled,
      after + " farm stands sit on this plateau, and the number keeps moving. " +
        after + " farm stands in and around Ramona."
    );
    assert.equal(filled.includes(STAND_COUNT_TOKEN), false);
    assert.equal(/self-guided/i.test(filled), false);
    assert.equal(/which is home to/i.test(filled), false);
  } finally {
    writeFileSync(standsPath, original);
  }
  assert.equal(readFileSync(standsPath, "utf8"), original);
});

test("one stand is singular, and a missing count is left untouched", function () {
  assert.equal(
    applyStandCount(STAND_COUNT_TOKEN + " farm stands in and around Ramona", 1),
    "1 farm stand in and around Ramona"
  );
  assert.equal(
    applyStandCount(STAND_COUNT_TOKEN + " farm stands sit on this plateau", 1),
    "1 farm stand sits on this plateau"
  );
  assert.equal(
    applyStandCount(STAND_COUNT_TOKEN + " farm stands in and around Ramona", 0).includes(STAND_COUNT_TOKEN),
    true
  );
});

test("the pages carry the full-directory wording and do not hardcode a count", function () {
  const pages = ["index.html", "maps.html"].map(function (name) {
    return readFileSync(join(root, name), "utf8");
  });
  const home = pages[0];
  const map = pages[1];
  const around = STAND_COUNT_TOKEN + " farm stands in and around Ramona";

  for (const html of pages) {
    assert.equal(/self-guided/i.test(html), false);
    assert.equal(/which is home to/i.test(html), false);
    assert.equal(/more than thirty/i.test(html), false);
    assert.equal(/\d+\s+farm stands/i.test(html), false);
    assert.ok(html.includes('name="description"'));
    assert.ok(html.includes('property="og:description"'));
    assert.ok(html.includes('name="twitter:description"'));
    assert.ok(html.includes("application/ld+json"));
    assert.ok(html.includes(around));
  }

  assert.ok(map.includes(STAND_COUNT_TOKEN + " farm stands sit on this plateau, and the number keeps moving."));
  assert.ok(home.includes(around + ", all on one map"));
  assert.ok(home.includes("A show and a map of " + around + "."));
  assert.ok(map.includes('"' + around + ', on one map."'));

  const shown = applyStandCount(home + "\n" + map, 41);
  assert.match(shown, /41 farm stands sit on this plateau, and the number keeps moving\./);
  assert.match(shown, /41 farm stands in and around Ramona, all on one map/);
  assert.match(shown, /41 farm stands in and around Ramona\. A show about the farm stands nobody put on a map/);
  assert.match(shown, /A show and a map of 41 farm stands in and around Ramona\./);
  assert.match(shown, /41 farm stands in and around Ramona, on one map\./);
  assert.equal(shown.includes(STAND_COUNT_TOKEN), false);
  assert.equal(/self-guided/i.test(shown), false);
  assert.equal(/which is home to/i.test(shown), false);
});
