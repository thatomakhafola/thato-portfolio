// Vercel serverless function: POST /api/contact
// Sends every website enquiry to a FIXED recipient through Resend.
// The API key lives only in the RESEND_API_KEY environment variable on Vercel (never in the website code).
// GET /api/contact is a safe health check: it reports whether the key is configured, never the key itself.
const TO = "thatomakhafola@gmail.com";                       // permanent destination
const FROM = (process.env.CONTACT_FROM || "").trim() || "Portfolio Contact <onboarding@resend.dev>";
const API = process.env.RESEND_API_URL || "https://api.resend.com/emails"; // override only for local tests
const hits = new Map();                                       // best-effort rate limit per IP

const clean = (v, max) => String(v == null ? "" : v).replace(/[\r\n]+/g, " ").trim().slice(0, max);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Strip stray spaces, line breaks or quotes that often get pasted into the Vercel value along with the key.
const getKey = () => String(process.env.RESEND_API_KEY || "").trim().replace(/^["']|["']$/g, "");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const KEY = getKey();

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, service: "contact", configured: KEY.length > 0, keyLooksValid: KEY.startsWith("re_") });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ ok: false, error: "Method not allowed." }); }
  if (!KEY) {
    console.error("RESEND_API_KEY is missing in this deployment. Add it in Vercel > Settings > Environment Variables, then redeploy.");
    return res.status(500).json({ ok: false, error: "The email service is not configured yet." });
  }

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  if (b._honey) return res.status(200).json({ ok: true });  // bots fill the hidden field; silently drop

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (recent.length >= 5) return res.status(429).json({ ok: false, error: "Too many messages. Please try again in a few minutes." });
  recent.push(now); hits.set(ip, recent);

  const name = clean(b.name, 100), email = clean(b.email, 200), phone = clean(b.phone, 40), subject = clean(b.subject, 150);
  const message = String(b.message == null ? "" : b.message).trim().slice(0, 5000);
  if (!name || !subject || !message || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return res.status(400).json({ ok: false, error: "Please complete all required fields with a valid email address." });

  const text = `New message from your portfolio website\n\nName: ${name}\nEmail: ${email}\nPhone: ${phone || "-"}\nSubject: ${subject}\n\n${message}\n`;
  const html = `<p><b>New message from your portfolio website</b></p><p><b>Name:</b> ${esc(name)}<br><b>Email:</b> ${esc(email)}<br><b>Phone:</b> ${esc(phone || "-")}<br><b>Subject:</b> ${esc(subject)}</p><p style="white-space:pre-wrap">${esc(message)}</p>`;

  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [TO], reply_to: email, subject: "Portfolio enquiry: " + subject, text, html })
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.id) return res.status(200).json({ ok: true });

    // Log Resend's own explanation (visible in Vercel > Logs). The key itself is never logged.
    const why = String(j.message || j.error || "").slice(0, 300);
    console.error("Resend rejected message", r.status, j.name || "", why);
    let hint = "The email service did not accept the message. Please try again.";
    if (r.status === 401 || /api key/i.test(why)) hint = "The email service rejected the API key. Please email me directly for now.";
    else if (r.status === 403 && /own email|testing emails|verify a domain/i.test(why)) hint = "The email service is in test mode for a different address. Please email me directly for now.";
    else if (r.status === 403 || r.status === 422) hint = "The email service could not send from the configured address. Please email me directly for now.";
    return res.status(502).json({ ok: false, error: hint });
  } catch (e) {
    console.error("Resend request failed", e && e.message);
    return res.status(502).json({ ok: false, error: "Could not reach the email service. Please try again." });
  }
};
