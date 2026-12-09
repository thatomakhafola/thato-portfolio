// GET  /api/content            -> published project media (public, used by the website)
// GET  /api/content?status=1   -> whether storage and password are set up (never shows secrets)
// GET  /api/content?drafts=1   -> all drafts (admin only)
// POST /api/content            -> admin actions: login | save | publish | unpublish | delete-media
import { configured, isAdmin, json, readDoc, writeDoc, removeMedia, nodeHandler } from "./_store.mjs";

const SLUG = /^[a-z0-9-]{1,80}$/;
const empty = () => ({ projects: {}, updated: 0 });

async function handle(request) {
  const url = new URL(request.url);
  try {
    if (request.method === "GET") {
      if (url.searchParams.has("status")) return json({ ok: true, ...configured() });
      if (!configured().storage) return json({ ok: true, projects: {}, updated: 0, note: "storage not connected" });
      if (url.searchParams.has("drafts")) {
        if (!isAdmin(request)) return json({ ok: false, error: "Not signed in." }, 401);
        return json({ ok: true, ...(await readDoc("drafts", empty())) });
      }
      const pub = await readDoc("published", empty());
      return json({ ok: true, ...pub }, 200, { "cache-control": "public, max-age=0, s-maxage=5, stale-while-revalidate=30" });
    }
    if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

    const cfg = configured();
    if (!cfg.password) return json({ ok: false, error: "ADMIN_PASSWORD is not set in Vercel yet." }, 503);
    if (!isAdmin(request)) return json({ ok: false, error: "Wrong password." }, 401);
    let body = {};
    try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
    const { action, slug } = body;
    if (action === "login") return json({ ok: true, storage: cfg.storage });
    if (!cfg.storage) return json({ ok: false, error: "Vercel Blob storage is not connected to this project yet." }, 503);
    if (action !== "delete-media" && !SLUG.test(slug || "")) return json({ ok: false, error: "Unknown project." }, 400);

    if (action === "save") {
      const doc = body.doc;
      if (!doc || !Array.isArray(doc.blocks)) return json({ ok: false, error: "Nothing to save." }, 400);
      if (JSON.stringify(doc).length > 900000) return json({ ok: false, error: "This project is too large to save." }, 413);
      const drafts = await readDoc("drafts", empty());
      drafts.projects[slug] = { ...doc, updated: Date.now() };
      drafts.updated = Date.now();
      await writeDoc("drafts", drafts);
      return json({ ok: true });
    }
    if (action === "publish" || action === "unpublish") {
      const pub = await readDoc("published", empty());
      if (action === "publish") {
        const d = body.doc;
        if (!d || !Array.isArray(d.blocks) || !d.blocks.length) return json({ ok: false, error: "Add some content before publishing." }, 400);
        pub.projects[slug] = { blocks: d.blocks, cover: d.cover || null, at: Date.now() };
      } else delete pub.projects[slug];
      pub.updated = Date.now();
      await writeDoc("published", pub);
      return json({ ok: true, projects: pub.projects });
    }
    if (action === "delete-media") return json({ ok: true, deleted: await removeMedia(body.urls) });
    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (e) {
    console.error("content api error", e && e.message);
    return json({ ok: false, error: "Server error: " + ((e && e.message) || "unknown") }, 500);
  }
}

export default nodeHandler(handle);
