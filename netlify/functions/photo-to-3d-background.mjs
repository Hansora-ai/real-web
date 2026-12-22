// Hansora Photo to 3D: saves a finished model (see lib/photo-to-3d/run.mjs). KIE's callback, the sweep and the card's
// check call this; the run's token is required, and KIE's own task status is read again (the callback body is not
// trusted). The move to "saving" is a claim, so a model is saved once.
import { saveResult, tokenMatches } from "../../lib/photo-to-3d/run.mjs";

export async function handler(event) {
  try {
    const query = event.queryStringParameters || {};
    let body = {};
    try { body = JSON.parse(event.body || "{}") || {}; } catch { body = {}; }
    const rowId = String(query.id || body.row_id || "");
    const token = String(query.token || body.token || "");
    if (!/^[0-9a-f-]{36}$/i.test(rowId) || !tokenMatches(rowId, token)) return { statusCode: 403, body: "forbidden" };
    return { statusCode: 200, body: await saveResult(rowId) };
  } catch (error) {
    console.error("photo-to-3d-background failed", { message: error?.message });
    return { statusCode: 200, body: "failed" };
  }
}
