// Deletes one of the signed-in user's generations forever: the user_generations row and the files it made that
// are stored in our Supabase Storage. Used by the Delete button in the Usage (history) preview.
// Payment records (creem_spends) are kept: they belong to the account's billing history, not to the generation.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";

const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
// Site assets live here, never a user's files.
const PROTECTED_BUCKETS = new Set(["website content"]);
// Other generations can use this generation's files as their input (Recreate, Create Video, upscale…).
const INPUT_KEYS = ["input_urls", "source_urls", "image_urls", "input_images"];

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const sb = (extra = {}) => ({ apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, ...extra });
const q = encodeURIComponent;

async function rest(path, init = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: sb(init.headers) });
  if (!response.ok) throw Error(`supabase ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

// Every URL string anywhere in the value.
function urlsIn(value, out = new Set()) {
  if (typeof value === "string") { if (/^https?:\/\//i.test(value.trim())) out.add(value.trim()); }
  else if (Array.isArray(value)) value.forEach((v) => urlsIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => urlsIn(v, out));
  return out;
}

// A public URL of a file in this project's Storage → { bucket, path }, else null.
export function storageObject(url, base = SUPABASE_URL) {
  if (!base) return null;
  const prefix = `${base}/storage/v1/object/public/`;
  if (!url.startsWith(prefix)) return null;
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

const PROCESSING = /^(processing|pending|queued|submitted|running|generating|in_progress|starting|created|waiting|accepted|planning|designing|transcribing|rendering)$/;

// One query per place (plain filters: file names may contain commas or brackets, which break an or=() list).
async function usedElsewhere(uid, id, url) {
  const filters = [`result_url=eq.${q(url)}`, ...INPUT_KEYS.map((key) => `meta->${key}=cs.${q(JSON.stringify([url]))}`)];
  for (const filter of filters) {
    const rows = await rest(`user_generations?user_id=eq.${q(uid)}&id=neq.${q(id)}&${filter}&select=id&limit=1`);
    if (Array.isArray(rows) && rows.length) return true;
  }
  return false;
}

export default async function handler(request) {
  try {
    if (request.method !== "POST") return json(405, { error: "Use POST" });
    if (!SUPABASE_URL || !SERVICE_KEY) return json(503, { error: "Not available right now." });
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) }).catch(() => null);
    if (!user?.id) return json(401, { error: "Please log in again." });
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id ?? "").trim();
    if (!/^[\w-]{1,64}$/.test(id)) return json(400, { error: "Missing generation." });

    const rows = await rest(`user_generations?id=eq.${q(id)}&user_id=eq.${q(user.id)}&select=id,result_url,meta&limit=1`);
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return json(404, { error: "This generation was not found." });
    const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
    // A running generation is still updated (and maybe refunded) by its worker: it can be deleted once it ends.
    if (PROCESSING.test(String(meta.status || "").toLowerCase()) && !row.result_url) return json(409, { error: "This generation is still running. Delete it when it is finished." });

    const files = new Map();
    for (const url of urlsIn([row.result_url, meta])) {
      const object = storageObject(url);
      if (object && !(await usedElsewhere(user.id, row.id, url))) {
        if (!files.has(object.bucket)) files.set(object.bucket, new Set());
        files.get(object.bucket).add(object.path);
      }
    }

    await rest(`user_generations?id=eq.${q(row.id)}&user_id=eq.${q(user.id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });

    let filesDeleted = 0;
    for (const [bucket, paths] of files) {
      const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${q(bucket)}`, {
        method: "DELETE", headers: sb({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: [...paths] }),
      }).catch((error) => ({ ok: false, status: 0, text: async () => error.message }));
      if (response.ok) filesDeleted += paths.size;
      else console.warn("delete-generation: storage delete failed", { bucket, status: response.status });
    }
    return json(200, { ok: true, filesDeleted });
  } catch (error) {
    console.error("delete-generation error", { message: error?.message });
    return json(500, { error: "Could not delete it right now. Please try again." });
  }
}
