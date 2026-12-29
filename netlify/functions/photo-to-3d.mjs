// Hansora Photo to 3D on the website (/photo-to-3d.html). The same engine as the ChatGPT app (lib/photo-to-3d/run.mjs):
// same prices, Creem moderation (moderateGeneration) before the charge, one charge, refund when a run fails.
//   POST { photos: [{ view, url }], options, credits } → starts a model
//   GET  → the user's last 3D models; a waiting one is checked (finished: saved, failed or stuck: refunded)
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { quote, start, checkRun, configured, SOURCE } from "../../lib/photo-to-3d/run.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const STATUS = { insufficient_credits: 402, price_changed: 409, moderation_blocked: 422, unavailable: 503, start_failed: 502, provider_rejected: 422 };
const recent = new Map();
const LIMIT = 12;

async function listRuns(userId) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || "";
  const response = await fetch(`${base}/rest/v1/user_generations?user_id=eq.${encodeURIComponent(userId)}&meta->>source=eq.${SOURCE}&select=id,user_id,created_at,result_url,meta&order=created_at.desc&limit=${LIMIT}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`database ${response.status}`);
  return response.json();
}

export function publicRun(row) {
  const m = row.meta || {};
  const status = m.status === "done" ? (m.preview_url ? "done" : "") : m.status === "failed" ? "failed" : "working";
  if (!m.run_id || !status) return null;
  return {
    run_id: m.run_id, status, stage: m.status, created_at: m.started_at || row.created_at, photo_url: m.photo_url || "", options: m.options || null,
    format: m.file_format || "", credits: Math.round((Number(m.cost) || 0) * 10), refunded: m.refunded === true,
    ...(status === "done" ? { preview_url: m.preview_url, download_url: m.download_url || row.result_url || m.preview_url, bytes: Number(m.model_bytes) || 0 } : {}),
  };
}

export default async function handler(request) {
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) }).catch(() => null);
    if (!user?.id) return json(401, { error: "sign_in" });
    if (!configured()) return json(503, { error: "unavailable" });

    if (request.method === "GET") {
      let rows = await listRuns(user.id);
      const waiting = rows.filter((row) => ["queued", "processing", "saving"].includes(row.meta?.status));
      const checked = await Promise.allSettled(waiting.map((row) => checkRun(row)));
      if (checked.some((c) => c.value)) rows = await listRuns(user.id);
      return json(200, { runs: rows.map(publicRun).filter(Boolean) });
    }
    if (request.method !== "POST") return json(405, { error: "method" });

    const body = await request.json().catch(() => ({}));
    const photos = Array.isArray(body.photos) ? body.photos : [];
    const quoted = quote({ photoUrls: photos.map((p) => String(p?.url || "")), views: photos.map((p) => String(p?.view || "")), choices: body.options || {} });
    if (!quoted.ok) return json(400, { error: quoted.error });
    // A double click must not start (and charge) the same model twice.
    const now = Date.now();
    if (now - (recent.get(user.id) || 0) < 5000) return json(429, { error: "wait" });
    recent.set(user.id, now);
    const started = await start({ userId: user.id, ref: quoted.file_ref, credits: body.credits, channel: "web" });
    if (!started.ok) {
      recent.delete(user.id);
      const busy = started.moderation?.code === "MODERATION_UNAVAILABLE";
      return json(busy ? 503 : STATUS[started.error] || 400, { error: busy ? "unavailable" : started.error, credits: started.credits, refunded: started.refunded === true });
    }
    return json(200, { run_id: started.run_id, credits: started.credits_used });
  } catch (error) {
    console.error("photo-to-3d error", { message: error?.message });
    return json(500, { error: "start_failed" });
  }
}
