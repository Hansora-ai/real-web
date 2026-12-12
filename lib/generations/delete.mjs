// Deleting a user's generation forever (Usage page). The row is deleted at once; the files are cleaned up by a
// background function, because checking that no other generation still uses a file can take a while.
import crypto from "node:crypto";

export const SUPABASE_URL = () => String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
export const SERVICE_KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
// Site assets live here, never a user's files.
const PROTECTED_BUCKETS = new Set(["website content"]);
// Other generations can use a file as their input (Recreate, Create Video, upscale…).
const INPUT_KEYS = ["input_urls", "source_urls", "image_urls", "input_images"];

const q = encodeURIComponent;
const sb = (extra = {}) => ({ apikey: SERVICE_KEY(), Authorization: `Bearer ${SERVICE_KEY()}`, ...extra });

export async function rest(path, init = {}) {
  const response = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, { ...init, headers: sb(init.headers), signal: init.signal || AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`supabase ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

// Every URL string anywhere in the value.
export function urlsIn(value, out = new Set()) {
  if (typeof value === "string") { if (/^https?:\/\//i.test(value.trim())) out.add(value.trim()); }
  else if (Array.isArray(value)) value.forEach((v) => urlsIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => urlsIn(v, out));
  return out;
}

// A public URL of a file in this project's Storage → { bucket, path }, else null.
export function storageObject(url, base = SUPABASE_URL()) {
  if (!base) return null;
  const prefix = `${base}/storage/v1/object/public/`;
  if (!String(url).startsWith(prefix)) return null;
  const rest = url.slice(prefix.length).split(/[?#]/)[0];
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  try {
    const bucket = decodeURIComponent(rest.slice(0, slash));
    const path = rest.slice(slash + 1).split("/").map(decodeURIComponent).join("/");
    if (!path || PROTECTED_BUCKETS.has(bucket) || path.split("/").includes("..")) return null;
    return { bucket, path };
  } catch { return null; }
}

// The background job only deletes what delete-generation (which checked the owner) signed.
export const signFiles = (uid, files, key = SERVICE_KEY()) => crypto.createHmac("sha256", key).update(`delete-generation-files-v1:${uid}:${JSON.stringify(files)}`).digest("hex");
export function validSignature(uid, files, sig, key = SERVICE_KEY()) {
  const expected = Buffer.from(signFiles(uid, files, key)), given = Buffer.from(String(sig || ""));
  return Boolean(key) && expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// One query per place (plain filters: file names may contain commas or brackets, which break an or=() list).
async function usedElsewhere(uid, url) {
  const filters = [`result_url=eq.${q(url)}`, ...INPUT_KEYS.map((key) => `meta->${key}=cs.${q(JSON.stringify([url]))}`)];
  for (const filter of filters) {
    const rows = await rest(`user_generations?user_id=eq.${q(uid)}&${filter}&select=id&limit=1`, { signal: AbortSignal.timeout(120000) });
    if (Array.isArray(rows) && rows.length) return true;
  }
  return false;
}

// Deletes the files no other generation of the user still uses. Returns how many were deleted.
export async function deleteFiles(uid, urls, log = console) {
  const byBucket = new Map();
  for (const url of urls) {
    const object = storageObject(url);
    if (!object) continue;
    try { if (await usedElsewhere(uid, url)) continue; } catch (error) { log.warn("delete-generation: usage check failed, file kept", { message: error?.message }); continue; }
    if (!byBucket.has(object.bucket)) byBucket.set(object.bucket, new Set());
    byBucket.get(object.bucket).add(object.path);
  }
  let deleted = 0;
  for (const [bucket, paths] of byBucket) {
    const response = await fetch(`${SUPABASE_URL()}/storage/v1/object/${q(bucket)}`, {
      method: "DELETE", headers: sb({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: [...paths] }), signal: AbortSignal.timeout(60000),
    }).catch((error) => ({ ok: false, status: 0, error }));
    if (response.ok) deleted += paths.size;
    else log.warn("delete-generation: storage delete failed", { bucket, status: response.status });
  }
  return deleted;
}
