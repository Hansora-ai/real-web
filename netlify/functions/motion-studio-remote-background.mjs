// Motion Studio background steps for runs with no user browser (ChatGPT): "prepare" and "render"
// (see lib/motion-studio/remote.mjs). Each step claims its status first, so it runs once.
import { prepareStep, renderStep, SITE } from "../../lib/motion-studio/remote.mjs";

async function startWorker(rowId) {
  try {
    const response = await fetch(`${SITE()}/.netlify/functions/motion-studio-worker-background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row_id: rowId }), signal: AbortSignal.timeout(6000),
    });
    return response.ok || response.status === 202;
  } catch { return false; }
}

export async function handler(event) {
  try {
    const body = JSON.parse(event.body || "{}");
    if (!/^[0-9a-f-]{36}$/i.test(String(body.row_id || ""))) return { statusCode: 400, body: "bad request" };
    const result = body.step === "render" ? await renderStep(body.row_id) : body.step === "prepare" ? await prepareStep(body.row_id, { startWorker }) : "unknown step";
    return { statusCode: 200, body: result };
  } catch (error) {
    console.error("motion-studio-remote-background failed", { message: error?.message });
    return { statusCode: 200, body: "failed" };
  }
}
