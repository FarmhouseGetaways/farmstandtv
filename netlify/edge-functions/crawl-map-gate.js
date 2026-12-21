/* The Christmas Crawl tour is over.
   /crawl2026/map, /crawl2026/map/, and /crawl2026/map/* redirect to
   /crawl2026/ from netlify.toml (301, force). This file has no path,
   so it does not run and those redirect rules are what visitors hit.
   If a path is added later, still send people to the wrap-up. */

export default async (req) => {
  return Response.redirect(new URL("/crawl2026/", req.url), 301);
};
