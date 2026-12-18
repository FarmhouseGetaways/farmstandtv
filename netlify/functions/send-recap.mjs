/* POST /api/send-recap
   Emails one visitor their own Christmas Crawl recap through Resend.
   Same shape as Boulder Oak's /api/send-scorecard: the page sends the
   address and the card, this builds the letter, and a missing key
   refuses instead of pretending it sent.

   Needs RESEND_API_KEY on the farmstandtv site, scoped to Functions.
   The From address is Farmstand.TV <guide@farmhousegetaways.com>, the
   same mailbox the admin inbox uses for this brand. GUIDE_EMAIL_FROM
   or REPORT_FROM can name a different mailbox on that domain. The
   display name stays Farmstand.TV.

   Not a mailing list. The address is used once, for this letter. */
import { deliverRecap } from "./_lib/recap-email.mjs";

const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

function env(name) {
  try {
    if (typeof Netlify !== "undefined" && Netlify.env) {
      const value = Netlify.env.get(name);
      if (value) return String(value);
    }
  } catch (e) { /* Functions also expose process.env. */ }
  return process.env[name] || "";
}

export default async (req) => {
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const raw = await req.text();
  if (raw.length > 20000) return reply(413, { error: "That recap is too big to send." });
  let body;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "The recap didn’t come through. Try again." }); }
  const result = await deliverRecap(body, {
    key: env("RESEND_API_KEY"),
    fromEnv: env("GUIDE_EMAIL_FROM") || env("REPORT_FROM"),
  });
  if (!result.ok) return reply(result.status, { error: result.error });
  return reply(200, { sent: true });
};

export const config = {
  path: "/api/send-recap",
  method: "POST",
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
