// Hansora Photo to 3D: every 2 minutes, runs that wait too long are checked (lib/photo-to-3d/run.mjs checkRun):
// a finished model is saved even if KIE's callback was lost, and a failed or stuck run is refunded once.
import { checkRun, SOURCE } from "../../lib/photo-to-3d/run.mjs";

export const config = { schedule: "*/2 * * * *" };

export default async (request) => {
  const payload = await request.json().catch(() => null);
  if (!payload?.next_run) return new Response(null, { status: 401 });
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || "";
  const response = await fetch(`${base}/rest/v1/user_generations?meta->>source=eq.${SOURCE}&meta->>status=in.(queued,processing,saving)&result_url=is.null&select=id,user_id,created_at,meta&order=created_at.asc&limit=10`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000),
  });
  const rows = response.ok ? await response.json() : [];
  await Promise.allSettled((rows || []).map((row) => checkRun(row)));
  return Response.json({ ok: true, checked: rows?.length || 0 });
};
