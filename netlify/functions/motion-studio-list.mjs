// Motion Studio: the user's last 12 runs for the history on the page (generating, ready or failed).
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { configured, listRuns } from "../../lib/motion-studio/store.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
// The browser transcribes before the server takes over; a run left there for this long was abandoned.
const ABANDONED_MS = 30 * 60 * 1000;

export default async function handler(request) {
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) });
    if (!user) return json(401, { error: "Sign in to use Motion Studio." });
    if (!configured()) return json(503, { error: "Motion Studio is not available right now." });
    const rows = await listRuns(user.id, 12);
    const now = Date.now();
    const runs = rows.filter((r) => r.run_id).map((r) => {
      let status = r.status === "done" || r.status === "failed" ? r.status : "working";
      if (r.status === "transcribing" && now - (Date.parse(r.created_at) || now) > ABANDONED_MS) status = "failed";
      return {
        run_id: r.run_id, status, stage: r.status, created_at: r.created_at, duration: Number(r.duration) || 0, width: Number(r.width) || 0, height: Number(r.height) || 0,
        thumb: r.thumb || "", video_url: r.status === "done" ? r.video_url || "" : "", refunded: r.refunded === true,
        prompt: typeof r.prompt === "string" ? r.prompt : "", options: r.options && typeof r.options === "object" ? r.options : null, captions: r.captions !== false,
      };
    });
    return json(200, { runs });
  } catch (error) {
    console.error("motion-studio-list error", { message: error?.message });
    return json(500, { error: "Could not load your videos." });
  }
}
