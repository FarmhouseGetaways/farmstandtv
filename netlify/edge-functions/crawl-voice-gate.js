/* Held nav clips stay off the public response until revealAt.
   Their ids live only in this function. The public manifest lists the
   other clips and has no held list, so hashing a guessed stand name
   cannot confirm it. A private preview (?preview= the unlisted token)
   and the time after revealAt can play every clip. Before that, a held
   clip and a clip that does not exist get the same 404. */

const PREVIEW = "h4k9mq2x";

const HELD_MS = {
  /* nav-voice-held:start */
  "0062741ed24533b1": 1992,
  "017976e297e41979": 3120,
  "046ee3e0c6e32527": 6024,
  "04c8caf29f60584a": 3120,
  "04f7a3782d6b3e28": 3576,
  "05fa8720cc725faf": 3480,
  "07e0d56ef9645ce8": 5424,
  "07ff8c54c3d00bbd": 2760,
  "09ffb0ff3db14393": 1944,
  "0d1c1c155ce5d3f4": 3960,
  "1b83f8d775f859bc": 3816,
  "23c82c816e1786b0": 2472,
  "244f5538930c8e30": 4800,
  "278addc78450eb6b": 6144,
  "27c51e82294d06f1": 4032,
  "2d7d5b050b13527c": 4080,
  "2d81054e2a08cb73": 2616,
  "2e1af86ea08a64a0": 9384,
  "30487a6fb7650b02": 3336,
  "306e023fdd6d1fae": 3552,
  "30915397bfcfc87d": 5112,
  "30f46dd3f4230baa": 2064,
  "3180f6056e12dcc1": 7752,
  "32635cc53b05319a": 2952,
  "356b0d003f6fd6c0": 1272,
  "38f5c042f07b7538": 9816,
  "399eb97ddaf3389a": 2136,
  "3da61aa3c5ab551e": 4200,
  "41e0db3dc3958f0d": 3096,
  "42d4e0e63f03ae80": 8208,
  "4432804a230c5291": 3720,
  "44c7f9c84108d1cb": 1728,
  "46d8aa7660146127": 3384,
  "480059fdb62f18ea": 7824,
  "489680e841fb1c63": 9432,
  "4935651c3b3711d9": 6696,
  "4b8b7193819befde": 3528,
  "4ba445b6b635938e": 5592,
  "4bbfd94524bb9b38": 3240,
  "4c95e69ba66dfe7f": 8784,
  "4dca44052ab86bdc": 2352,
  "4fd40b1a43c43821": 4248,
  "50b595501e2dbbbc": 1968,
  "52d9f2b8cd2fd14f": 1728,
  "56830472bb525e86": 3936,
  "58c20f14ab56b3ca": 6528,
  "5a06dea9b49575d2": 3288,
  "5b1e5333b0a9a2d8": 8544,
  "5d1743500619a827": 2784,
  "5ee654f4a73949e4": 3384,
  "64ee2e6c7ecf2b11": 2544,
  "676bfdda503d65d9": 3216,
  "691209fabf3f6880": 4200,
  "6ae1cd227a64a1f5": 4536,
  "6b8318be43550d3d": 7728,
  "6c54c4429009ca06": 8856,
  "6e6e7d9865a390e9": 3912,
  "707ee0f3bba85754": 8160,
  "70ad68ebfc61768e": 3216,
  "70cede32c168e64e": 1800,
  "72d0609665fcb66f": 3960,
  "73fbcbd5f52ed355": 4128,
  "7769c8b7b32cab5a": 2160,
  "782317d40bace086": 6336,
  "786ceac9816dd0b8": 7224,
  "812e096ff7df35a3": 3648,
  "84c02c0a47b1a521": 2736,
  "87839d78a5cad970": 2904,
  "8add952e9fef6771": 3744,
  "8b72562c04044163": 4128,
  "8fd803e338a202ae": 4896,
  "92f9e2fc7ed44c70": 8544,
  "953f73600a2436d3": 5928,
  "99a072765de03660": 6960,
  "99e5fb88eab91762": 6504,
  "9a602140ee1265e3": 2544,
  "9b5da815ef383faa": 8952,
  "9f821291d3fcb58e": 5904,
  "9fb0b9e4b5fc4e77": 8424,
  "a258316e2b396fe5": 5256,
  "a2a93f325853daa6": 2808,
  "a302a6f613162098": 7152,
  "a76ad94e9ce23bcb": 9336,
  "b16ad2bccf1bf585": 8832,
  "b289e7d03b38f5a0": 2880,
  "b38a2510603550cc": 3936,
  "b4010c2732ef3b75": 9936,
  "b9bd9823256a0a2c": 3288,
  "bab9257d938fcc7f": 4296,
  "bc5d6355c3f4754a": 2664,
  "bc8eec0c201a40bb": 3024,
  "c1f602eca3eb82c4": 3096,
  "c7ec35d6eb2a76a5": 3456,
  "c835c9270defcb07": 8040,
  "c9eccbdc49c126c2": 2952,
  "cb27052bc26207c7": 1824,
  "d06ea9b4849e4744": 4824,
  "d19619e0651253ac": 4992,
  "d372fdb2b3de4f8c": 4848,
  "d4fa341d106fc042": 6072,
  "d5f6b4aeaf2279a9": 5448,
  "d62dbd5bb9adad9a": 3936,
  "d64bcec1c2797bc5": 3768,
  "d7a6336904cb6867": 3744,
  "d7b37fab950a301d": 7104,
  "d85e60e9217e0637": 4920,
  "d8b12a064aae8980": 4728,
  "d9f49bcaa3cfbf6e": 2112,
  "da0cd1a3f3422db2": 2520,
  "da5877026cd2d34b": 8640,
  "db432ad85281c59f": 1440,
  "dc8969b6d5a20ded": 8544,
  "dcc7903a78caa943": 2928,
  "dcf695fb80adeef1": 4848,
  "de27282273de2d63": 3432,
  "de8eb14df3c69524": 3048,
  "dec116e3c9cb4f9f": 3600,
  "dfcc4d90b672f9ac": 1464,
  "dfef1a7df6ffa746": 9000,
  "e327cd722672c1a3": 3384,
  "e9c042d1ce8e01c5": 8424,
  "ea44259a4e509256": 3840,
  "ec02c9b735bfaee1": 7104,
  "ec411416281b24d6": 1848,
  "ec8f47bcb7501418": 7992,
  "f026905668117e67": 2424,
  "f4c34a3b3b2e1a98": 3768,
  "f4d1f79a39b9aff7": 3264,
  "f78c601deff0e067": 3552,
  "f8c12c4c4ba66d3b": 4248,
  "fc16693decb31cd0": 3552,
  "fe576cc6b77b372f": 3240,
  /* nav-voice-held:end */
};

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8"
    }
  });
}

function json(body, cache) {
  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cache
    }
  });
}

function revealed(data) {
  if (!data || typeof data !== "object") return false;
  if (data.showStands === true) return true;
  const t = Date.parse(data.revealAt || "");
  return Number.isFinite(t) && Date.now() >= t;
}

async function lineupOpen(origin) {
  try {
    const res = await fetch(new URL("/data/crawl2026.json", origin), { cache: "no-store" });
    if (!res.ok) return false;
    return revealed(await res.json());
  } catch (e) {
    return false;
  }
}

async function serveManifest(url, context) {
  const upstream = await context.next();
  let data = {};
  try { data = await upstream.json(); } catch (e) { data = {}; }
  if (!data || typeof data !== "object") data = {};
  if (!data.clips || typeof data.clips !== "object") data.clips = {};
  delete data.held;
  const preview = url.searchParams.get("preview") === PREVIEW;
  let open = preview;
  if (!open) open = await lineupOpen(url.origin);
  if (!open) {
    Object.keys(HELD_MS).forEach((id) => { delete data.clips[id]; });
    return json(data, "public, max-age=300");
  }
  Object.keys(HELD_MS).forEach((id) => {
    if (data.clips[id] == null) data.clips[id] = HELD_MS[id];
  });
  return json(data, preview ? "private, no-store" : "public, max-age=300");
}

let publicIds = null;

async function loadPublicIds(origin) {
  if (publicIds) return publicIds;
  try {
    const res = await fetch(new URL("/data/nav-voice.json", origin), { cache: "no-store" });
    if (!res.ok) return new Set();
    const data = await res.json();
    publicIds = new Set(Object.keys((data && data.clips) || {}));
    return publicIds;
  } catch (e) {
    return new Set();
  }
}

async function serveClip(url, context) {
  const file = url.pathname.split("/").pop() || "";
  const id = file.replace(/\.mp3$/i, "");
  if (url.searchParams.get("preview") === PREVIEW || await lineupOpen(url.origin)) {
    return context.next();
  }
  const pub = await loadPublicIds(url.origin);
  if (!pub.has(id)) return notFound();
  return context.next();
}

export default async (req, context) => {
  const url = new URL(req.url);
  if (url.pathname.endsWith("/nav-voice.json")) return serveManifest(url, context);
  return serveClip(url, context);
};

export const config = { path: ["/audio/nav/*", "/data/nav-voice.json"] };
