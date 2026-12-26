// A brand-new user must always get through login with usable free credits.
//
// Why this test exists: from 2 to 8 December 2026 most new users could not log in. The sign-up trigger created
// profiles with credits=3 but empty buckets (payg_credits=0), the login code in public/header.js tried to
// "repair" the buckets from the browser, supabase/37 rightly blocked that write, and the login threw: the header
// stayed on "Login" with no error shown. Then (8–9 Dec) new users kept their free credits outside the bucket and
// every first generation failed with insufficient_credits. Nothing alerted us for a week.
//
// These tests run the real login code from public/header.js against a fake database that enforces the same
// rule as supabase/37 (a user's own login cannot change credits, payg_credits or monthly_credits), and check that
// the newest sign-up triggers give new accounts their free credits in the payg bucket.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const CREDIT_COLUMNS = ['credits', 'payg_credits', 'monthly_credits'];

// A tiny stand-in for the Supabase client: only what getOrCreateProfileOnce uses, with supabase/37's rules.
function fakeSupabase(rows) {
  const calls = [];
  function from(table) {
    assert.equal(table, 'profiles');
    const state = { op: 'select', filters: {}, values: null };
    const builder = {
      select() { return builder; },
      eq(column, value) { state.filters[column] = value; return builder; },
      insert(values) { state.op = 'insert'; state.values = values; return builder; },
      update(values) { state.op = 'update'; state.values = values; return builder; },
      maybeSingle() { return run(true); },
      single() { return run(true); },
      then(resolve, reject) { return run(false).then(resolve, reject); }
    };
    async function run() {
      calls.push({ op: state.op, values: state.values });
      const userId = state.filters.user_id || (state.values && state.values.user_id);
      if (state.op === 'select') return { data: rows.get(userId) ? { ...rows.get(userId) } : null, error: null };
      if (state.op === 'insert') {
        if (rows.has(userId)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "profiles_pkey"' } };
        // supabase/37: a profile created with the user's login always starts with the normal 3 credits.
        const row = { ...state.values, credits: 3, payg_credits: 3, monthly_credits: 0, language: null };
        rows.set(userId, row);
        return { data: { ...row }, error: null };
      }
      const current = rows.get(userId);
      if (!current) return { data: null, error: null };
      if (CREDIT_COLUMNS.some((c) => c in state.values && state.values[c] !== current[c])) {
        return { data: null, error: { code: '42501', message: 'Direct credits updates are not allowed' } };
      }
      rows.set(userId, { ...current, ...state.values });
      return { data: null, error: null };
    }
    return builder;
  }
  return { from, calls };
}

// Load the real getOrCreateProfileOnce from public/header.js (same slicing approach as test/henshin/locales.test.cjs).
function loadLogin(sb) {
  const code = fs.readFileSync(path.join(root, 'public/header.js'), 'utf8');
  const start = code.indexOf('  async function readProfileForAuth(');
  const end = code.indexOf('  async function getUserId(', start);
  assert.ok(start > 0 && end > start, 'login code not found in public/header.js — update this test if it moved');
  const factory = new Function('sb', 'authProfileForUser', 'offerDismissedKey', 'offerPendingKey', 'localStorage', 'console',
    code.slice(start, end) + '\nreturn getOrCreateProfileOnce;');
  return factory(
    sb,
    (user) => ({ email: user.email, isTelegram: false }),
    () => 'offer-dismissed',
    () => 'offer-pending',
    { removeItem() {} },
    { warn() {}, log() {}, error() {} }
  );
}

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'new.user@example.com' };

test('brand-new user with no profile yet: login succeeds with 3 free credits in the payg bucket', async () => {
  const rows = new Map();
  const login = loadLogin(fakeSupabase(rows));
  const profile = await login(user);
  assert.equal(profile.user_id, user.id);
  assert.equal(profile.__hansoraNewSignup, true);
  assert.equal(rows.get(user.id).credits, 3);
  assert.equal(rows.get(user.id).payg_credits, 3);
});

test('profile made by the sign-up trigger with empty buckets (the 2–8 Dec bug): login still succeeds', async () => {
  const rows = new Map([[user.id, { user_id: user.id, email: user.email, credits: 3, monthly_credits: 0, payg_credits: 0, language: null }]]);
  const sb = fakeSupabase(rows);
  const login = loadLogin(sb);
  const profile = await login(user); // before PR 430 this threw "Direct credits updates are not allowed"
  assert.equal(profile.user_id, user.id);
  assert.ok(sb.calls.some((c) => c.op === 'update'), 'expected the blocked bucket repair to be attempted');
  assert.equal(rows.get(user.id).payg_credits, 0, 'the browser must not be able to change credit buckets');
});

test('returning user with healthy buckets: login succeeds without touching credits', async () => {
  const rows = new Map([[user.id, { user_id: user.id, email: user.email, credits: 12, monthly_credits: 2, payg_credits: 10, language: 'en' }]]);
  const sb = fakeSupabase(rows);
  const profile = await loadLogin(sb)(user);
  assert.equal(profile.credits, 12);
  assert.ok(!sb.calls.some((c) => c.op === 'update'), 'no credit write expected for a healthy profile');
});

test('profile created at the same moment by the trigger (duplicate insert): login re-reads and succeeds', async () => {
  const rows = new Map();
  const sb = fakeSupabase(rows);
  const login = loadLogin(sb);
  const realFrom = sb.from;
  let firstRead = true;
  sb.from = (table) => {
    const b = realFrom(table);
    const maybeSingle = b.maybeSingle;
    b.maybeSingle = () => {
      if (firstRead) { // the trigger inserts the row right after our first read
        firstRead = false;
        rows.set(user.id, { user_id: user.id, email: user.email, credits: 3, monthly_credits: 0, payg_credits: 3, language: null });
        return Promise.resolve({ data: null, error: null });
      }
      return maybeSingle();
    };
    return b;
  };
  const profile = await loadLogin(sb)(user);
  assert.equal(profile.user_id, user.id);
});

// The newest definition of each sign-up trigger must put the free credits in payg_credits (PR 432).
function latestDefinition(fn) {
  const files = [
    ...fs.readdirSync(path.join(root, 'supabase')).filter((f) => f.endsWith('.sql')).map((f) => ['supabase', f]),
    ...fs.readdirSync(path.join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).map((f) => ['supabase/migrations', f])
  ];
  // Timestamped migrations (2026…) are newer than the numbered files.
  files.sort((a, b) => {
    const ka = a[0] === 'supabase/migrations' ? `1-${a[1]}` : `0-${a[1].padStart(12, '0')}`;
    const kb = b[0] === 'supabase/migrations' ? `1-${b[1]}` : `0-${b[1].padStart(12, '0')}`;
    return ka.localeCompare(kb);
  });
  let latest = null;
  const pattern = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\s*\\([\\s\\S]*?\\$function\\$;|create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\s*\\([\\s\\S]*?\\$\\$;`, 'gi');
  for (const [dir, file] of files) {
    const sql = fs.readFileSync(path.join(root, dir, file), 'utf8');
    const matches = sql.match(pattern);
    if (matches) latest = { file: `${dir}/${file}`, body: matches[matches.length - 1] };
  }
  return latest;
}

for (const fn of ['handle_new_user', 'handle_new_user_profile']) {
  test(`newest ${fn} gives new accounts their free credits in payg_credits`, () => {
    const def = latestDefinition(fn);
    assert.ok(def, `${fn} definition not found`);
    const insert = def.body.match(/insert\s+into\s+public\.profiles\s*\(([^)]*)\)\s*values\s*\(([^)]*)\)/i);
    assert.ok(insert, `${def.file}: ${fn} no longer inserts into public.profiles — update this test`);
    const cols = insert[1].split(',').map((s) => s.trim());
    const vals = insert[2].split(',').map((s) => s.trim());
    const value = (c) => Number(vals[cols.indexOf(c)]);
    assert.ok(cols.includes('payg_credits'), `${def.file}: ${fn} must set payg_credits for new accounts`);
    assert.ok(value('credits') > 0, `${def.file}: new accounts must get free credits`);
    assert.equal(value('payg_credits'), value('credits'), `${def.file}: free credits must be in the payg bucket, or the first generation fails`);
    // The owner's decision (26 Dec 2026): 20 free credits shown (2.0 stored), 1 Muse 10 s or 2 Muse 5 s.
    assert.equal(value('credits'), 2, `${def.file}: new accounts get 20 free credits (2.0 stored)`);
  });
}

test('the phone app still takes back the untouched 20 free credits of a second account on the same phone', () => {
  const def = latestDefinition('app_device_sign_in');
  assert.ok(def, 'app_device_sign_in definition not found');
  assert.match(def.body, /credits in \(2\.0, 3\.0\) and payg_credits = credits/, `${def.file}: the gift check must match the new 2.0 gift`);
});
