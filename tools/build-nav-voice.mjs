#!/usr/bin/env node
/* Builds the Christmas Crawl navigation voice.

   Reads the lineup and the saved East/West legs, records each spoken
   line with tools/speak-nav-voice.py (Edge neural TTS, no key), and
   writes mono MP3 clips plus data/nav-voice.json.

   Clip filenames are hashes of the line. Stands marked hold are listed
   only as hashes in the manifest and in the edge gate. This script
   must not write the line text into the repo.

   Re-run when the spoken lines or data/crawl-routes.json change:
     node tools/build-nav-voice.mjs
   --dry prints counts and does not record.
*/

import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const L = require(join(root, "js/crawl-logic.js"));
const dry = process.argv.indexOf("--dry") !== -1;

const VOICE = "en-US-AvaMultilingualNeural";
const RATE = "-5%";
const PITCH = "-2Hz";
const GAP_MS = 170;

function readJson(name) {
  return JSON.parse(readFileSync(join(root, name), "utf8"));
}

function participantBySlug(config, slug) {
  var list = config.participants || [];
  var i, j, p, keys;
  for (i = 0; i < list.length; i++) {
    p = list[i];
    keys = [p && p.name, p && p.match, p && p.stampName, p && p.instagram];
    for (j = 0; j < keys.length; j++) {
      if (keys[j] && L.slugify(keys[j]) === slug) return p;
    }
  }
  return null;
}

function displayOf(p) {
  if (!p) return "";
  return L.displayName({
    stampName: p.stampName,
    crawlName: p.name,
    name: p.name
  });
}

function heldNeedles(config) {
  var out = [];
  (config.participants || []).forEach(function (p) {
    if (!p || !p.hold) return;
    [p.name, p.match, p.stampName, p.instagram].forEach(function (v) {
      var s = String(v || "").trim().toLowerCase();
      if (s.length >= 4) out.push(s);
    });
  });
  return out;
}

function lineHeld(text, needles) {
  var low = String(text || "").toLowerCase();
  var i;
  for (i = 0; i < needles.length; i++) {
    if (low.indexOf(needles[i]) !== -1) return true;
  }
  return false;
}

function distanceLabels() {
  var seen = Object.create(null);
  var labels = [];
  function add(meters) {
    var label = L.spokenDistance(meters);
    if (!label || seen[label]) return;
    seen[label] = 1;
    labels.push(label);
  }
  var ft, m;
  for (ft = 50; ft <= 600; ft += 25) add(ft / 3.28084);
  for (m = 0.1; m <= 15.02; m += 0.02) add(m * 1609.344);
  return labels;
}

function collect(config, cache, stands) {
  var lines = [];
  var seen = Object.create(null);
  function add(text) {
    var line = String(text || "").replace(/\s+/g, " ").trim();
    if (!line || seen[line]) return;
    if (!L.voiceLineAllowed(line)) {
      throw new Error("disallowed voice line " + L.voiceClipId(line));
    }
    seen[line] = 1;
    lines.push(line);
  }
  function addAll(list) {
    (list || []).forEach(add);
  }

  addAll(L.fixedVoiceLines());
  addAll(L.genericManeuverLines());
  addAll(L.minuteVoiceLines(45));
  addAll(L.distanceVoiceLines(distanceLabels()));
  ["the next stop", "the first stop", "this stand"].forEach(function (name) {
    addAll(L.standVoiceLines(name));
  });

  (config.participants || []).forEach(function (p) {
    if (!p) return;
    var spoken = displayOf(p);
    [spoken, p.name, p.match, p.stampName].forEach(function (name) {
      if (name) addAll(L.standVoiceLines(name));
    });
    var sells = String(p.sells || "").replace(/\s+/g, " ").trim();
    if (sells && sells.length <= 80 && spoken) add(L.arrivalLine(spoken, sells));
  });

  var found = L.matchParticipants((stands && stands.stands) || [], config.participants || []);
  (found.matched || []).forEach(function (s) {
    var spoken = L.displayName(s);
    if (spoken) addAll(L.standVoiceLines(spoken));
    if (s.crawlName) addAll(L.standVoiceLines(s.crawlName));
    if (s.name) addAll(L.standVoiceLines(s.name));
    var sells = String(s.sells || "").replace(/\s+/g, " ").trim();
    if (sells && sells.length <= 80 && spoken) add(L.arrivalLine(spoken, sells));
  });

  Object.keys(cache.routes || {}).forEach(function (key) {
    var leg = cache.routes[key];
    var slug = String(key).split("|")[1] || "";
    var dest = participantBySlug(config, slug);
    var spoken = displayOf(dest);
    var route = {
      coords: leg.coords,
      meters: leg.meters,
      seconds: leg.seconds,
      steps: leg.steps || [],
      standName: spoken,
      fallback: false,
      sells: ""
    };
    addAll(L.legVoiceLines(route));
    if (!spoken) return;
    add(L.welcomeLine(spoken, leg.meters));
    add(L.headingLine(spoken, leg.seconds));
    add(L.stampSpeech(spoken, leg.seconds));
    if (dest && dest.name && dest.name !== spoken) {
      add(L.welcomeLine(dest.name, leg.meters));
      add(L.headingLine(dest.name, leg.seconds));
      add(L.stampSpeech(dest.name, leg.seconds));
    }
  });

  return lines;
}

function run(cmd, args) {
  return new Promise(function (resolve, reject) {
    var child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    var err = "";
    child.stdout.on("data", function () {});
    child.stderr.on("data", function (d) { err += d; });
    child.on("error", reject);
    child.on("close", function (code) {
      if (code === 0) resolve(err);
      else reject(new Error(cmd + " exited " + code + " " + err.slice(0, 400)));
    });
  });
}

async function pool(items, limit, fn) {
  var next = 0;
  async function worker() {
    while (next < items.length) {
      var i = next++;
      await fn(items[i], i);
    }
  }
  var jobs = [];
  var n = Math.min(limit, items.length);
  var i;
  for (i = 0; i < n; i++) jobs.push(worker());
  await Promise.all(jobs);
}

function writeHeld(pairs) {
  var file = join(root, "netlify/edge-functions/crawl-voice-gate.js");
  var src = readFileSync(file, "utf8");
  var start = "/* nav-voice-held:start */";
  var end = "/* nav-voice-held:end */";
  var i = src.indexOf(start);
  var j = src.indexOf(end);
  if (i < 0 || j < 0 || j < i) throw new Error("held markers missing");
  var body = pairs.length
    ? "\n  " + pairs.map(function (pair) { return '"' + pair[0] + '": ' + pair[1] + ","; }).join("\n  ") + "\n  "
    : "\n  ";
  writeFileSync(file, src.slice(0, i + start.length) + body + src.slice(j));
}

function writePublicManifest(clips, heldSet) {
  var manifest = {
    v: 1,
    voice: VOICE,
    rate: RATE,
    pitch: PITCH,
    gapMs: GAP_MS,
    clips: {}
  };
  Object.keys(clips).sort().forEach(function (id) {
    if (!heldSet.has(id)) manifest.clips[id] = clips[id];
  });
  writeFileSync(join(root, "data/nav-voice.json"), JSON.stringify(manifest));
  var pairs = [];
  heldSet.forEach(function (id) {
    if (clips[id] != null) pairs.push([id, clips[id]]);
  });
  pairs.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  writeHeld(pairs);
}

async function encodeOne(raw, dest) {
  var filter = [
    "silenceremove=start_periods=1:start_silence=0.025:start_threshold=-45dB:detection=peak",
    "areverse",
    "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB:detection=peak",
    "areverse"
  ].join(",");
  try {
    await run("ffmpeg", [
      "-y", "-v", "error", "-i", raw,
      "-ac", "1", "-ar", "24000", "-b:a", "48k",
      "-af", filter,
      "-map_metadata", "-1",
      "-write_xing", "0",
      "-id3v2_version", "0",
      dest
    ]);
  } catch (e) {
    await run("ffmpeg", [
      "-y", "-v", "error", "-i", raw,
      "-ac", "1", "-ar", "24000", "-b:a", "48k",
      "-map_metadata", "-1",
      "-write_xing", "0",
      "-id3v2_version", "0",
      dest
    ]);
  }
}

async function durationMs(file) {
  var out = "";
  await new Promise(function (resolve, reject) {
    var child = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      file
    ], { stdio: ["ignore", "pipe", "pipe"] });
    var err = "";
    child.stdout.on("data", function (d) { out += d; });
    child.stderr.on("data", function (d) { err += d; });
    child.on("close", function (code) {
      if (code === 0) resolve();
      else reject(new Error(err.slice(0, 200)));
    });
  });
  var ms = Math.round(parseFloat(out) * 1000);
  if (!isFinite(ms) || ms < 200) throw new Error("bad duration " + file);
  return ms;
}

function manifestOnly() {
  var current = readJson("data/nav-voice.json");
  var clips = current.clips || {};
  var held = new Set(current.held || []);
  if (!held.size) throw new Error("manifest has no held list to move");
  writePublicManifest(clips, held);
  console.log("public", Object.keys(clips).length - held.size, "held", held.size);
}

async function main() {
  if (process.argv.indexOf("--manifest-only") !== -1) {
    manifestOnly();
    return;
  }
  var config = readJson("data/crawl2026.json");
  var cache = readJson("data/crawl-routes.json");
  var stands = readJson("data/stands.json");
  var needles = heldNeedles(config);
  var lines = collect(config, cache, stands);
  var byId = Object.create(null);
  var held = [];
  var publicLines = [];
  lines.forEach(function (line) {
    var id = L.voiceClipId(line);
    if (byId[id] && byId[id] !== line) throw new Error("clip id collision " + id);
    byId[id] = line;
    if (lineHeld(line, needles)) held.push(id);
    else publicLines.push(line);
  });
  held.sort();
  var ids = Object.keys(byId).sort();
  console.log("lines", lines.length, "held", held.length, "public", publicLines.length);
  console.log("sample", publicLines.slice(0, 6).join(" | "));
  if (dry) return;

  var phrasePath = join(tmpdir(), "nav-voice-phrases.json");
  var rawDir = join(tmpdir(), "nav-voice-raw");
  mkdirSync(rawDir, { recursive: true });
  writeFileSync(phrasePath, JSON.stringify(lines.map(function (line) {
    return { id: L.voiceClipId(line), text: line };
  })));
  try {
    await new Promise(function (resolve, reject) {
      var child = spawn("python3", [join(root, "tools/speak-nav-voice.py"), phrasePath, rawDir], { stdio: "inherit" });
      child.on("error", reject);
      child.on("close", function (code) {
        if (code === 0) resolve();
        else reject(new Error("speak-nav-voice exited " + code));
      });
    });
  } finally {
    try { unlinkSync(phrasePath); } catch (e) {}
  }

  var outDir = join(root, "audio/nav");
  mkdirSync(outDir, { recursive: true });
  var clips = {};
  var done = 0;
  await pool(ids, 6, async function (id) {
    var raw = join(rawDir, id + ".mp3");
    var dest = join(outDir, id + ".mp3");
    await encodeOne(raw, dest);
    clips[id] = await durationMs(dest);
    done++;
    if (done % 40 === 0) console.log("encoded", done, "/", ids.length);
  });

  var keep = new Set(ids);
  readdirSync(outDir).forEach(function (name) {
    if (!/\.mp3$/i.test(name)) return;
    if (!keep.has(name.replace(/\.mp3$/i, ""))) unlinkSync(join(outDir, name));
  });

  writePublicManifest(clips, new Set(held));
  console.log("wrote", ids.length, "clips,", held.length, "held server-side");
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
