// Shared helpers for the portfolio admin (not a route: files starting with "_" are not served).
// Storage: Vercel Blob (public store). Secrets come only from Vercel environment variables:
//   BLOB_READ_WRITE_TOKEN  - added by Vercel when the Blob store is connected
//   ADMIN_PASSWORD         - your admin password (set in Vercel > Settings > Environment Variables)
import { put, list, del } from "@vercel/blob";
import { createHash, timingSafeEqual } from "node:crypto";

const hash = s => createHash("sha256").update(String(s)).digest();
export const configured = () => ({
  storage: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  password: Boolean((process.env.ADMIN_PASSWORD || "").trim())
});

// Best-effort brute-force protection (per server instance).
const fails = new Map();
export function isAdmin(request) {
  const pw = (process.env.ADMIN_PASSWORD || "").trim();
  if (!pw) return false;
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "x";
  const now = Date.now(), recent = (fails.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  if (recent.length >= 10) return false;
  const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = given.length > 0 && timingSafeEqual(hash(given), hash(pw));
  if (!ok && given) { recent.push(now); fails.set(ip, recent); }
  return ok;
}

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });

// Each save writes a new file (new URL = never served stale from the CDN); older copies are removed.
async function newest(prefix) {
  const { blobs } = await list({ prefix, limit: 1000 });
  blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  return blobs;
}
export async function readDoc(name, fallback) {
  const blobs = await newest(`content/${name}-`);
  if (!blobs.length) return fallback;
  const r = await fetch(blobs[0].url, { cache: "no-store" });
  if (!r.ok) throw new Error(`Could not read ${name} (${r.status})`);
  return r.json();
}
export async function writeDoc(name, data) {
  const res = await put(`content/${name}-${Date.now()}.json`, JSON.stringify(data), {
    access: "public", addRandomSuffix: true, contentType: "application/json", cacheControlMaxAge: 60
  });
  const old = (await newest(`content/${name}-`)).filter(b => b.url !== res.url).map(b => b.url);
  if (old.length) await del(old).catch(() => {});
  return res;
}
// Only files this admin uploaded (under media/) may be deleted.
export async function removeMedia(urls) {
  const ok = (urls || []).filter(u => typeof u === "string" && /^https:\/\/[^/]+\.blob\.vercel-storage\.com\/media\//.test(u));
  if (ok.length) await del(ok);
  return ok.length;
}
