// Vercel serverless function: POST /api/contact
// Sends every website enquiry to a FIXED recipient through Resend.
// The API key lives only in the RESEND_API_KEY environment variable (never in the website code).
const TO = "thatomakhafola@gmail.com";                       // permanent destination
const FROM = process.env.CONTACT_FROM || "Portfolio Contact <onboarding@resend.dev>";
const API = process.env.RESEND_API_URL || "https://api.resend.com/emails"; // override only for local tests
const hits = new Map();                                       // best-effort rate limit per IP

const clean = (v, max) => String(v == null ? "" : v).replace(/[\r\n]+/g, " ").trim().slice(0, max);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false, error: "Method not allowed." }); }
  if (!process.env.RESEND_API_KEY) return res.status(500).json({ ok: false, error: "Email service is not configured." });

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
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [TO], reply_to: email, subject: "Portfolio enquiry: " + subject, text, html })
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.id) return res.status(200).json({ ok: true });
    console.error("Resend rejected message", r.status, j);
    return res.status(502).json({ ok: false, error: "The email service did not accept the message. Please try again." });
  } catch (e) {
    console.error("Resend request failed", e);
    return res.status(502).json({ ok: false, error: "Could not reach the email service. Please try again." });
  }
};
