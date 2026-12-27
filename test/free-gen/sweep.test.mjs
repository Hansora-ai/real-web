import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://proj.supabase.co';
const { followFreeGeneration } = await import('../../netlify/functions/free-gen-check.mjs');
const { sweep, default: scheduled } = await import('../../netlify/functions/free-gen-sweep.mjs');

const NOW = Date.parse('2026-12-27T06:00:00Z');
function world({ minutes, provider }) {
  const row = { id: 'r1', kind: 'video', result_url: null, created_at: new Date(NOW - minutes * 60000).toISOString(), meta: { free_gen: true, status: 'processing' } };
  const calls = [];
  const deps = {
    now: () => NOW,
    request: async (path) => { if (path.includes('/rpc/')) { calls.push(path.split('/rpc/')[1]); return {}; } return [{ ...row }]; },
    update: async (_t, _q, value) => { row.meta = value.meta; calls.push('closed'); return []; },
    kieCheck: async () => { calls.push('asked'); if (provider === 'done') row.result_url = 'https://x/v.mp4'; return { body: JSON.stringify({ status: provider }) }; }
  };
  return { deps, calls };
}

test('a video that finished hours ago while nobody looked is delivered, not given up', async () => {
  const w = world({ minutes: 240, provider: 'done' });
  assert.equal((await followFreeGeneration('u', 'fg-12345678', w.deps)).body.status, 'done');
  assert.deepEqual(w.calls, ['asked', 'free_gen_settle', 'free_gen_status']);
});

test('still running: waits; too old and still not ready: closed and the ads come back', async () => {
  const young = world({ minutes: 10, provider: 'pending' });
  assert.equal((await followFreeGeneration('u', 'fg-12345678', young.deps)).body.status, 'pending');
  assert.deepEqual(young.calls, ['asked']);
  const old = world({ minutes: 31, provider: 'pending' });
  assert.equal((await followFreeGeneration('u', 'fg-12345678', old.deps)).body.status, 'failed');
  assert.deepEqual(old.calls, ['asked', 'closed', 'free_gen_refund', 'free_gen_status']);
});

test('sweep: only unsettled free jobs; one broken job does not stop the others', async () => {
  let asked = '';
  const seen = [];
  const out = await sweep({
    now: () => NOW,
    request: async (path) => { asked = path; return [{ user_id: 'a', run_id: 'fg-aaaaaaaa' }, { user_id: 'b', run_id: 'fg-bbbbbbbb' }, { user_id: 'c', run_id: 'bad id' }]; },
    follow: async (user) => { seen.push(user); if (user === 'a') throw new Error('x'); return { body: { status: 'done' } }; }
  });
  assert.match(asked, /status=eq\.reserved&kind=in\.\(image,video\)/);
  assert.deepEqual(seen, ['a', 'b']);
  assert.deepEqual(out, { checked: 2, finished: 1 });
});

test('the sweep only runs from the schedule', async () => {
  assert.equal((await scheduled(new Request('https://x', { method: 'POST', body: '{}' }))).status, 401);
});
