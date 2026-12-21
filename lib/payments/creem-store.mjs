// Hansora's side of Creem Customer Credits, in Supabase:
//   creem_accounts  one row per user: their Creem customer and "generation" wallet
//   creem_spends    one row per paid generation by a user with a Creem wallet: what it cost and the moderation ID
//                   that cleared it. creem-credits-sync debits the Creem wallet from these rows, and reverses the
//                   debit when the generation was refunded.
// See supabase/migrations/20261205120000_creem_credits.sql.
const env = () => ({
  url: String(process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
  key: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || '',
});
export const storeConfigured = () => { const { url, key } = env(); return Boolean(url && key); };

// `profile` picks another schema (Hansora Automation tables live in "automation").
export async function rest(path, { method = 'GET', body, prefer, profile, fetchImpl = fetch } = {}) {
  const { url, key } = env();
  const res = await fetchImpl(`${url}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(prefer ? { Prefer: prefer } : {}), ...(profile ? { 'Accept-Profile': profile, 'Content-Profile': profile } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(new Error(`database_${res.status}`), { status: res.status, detail: (await res.text()).slice(0, 300) });
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const q = encodeURIComponent;

export async function getAccount(userId, opts) {
  const rows = await rest(`creem_accounts?user_id=eq.${q(userId)}&select=user_id,customer_id,account_id`, opts);
  return rows?.[0] || null;
}

export async function saveAccount({ userId, customerId, accountId }, opts) {
  await rest('creem_accounts?on_conflict=user_id', { ...opts, method: 'POST', prefer: 'resolution=merge-duplicates', body: [{ user_id: userId, customer_id: customerId, account_id: accountId }] });
}

// The user's sign-in email (Supabase auth), needed to create their Creem customer.
export async function userEmail(userId, { fetchImpl = fetch } = {}) {
  const { url, key } = env();
  const res = await fetchImpl(`${url}/auth/v1/admin/users/${q(userId)}`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return '';
  return String((await res.json().catch(() => null))?.email || '');
}

export async function readCredits(userId, opts) {
  const rows = await rest(`profiles?user_id=eq.${q(userId)}&select=credits`, opts);
  const n = Number(rows?.[0]?.credits);
  return Number.isFinite(n) ? n : null;
}

// One row per moderation ID: a retried request never records the same spend twice.
export async function recordSpend({ moderationId, userId, accountId, cost, tool, runId }, opts) {
  await rest('creem_spends?on_conflict=moderation_id', {
    ...opts, method: 'POST', prefer: 'resolution=ignore-duplicates',
    body: [{ moderation_id: moderationId, user_id: userId, account_id: accountId || null, cost, tool: tool || null, run_id: runId || null, status: 'pending' }],
  });
}

export async function pendingSpends(limit = 50, opts) {
  return (await rest(`creem_spends?status=eq.pending&order=created_at.asc&limit=${limit}&select=*`, opts)) || [];
}

export async function debitedSpendsToCheck(sinceIso, limit = 200, opts) {
  return (await rest(`creem_spends?status=eq.debited&run_id=not.is.null&created_at=gte.${q(sinceIso)}&order=created_at.asc&limit=${limit}&select=*`, opts)) || [];
}

export async function updateSpend(moderationId, fields, opts) {
  await rest(`creem_spends?moderation_id=eq.${q(moderationId)}`, { ...opts, method: 'PATCH', body: { ...fields, updated_at: new Date().toISOString() } });
}

// Was the generation behind this run refunded? Generators mark refunds on user_generations.meta.refunded. Only a
// fully refunded run counts (every row of it), so a partial refund never gives back more than was returned.
export async function generationRefunded(userId, runId, opts) {
  const rows = await rest(`user_generations?user_id=eq.${q(userId)}&meta->>run_id=eq.${q(runId)}&select=meta&limit=20`, opts);
  return Array.isArray(rows) && rows.length > 0 && rows.every(r => r?.meta?.refunded === true || r?.meta?.refunded === 'true');
}
