/* Serves the home-screen manifest for an unlisted crawl preview.
   The start address is taken from the request path, so the public
   manifest and the public pages never have to name that path. */

const TOKEN = /^\/crawl2026-preview-[a-z0-9]{8}$/;

export default async (req) => {
  const url = new URL(req.url);
  const base = url.pathname.replace(/\/manifest\.webmanifest$/, "");
  if (!TOKEN.test(base)) return new Response("Not found", { status: 404 });
  const manifest = {
    name: "Xmas Crawl",
    short_name: "Xmas Crawl",
    description: "The Ramona Farm Stand Christmas Crawl.",
    start_url: base + "/",
    scope: "/",
    display: "standalone",
    background_color: "#10241A",
    theme_color: "#7E1E2E",
    icons: [
      { src: "/images/crawl/crawl-2026-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/images/crawl/crawl-2026-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }
    ]
  };
  return new Response(JSON.stringify(manifest, null, 2) + "\n", {
    headers: {
      "content-type": "application/manifest+json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
};
