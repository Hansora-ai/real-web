// Hansora Video Editor background run for ChatGPT (see lib/video-editor/remote.mjs): analysis, Claude's edit plan
// and the render, in one background function. The run claims its status first, so it runs once.
import { runEdit } from "../../lib/video-editor/remote.mjs";

export async function handler(event) {
  try {
    const body = JSON.parse(event.body || "{}");
    if (!/^[0-9a-f-]{36}$/i.test(String(body.row_id || ""))) return { statusCode: 400, body: "bad request" };
    return { statusCode: 200, body: await runEdit(body.row_id) };
  } catch (error) {
    console.error("video-editor-background failed", { message: error?.message });
    return { statusCode: 200, body: "failed" };
  }
}
