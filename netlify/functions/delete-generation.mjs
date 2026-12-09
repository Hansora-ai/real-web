// Deletes one of the signed-in user's generations forever (Delete button in the Usage preview): the
// user_generations row at once, then its files in our Supabase Storage in the background.
// Payment records (creem_spends) are kept: they belong to the account's billing history, not to the generation.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { SUPABASE_URL, SERVICE_KEY, rest, urlsIn, storageObject, signFiles } from "../../lib/generations/delete.mjs";

const SITE = () => String(process.env.URL || process.env.SITE_BASE || "https://hansora.co").replace(/\/+$/, "");
const PROCESSING = /^(processing|pending|queued|submitted|running|generating|in_progress|starting|created|waiting|accepted|planning|designing|transcribing|rendering)$/;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const q = encodeURIComponent;

export default async function handler(request) {
  try {
    if (request.method !== "POST") return json(405, { error: "Use POST" });
    if (!SUPABASE_URL() || !SERVICE_KEY()) return json(503, { error: "Not available right now." });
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

    const files = [...urlsIn([row.result_url, meta])].filter((url) => storageObject(url));
    await rest(`user_generations?id=eq.${q(row.id)}&user_id=eq.${q(user.id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });

    if (files.length) {
      // A background function answers 202 at once; if it can't be started, the row is still gone.
      await fetch(`${SITE()}/.netlify/functions/delete-generation-files-background`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid: user.id, files, sig: signFiles(user.id, files) }), signal: AbortSignal.timeout(8000),
      }).catch((error) => console.warn("delete-generation: file cleanup not started", { message: error?.message }));
    }
    return json(200, { ok: true });
  } catch (error) {
    console.error("delete-generation error", { message: error?.message });
    return json(500, { error: "Could not delete it right now. Please try again." });
  }
}
