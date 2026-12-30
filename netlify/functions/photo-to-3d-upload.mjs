// Hansora Photo to 3D in Claude: the private upload page (/3d-upload.html) sends the user's photos here.
// The signed link from open_3d_upload is the permission: it names the user and the upload, and expires after 2 hours.
// Only uploads the photos; nothing is generated or charged here (that happens after the user agrees in Claude,
// through start_3d_model: Creem moderation, one charge, refund on failure).
//   POST { u, id, e, t, photos: [{ view, mime, data (base64) }] } → { ok, photos, views }
import { checkLink, saveUpload, configured, PHOTO_TYPES } from "../../lib/photo-to-3d/upload-link.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const STATUS = { link_invalid: 403, link_expired: 410, photo_not_saved: 502 };

export default async function handler(request, context, deps = {}) {
  if (request.method !== "POST") return json(405, { ok: false, error: "method" });
  if (!configured() && !deps.saveUpload) return json(503, { ok: false, error: "unavailable" });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json(400, { ok: false, error: "bad_request" });
  const link = checkLink(body, deps.now ? deps.now() : Date.now());
  if (!link.ok) return json(STATUS[link.error] || 400, link);
  const photos = (Array.isArray(body.photos) ? body.photos : []).map((photo) => ({
    view: typeof photo?.view === "string" ? photo.view : "",
    mime: PHOTO_TYPES.includes(String(photo?.mime || "").toLowerCase()) ? String(photo.mime).toLowerCase() : "",
    bytes: typeof photo?.data === "string" ? Buffer.from(photo.data, "base64") : Buffer.alloc(0),
  }));
  const saved = await (deps.saveUpload || saveUpload)({ userId: link.userId, uploadId: link.uploadId, photos });
  if (!saved.ok) return json(STATUS[saved.error] || 400, saved);
  console.info("photo_to_3d_upload", JSON.stringify({ user: link.userId.slice(0, 8), photos: saved.photos }));
  return json(200, saved);
}
