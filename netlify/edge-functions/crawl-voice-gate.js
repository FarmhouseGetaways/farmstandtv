/* Held nav clips stay off the public site until revealAt.
   The filenames are hashes, and this list is hashes too.
   A private preview request (?preview= the unlisted token) can still play them.
   Everyone else gets 404 until the lineup is open. If the clock cannot be
   read, the held clips stay shut. */

const PREVIEW = "h4k9mq2x";

const HELD = new Set([
  /* nav-voice-held:start */
  "0062741ed24533b1",
  "017976e297e41979",
  "046ee3e0c6e32527",
  "04c8caf29f60584a",
  "04f7a3782d6b3e28",
  "05fa8720cc725faf",
  "07e0d56ef9645ce8",
  "07ff8c54c3d00bbd",
  "09ffb0ff3db14393",
  "0d1c1c155ce5d3f4",
  "1b83f8d775f859bc",
  "23c82c816e1786b0",
  "244f5538930c8e30",
  "278addc78450eb6b",
  "27c51e82294d06f1",
  "2d7d5b050b13527c",
  "2d81054e2a08cb73",
  "2e1af86ea08a64a0",
  "30487a6fb7650b02",
  "306e023fdd6d1fae",
  "30915397bfcfc87d",
  "30f46dd3f4230baa",
  "3180f6056e12dcc1",
  "32635cc53b05319a",
  "356b0d003f6fd6c0",
  "38f5c042f07b7538",
  "399eb97ddaf3389a",
  "3da61aa3c5ab551e",
  "41e0db3dc3958f0d",
  "42d4e0e63f03ae80",
  "4432804a230c5291",
  "44c7f9c84108d1cb",
  "46d8aa7660146127",
  "480059fdb62f18ea",
  "489680e841fb1c63",
  "4935651c3b3711d9",
  "4b8b7193819befde",
  "4ba445b6b635938e",
  "4bbfd94524bb9b38",
  "4c95e69ba66dfe7f",
  "4dca44052ab86bdc",
  "4fd40b1a43c43821",
  "50b595501e2dbbbc",
  "52d9f2b8cd2fd14f",
  "56830472bb525e86",
  "58c20f14ab56b3ca",
  "5a06dea9b49575d2",
  "5b1e5333b0a9a2d8",
  "5d1743500619a827",
  "5ee654f4a73949e4",
  "64ee2e6c7ecf2b11",
  "676bfdda503d65d9",
  "691209fabf3f6880",
  "6ae1cd227a64a1f5",
  "6b8318be43550d3d",
  "6c54c4429009ca06",
  "6e6e7d9865a390e9",
  "707ee0f3bba85754",
  "70ad68ebfc61768e",
  "70cede32c168e64e",
  "72d0609665fcb66f",
  "73fbcbd5f52ed355",
  "7769c8b7b32cab5a",
  "782317d40bace086",
  "786ceac9816dd0b8",
  "812e096ff7df35a3",
  "84c02c0a47b1a521",
  "87839d78a5cad970",
  "8add952e9fef6771",
  "8b72562c04044163",
  "8fd803e338a202ae",
  "92f9e2fc7ed44c70",
  "953f73600a2436d3",
  "99a072765de03660",
  "99e5fb88eab91762",
  "9a602140ee1265e3",
  "9b5da815ef383faa",
  "9f821291d3fcb58e",
  "9fb0b9e4b5fc4e77",
  "a258316e2b396fe5",
  "a2a93f325853daa6",
  "a302a6f613162098",
  "a76ad94e9ce23bcb",
  "b16ad2bccf1bf585",
  "b289e7d03b38f5a0",
  "b38a2510603550cc",
  "b4010c2732ef3b75",
  "b9bd9823256a0a2c",
  "bab9257d938fcc7f",
  "bc5d6355c3f4754a",
  "bc8eec0c201a40bb",
  "c1f602eca3eb82c4",
  "c7ec35d6eb2a76a5",
  "c835c9270defcb07",
  "c9eccbdc49c126c2",
  "cb27052bc26207c7",
  "d06ea9b4849e4744",
  "d19619e0651253ac",
  "d372fdb2b3de4f8c",
  "d4fa341d106fc042",
  "d5f6b4aeaf2279a9",
  "d62dbd5bb9adad9a",
  "d64bcec1c2797bc5",
  "d7a6336904cb6867",
  "d7b37fab950a301d",
  "d85e60e9217e0637",
  "d8b12a064aae8980",
  "d9f49bcaa3cfbf6e",
  "da0cd1a3f3422db2",
  "da5877026cd2d34b",
  "db432ad85281c59f",
  "dc8969b6d5a20ded",
  "dcc7903a78caa943",
  "dcf695fb80adeef1",
  "de27282273de2d63",
  "de8eb14df3c69524",
  "dec116e3c9cb4f9f",
  "dfcc4d90b672f9ac",
  "dfef1a7df6ffa746",
  "e327cd722672c1a3",
  "e9c042d1ce8e01c5",
  "ea44259a4e509256",
  "ec02c9b735bfaee1",
  "ec411416281b24d6",
  "ec8f47bcb7501418",
  "f026905668117e67",
  "f4c34a3b3b2e1a98",
  "f4d1f79a39b9aff7",
  "f78c601deff0e067",
  "f8c12c4c4ba66d3b",
  "fc16693decb31cd0",
  "fe576cc6b77b372f",
  /* nav-voice-held:end */
]);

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

export default async (req, context) => {
  const url = new URL(req.url);
  const file = url.pathname.split("/").pop() || "";
  const id = file.replace(/\.mp3$/i, "");
  if (!HELD.has(id)) return context.next();
  if (url.searchParams.get("preview") === PREVIEW) return context.next();
  if (await lineupOpen(url.origin)) return context.next();
  return new Response("Not found", {
    status: 404,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8"
    }
  });
};

export const config = { path: "/audio/nav/*" };
