// Tools that exist only in the phone app and may spend only credits bought in the app (Apple / Google Play, through
// RevenueCat): Lipsync Avatar and Kid Cartoon. hansora.co credits are sold through Creem, which does not allow them.
//   - no purchase in the app               -> refused ("app_purchase_required")
//   - purchases in the app only            -> the normal balance is spent, as for every other tool
//   - purchases in the app AND the website -> at most what was bought in the app, minus what ALL these tools already
//                                             used together ("app_credits_limit")
// App purchases are the payments rows whose transaction_id starts with "app:".
export const APP_ONLY_PROVIDERS = ['heygen-avatar-iv', 'heygen-avatar-iii', 'Kid Cartoon Studio'];

export const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const truthy = (value) => value === true || String(value || '').toLowerCase() === 'true';
const round = (value) => Math.round(value * 100) / 100;

// Credits bought in the app and on the website. Only paid (succeeded) rows count.
export function splitPayments(payments) {
  let appCredits = 0; let appCount = 0; let websiteCount = 0;
  for (const row of payments || []) {
    if (String(row?.transaction_id || '').startsWith('app:')) { appCount += 1; appCredits += num(row.credits); } else websiteCount += 1;
  }
  return { appCredits: round(appCredits), appCount, websiteCount };
}

// Credits these tools already took or is about to take: charged and not refunded, plus runs still waiting to be charged.
export function appOnlyUsed(generations) {
  let used = 0;
  for (const row of generations || []) {
    const meta = row?.meta || {};
    if (truthy(meta.refunded) || meta.status === 'failed') continue;
    if (truthy(meta.charged)) used += num(meta.charged_cost ?? meta.cost);
    else if (meta.status === 'processing') used += num(meta.cost);
  }
  return round(used);
}

// { ok: true } or { ok: false, error, ... } for a new run that would cost `cost` credits.
export function decide({ payments, generations, cost }) {
  const { appCredits, appCount, websiteCount } = splitPayments(payments);
  if (!appCount) return { ok: false, error: 'app_purchase_required' };
  if (!websiteCount) return { ok: true };
  const available = round(Math.max(0, appCredits - appOnlyUsed(generations)));
  if (cost > available) return { ok: false, error: 'app_credits_limit', available, needed: cost };
  return { ok: true };
}

// Database and sign-in reads shared by these tools. Every read throws on failure, so the callers fail closed.
export function appCreditDeps() {
  const supabaseUrl = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const get = async (path) => {
    if (!supabaseUrl || !key) throw new Error('missing_supabase_server_env');
    const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, { headers });
    if (!res.ok) throw new Error(`supabase_${res.status}`);
    return res.json();
  };
  const providers = encodeURIComponent(APP_ONLY_PROVIDERS.map((name) => `"${name}"`).join(','));
  return {
    async verifyUser(token) {
      if (!supabaseUrl || !key) return '';
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
      if (!res.ok) return '';
      const data = await res.json().catch(() => null);
      return data?.id ? String(data.id) : '';
    },
    payments: (uid) => get(`payments?uid=eq.${encodeURIComponent(uid)}&status=eq.succeeded&select=transaction_id,credits&limit=5000`),
    generations: (uid) => get(`user_generations?user_id=eq.${encodeURIComponent(uid)}&provider=in.(${providers})&select=meta&limit=5000`),
    existingRun: async (uid, runId) => {
      const found = await get(`user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id&limit=1`);
      return Array.isArray(found) && found.length > 0;
    }
  };
}
