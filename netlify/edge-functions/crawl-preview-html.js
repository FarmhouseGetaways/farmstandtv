/* Preview pages are the same HTML as the public crawl. Swap the
   manifest link on the way out so only a preview response points at
   the preview manifest. The public file keeps the public link. */

const PAGE = /^(\/crawl2026-preview-[a-z0-9]{8})(?:\/map)?\/?$/;

export default async (req, context) => {
  const url = new URL(req.url);
  const match = url.pathname.match(PAGE);
  if (!match) return;
  const res = await context.next();
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/html")) return res;
  const html = await res.text();
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(
    html.replace(
      'href="/crawl2026/manifest.webmanifest"',
      'href="' + match[1] + '/manifest.webmanifest"'
    ),
    { status: res.status, statusText: res.statusText, headers }
  );
};
