// Motion Studio, step 4: the page asks for the status of a run until the animation code is ready.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { configured, findRun, failAndRefund } from "../../lib/motion-studio/store.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const STUCK_MS = 16 * 60 * 1000; // longer than a background function can run

export default async function handler(request) {
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) });
    if (!user) return json(401, { error: "Sign in to use Motion Studio." });
    if (!configured()) return json(503, { error: "Motion Studio is not available right now." });
    const runId = new URL(request.url).searchParams.get("run_id") || "";
    // Page runs have a UUID; background (ChatGPT) runs are "<user>-mcp-motion-<uuid>".
    if (!/^[0-9a-f-]{36}$/i.test(runId) && !/^[0-9a-f-]{36}-mcp-motion-[0-9a-f-]{36}$/i.test(runId)) return json(400, { error: "Unknown run." });
    let row = await findRun(user.id, runId);
    if (!row) return json(404, { error: "Unknown run." });
    const m = row.meta || {};
    // A run that never finished (the background function was stopped) is failed and refunded once.
    const since = Date.parse(m.designing_at || m.planned_at || "") || 0;
    if ((m.status === "designing" || m.status === "planning") && since && Date.now() - since > STUCK_MS) {
      const result = await failAndRefund(row, m.status, "timed_out");
      return json(200, { status: "failed", refunded: result.refunded, error: "This took too long." });
    }
    if (m.status === "done") return json(200, {
      status: "done", code: m.code, words: m.words || [], duration: m.duration, width: m.width, height: m.height, captions: m.captions !== false, face: m.face || [], options: m.options || null,
      images: (m.images || []).map(({ url, name, width, height }) => ({ url, name, width, height })), video_url: m.video_url || "", thumb: m.frames?.[0]?.url || "",
    });
    if (m.status === "failed") return json(200, { status: "failed", refunded: Boolean(m.refunded) });
    return json(200, { status: m.status || "pending" });
  } catch (error) {
    console.error("motion-studio-check error", { message: error?.message });
    return json(500, { error: "Could not check the status." });
  }
}
