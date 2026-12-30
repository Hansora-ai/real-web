// Hansora Photo to 3D in Claude: Claude cannot hand Hansora the photos attached in the chat, so the user uploads them
// on a private hansora.co page instead.
//   newUploadLink (MCP open_3d_upload) → a signed link, valid for 2 hours, for this user and one upload id
//   saveUpload    (photo-to-3d-upload)  → the link is checked, the photos are saved in Hansora's uploads (the same place
//                                         quote_3d_model saves ChatGPT's photos) with a small list of them
//   readUpload    (MCP quote_3d_upload) → the list, read only for the signed-in user who asked for the link
// The price and the start are then exactly the same as in ChatGPT (lib/photo-to-3d/run.mjs).
import crypto from "node:crypto";
import { storeImageBytes } from "../hansora-mcp/file-inputs.mjs";
import { VIEWS, MAX_PHOTOS, assignViews } from "./options.mjs";

export const LINK_MS = 2 * 60 * 60 * 1000;
// Each photo is made smaller in the browser before it is sent; this is the most one may still be.
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const supabaseUrl = () => String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_KEY || "";
const bucket = () => String(process.env.SUPABASE_BUCKET || "").trim();
const site = () => String(process.env.URL || process.env.SITE_BASE || "https://hansora.co").replace(/\/+$/, "");
export const configured = () => Boolean(supabaseUrl() && serviceKey() && bucket());

const ID = /^[a-f0-9]{32}$/;
const USER = /^[A-Za-z0-9-]{8,64}$/;

function sign(userId, uploadId, expires) {
  const key = serviceKey();
  if (!key) throw new Error("not_configured");
  return crypto.createHmac("sha256", key).update(`photo-to-3d-upload-v1:${userId}:${uploadId}:${expires}`).digest("hex");
}

// → { upload_id, upload_url, expires_at }
export function newUploadLink(userId, now = Date.now()) {
  if (!USER.test(String(userId || ""))) throw new Error("user_required");
  const uploadId = crypto.randomBytes(16).toString("hex");
  const expires = now + LINK_MS;
  const params = new URLSearchParams({ u: userId, id: uploadId, e: String(expires), t: sign(userId, uploadId, expires) });
  return { upload_id: uploadId, upload_url: `${site()}/3d-upload.html?${params}`, expires_at: new Date(expires).toISOString() };
}

// The link's fields as the page sends them back → { ok, userId, uploadId } or { ok: false, error }.
export function checkLink({ u, id, e, t } = {}, now = Date.now()) {
  const userId = String(u || ""), uploadId = String(id || ""), expires = Number(e);
  if (!USER.test(userId) || !ID.test(uploadId) || !Number.isFinite(expires) || !/^[a-f0-9]{64}$/.test(String(t || ""))) return { ok: false, error: "link_invalid" };
  const a = Buffer.from(String(t)), b = Buffer.from(sign(userId, uploadId, expires));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: "link_invalid" };
  if (now > expires) return { ok: false, error: "link_expired" };
  return { ok: true, userId, uploadId };
}

// The list of photos lives next to the photos, under a name only the server can work out.
const listPath = (userId, uploadId) => `images/user-uploads/3d-links/${userId}/${uploadId}.json`;
const objectUrl = (path) => `${supabaseUrl()}/storage/v1/object/${encodeURIComponent(bucket())}/${path}`;

// photos: [{ bytes: Buffer, mime, view }] (the front first) → { ok, photos, views } or { ok: false, error }.
export async function saveUpload({ userId, uploadId, photos }, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const storeImage = deps.storeImage || ((bytes, mime) => storeImageBytes(bytes, mime, { fetchImpl }));
  if (!Array.isArray(photos) || !photos.length) return { ok: false, error: "photo_needed" };
  if (photos.length > MAX_PHOTOS) return { ok: false, error: "too_many_photos" };
  for (const photo of photos) {
    if (!PHOTO_TYPES.includes(String(photo?.mime || "").toLowerCase())) return { ok: false, error: "photo_type" };
    if (!Buffer.isBuffer(photo.bytes) || !photo.bytes.length) return { ok: false, error: "photo_needed" };
    if (photo.bytes.length > PHOTO_MAX_BYTES) return { ok: false, error: "photo_too_large" };
  }
  const sides = assignViews(photos.length, photos.map((photo) => photo.view));
  if (!sides.ok) return { ok: false, error: sides.error };
  const saved = [];
  for (const [i, photo] of photos.entries()) {
    const url = await storeImage(photo.bytes, String(photo.mime).toLowerCase()).catch(() => "");
    if (!url) return { ok: false, error: "photo_not_saved" };
    saved.push({ url, view: sides.views[i] });
  }
  const list = { photos: saved, saved_at: new Date(deps.now ? deps.now() : Date.now()).toISOString() };
  const response = await fetchImpl(objectUrl(listPath(userId, uploadId)), {
    method: "POST",
    headers: { Authorization: `Bearer ${serviceKey()}`, apikey: serviceKey(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(list)
  }).catch(() => null);
  if (!response?.ok) return { ok: false, error: "photo_not_saved" };
  return { ok: true, photos: saved.length, views: sides.views };
}

// → { ok, photoUrls, views } or { ok: false, error: "not_uploaded" }.
export async function readUpload(userId, uploadId, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  if (!USER.test(String(userId || "")) || !ID.test(String(uploadId || ""))) return { ok: false, error: "not_uploaded" };
  const response = await fetchImpl(objectUrl(listPath(userId, uploadId)), { headers: { Authorization: `Bearer ${serviceKey()}`, apikey: serviceKey() } }).catch(() => null);
  if (!response?.ok) return { ok: false, error: "not_uploaded" };
  const list = await response.json().catch(() => null);
  const photos = Array.isArray(list?.photos) ? list.photos.filter((photo) => typeof photo?.url === "string" && VIEWS.includes(photo.view)) : [];
  if (!photos.length) return { ok: false, error: "not_uploaded" };
  return { ok: true, photoUrls: photos.map((photo) => photo.url), views: photos.map((photo) => photo.view) };
}

// The 3D viewer page on hansora.co for a finished model row (as the usage page builds it).
export function viewerUrl(row) {
  const meta = row?.meta || {};
  if (!row?.result_url) return "";
  const params = new URLSearchParams({ url: meta.preview_url || row.result_url, download: row.result_url, format: meta.file_format || "" });
  return `${site()}/3d-viewer.html?${params}`;
}
