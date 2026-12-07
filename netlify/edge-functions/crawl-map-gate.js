/* Until revealAt (or showStands is forced on), the public tour URL sends
   people back to the crawl page. The private preview path is a different
   URL and is not handled here. Starting the tour itself waits until
   tourOpensAt, which the page checks. */
function revealed(data) {
  if (!data) return false;
  if (data.showStands === true) return true;
  const t = Date.parse(data.revealAt || "");
  return Number.isFinite(t) && Date.now() >= t;
}

export default async (req, context) => {
  const url = new URL(req.url);
  try {
    const res = await fetch(new URL("/data/crawl2026.json", url.origin), { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (revealed(data)) return context.next();
    }
  } catch (e) { /* shut the public tour if the flag cannot be read */ }
  return Response.redirect(new URL("/crawl2026/", url.origin), 302);
};

export const config = {
  path: ["/crawl2026/map", "/crawl2026/map/"],
};
