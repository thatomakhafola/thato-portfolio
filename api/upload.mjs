// POST /api/upload - issues a short-lived upload pass so the browser can send images and videos
// straight to Vercel Blob (no 4.5 MB server limit). Only the signed-in admin gets a pass.
import { handleUpload } from "@vercel/blob/client";
import { isAdmin, json, nodeHandler } from "./_store.mjs";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/quicktime", "video/webm"];

async function handle(request) {
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async pathname => {
        if (!isAdmin(request)) throw new Error("Not signed in. Please sign in to the admin again.");
        if (!/^media\/[a-z0-9-]+\/[^/]+$/.test(pathname)) throw new Error("Invalid upload location.");
        return {
          allowedContentTypes: TYPES,
          maximumSizeInBytes: 500 * 1024 * 1024,
          addRandomSuffix: true,
          cacheControlMaxAge: 60 * 60 * 24 * 365
        };
      },
      onUploadCompleted: async () => {}
    });
    return json(result);
  } catch (e) {
    return json({ error: (e && e.message) || "Upload refused." }, 400);
  }
}

export default nodeHandler(handle);
