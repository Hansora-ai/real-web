// The real cost of each generation, from the providers themselves (supabase/36_generation_provider_costs.sql):
//   KIE:   GET /api/v1/jobs/recordInfo?taskId=… → data.creditsConsumed, in Kie credits (≈ $0.005 each, KIE_USD_PER_CREDIT)
//   reAPI: GET /v1/tasks/{id}                   → usage.credits, 1 credit = $0.001
// Only finished tasks are recorded; the profit dashboard then uses this cost instead of its estimate.
const TIMEOUT_MS = 8000;
const FINAL_KIE = new Set(["success", "fail"]);
const FINAL_REAPI = new Set(["completed", "failed"]);

export function settings(env = process.env) {
  return {
    supabaseUrl: String(env.SUPABASE_URL || "").replace(/\/+$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || "",
    kieKey: env.KIE_API_KEY || env.KIEAI_API_KEY || "",
    kieBase: String(env.KIE_BASE_URL || "https://api.kie.ai").replace(/\/+$/, ""),
    kieUsdPerCredit: Number(env.KIE_USD_PER_CREDIT) > 0 ? Number(env.KIE_USD_PER_CREDIT) : 0.005,
    reapiKey: env.REAPI_API_KEY || "",
    reapiBase: String(env.REAPI_BASE_URL || "https://reapi.ai/api/v1").replace(/\/+$/, "")
  };
}

// → { status: 'ok', credits, usd } for a finished task, { status: 'pending' } while it runs,
//   { status: 'not_found' } when the provider does not know it, { status: 'error' } on a temporary problem.
export async function taskCost(candidate, cfg, fetchImpl = fetch) {
  const id = encodeURIComponent(candidate.task_id);
  try {
    if (candidate.provider === "reapi") {
      if (!cfg.reapiKey) return { status: "error", reason: "reapi_not_configured" };
      const res = await fetchImpl(`${cfg.reapiBase}/tasks/${id}`, { headers: { Authorization: `Bearer ${cfg.reapiKey}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) return { status: "not_found" };
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) return { status: "error", reason: `reapi_${res.status}` };
      if (String(data.id || data.task_id || "") !== candidate.task_id) return { status: "not_found" };
      if (!FINAL_REAPI.has(String(data.status || ""))) return { status: "pending" };
      const credits = Number(data.usage?.credits);
      // A failed reAPI task is refunded in full unless usage says otherwise.
      const used = Number.isFinite(credits) ? Math.max(0, credits) : data.status === "failed" ? 0 : null;
      if (used == null) return { status: "error", reason: "reapi_no_usage" };
      return { status: "ok", credits: used, usd: round(used * 0.001) };
    }
    if (!cfg.kieKey) return { status: "error", reason: "kie_not_configured" };
    const res = await fetchImpl(`${cfg.kieBase}/api/v1/jobs/recordInfo?taskId=${id}`, { headers: { Authorization: `Bearer ${cfg.kieKey}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) return { status: "error", reason: `kie_${res.status}` };
    const data = body.data;
    if (Number(body.code) !== 200 || !data || String(data.taskId || "") !== candidate.task_id) {
      return [200, 404, 422].includes(Number(body.code)) ? { status: "not_found" } : { status: "error", reason: `kie_code_${body.code}` };
    }
    if (!FINAL_KIE.has(String(data.state || ""))) return { status: "pending" };
    const credits = Number(data.creditsConsumed);
    const used = Number.isFinite(credits) ? Math.max(0, credits) : data.state === "fail" ? 0 : null;
    if (used == null) return { status: "not_found", reason: "kie_no_credits_field" };
    return { status: "ok", credits: used, usd: round(used * cfg.kieUsdPerCredit) };
  } catch (error) {
    return { status: "error", reason: String(error?.name || error?.message || "fetch_failed") };
  }
}

const round = (v) => Math.round(v * 1e6) / 1e6;

async function db(cfg, path, options = {}, fetchImpl = fetch) {
  const res = await fetchImpl(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, "Content-Type": "application/json", ...(options.headers || {}) }
  });
  if (!res.ok) throw new Error(`db_${res.status}_${(await res.text().catch(() => "")).slice(0, 160)}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

// Looks up a batch of finished generations and saves their real cost. Stops before the time budget runs out.
export async function syncProviderCosts({ env = process.env, fetchImpl = fetch, now = Date.now(), sinceDays = 45, limit = 240, concurrency = 6, budgetMs = 22000 } = {}) {
  const cfg = settings(env);
  if (!cfg.supabaseUrl || !cfg.serviceKey) throw new Error("missing_supabase");
  const since = new Date(now - sinceDays * 864e5).toISOString();
  const candidates = await db(cfg, "rpc/provider_cost_candidates", { method: "POST", body: JSON.stringify({ p_since: since, p_limit: limit }) }, fetchImpl) || [];
  const started = Date.now(), counts = { checked: 0, ok: 0, pending: 0, not_found: 0, error: 0, usd: 0 };
  const rows = [];
  let next = 0;
  async function worker() {
    while (next < candidates.length && Date.now() - started < budgetMs) {
      const c = candidates[next++];
      const result = await taskCost(c, cfg, fetchImpl);
      counts.checked++; counts[result.status] = (counts[result.status] || 0) + 1;
      if (result.status === "pending") continue;
      if (result.status === "ok") counts.usd += result.usd;
      rows.push({
        generation_id: c.generation_id, user_id: c.user_id, provider: c.provider, task_id: c.task_id,
        provider_credits: result.credits ?? null, usd: result.usd ?? null, status: result.status,
        attempts: Number(c.attempts || 0) + 1, checked_at: new Date().toISOString()
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, candidates.length) }, worker));
  for (let i = 0; i < rows.length; i += 200) {
    await db(cfg, "generation_provider_costs?on_conflict=generation_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows.slice(i, i + 200)) }, fetchImpl);
  }
  counts.usd = round(counts.usd);
  return { candidates: candidates.length, saved: rows.length, ...counts };
}
