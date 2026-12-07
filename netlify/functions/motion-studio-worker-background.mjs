// Motion Studio, step 3 (background, up to 15 minutes): Claude designs and writes the animation code.
// Only a paid run in status "planning" is processed, and the claim to "designing" makes it run once,
// so calling this endpoint again can't start a second (paid) model call.
import { getRun, moveRun, failAndRefund } from "../../lib/motion-studio/store.mjs";
import { requestDesign } from "../../lib/motion-studio/claude.mjs";
import { wordObjects } from "../../public/motion-studio/plan.mjs";

export async function handler(event) {
  let row = null;
  try {
    const body = JSON.parse(event.body || "{}");
    if (!/^[0-9a-f-]{36}$/i.test(String(body.row_id || ""))) return { statusCode: 400, body: "bad request" };
    const found = await getRun(body.row_id);
    if (!found || found.meta?.status !== "planning") return { statusCode: 200, body: "nothing to do" };
    row = await moveRun(found, "planning", { status: "designing", designing_at: new Date().toISOString() });
    if (!row) return { statusCode: 200, body: "already running" };
    const m = row.meta;
    const result = await requestDesign({ frames: m.frames || [], transcript: m.transcript || "", words: wordObjects(m.words), images: m.images || [], duration: m.duration, width: m.width, height: m.height, prompt: m.user_prompt || "", captions: m.captions !== false, face: m.face || [], options: m.options });
    const done = await moveRun(row, "designing", { status: "done", code: result.code, provider: result.provider, usage: result.usage, finished_at: new Date().toISOString() });
    if (!done) console.warn("motion-studio worker: run changed while designing", { id: row.id });
    return { statusCode: 200, body: "done" };
  } catch (error) {
    console.error("motion-studio worker failed", { id: row?.id, message: error?.message, details: error?.details });
    if (row) await failAndRefund(row, "designing", (error?.details || [error?.message]).join(" | ")).catch(() => {});
    return { statusCode: 200, body: "failed" };
  }
}
