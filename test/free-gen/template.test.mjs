import test from 'node:test';
import assert from 'node:assert/strict';

const { handler: freeTemplate } = await import('../../netlify/functions/free-gen-template.mjs');
const { handler: creditTemplate } = await import('../../netlify/functions/template-unlock.mjs');
const { handler: offer } = await import('../../netlify/functions/free-gen-offer.mjs');
const { readTemplateInput, screeningText } = await import('../../lib/templates/unlock.mjs');

const USER = { id: '11111111-1111-1111-1111-111111111111' };
const FRAME = 'data:image/jpeg;base64,' + 'A'.repeat(200);
const post = (body) => ({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) });
const good = { run_id: 'tpl-12345678', template: 'monthly-dump', name: 'Monthly dump', texts: ['December', ''], frames: [FRAME, FRAME] };

test('template input: frames are required, limited and must be small images', () => {
  assert.equal(readTemplateInput(good).frames.length, 2);
  assert.equal(readTemplateInput(good).text, 'December');
  assert.equal(readTemplateInput({ ...good, frames: [] }).error, 'frames_required');
  assert.equal(readTemplateInput({ ...good, frames: Array(13).fill(FRAME) }).error, 'too_many_frames');
  assert.equal(readTemplateInput({ ...good, frames: ['https://evil.example/a.jpg'] }).error, 'invalid_frame');
  assert.equal(readTemplateInput({ ...good, run_id: 'x' }).error, 'invalid_run_id');
  assert.equal(readTemplateInput({ ...good, template: '../x' }).error, 'invalid_template');
  assert.match(screeningText(readTemplateInput(good)), /Monthly dump.*2 photos or videos[\s\S]*December/);
});

test('ad unlock: checks every frame before taking 1 use', async () => {
  const calls = [];
  const res = await freeTemplate(post(good), {
    authenticate: async () => USER,
    moderate: async (input) => { calls.push(['moderate', input.imageUrls.length, input.maxImages]); return { ok: true }; },
    request: async (path, opts) => { calls.push([path.split('/rpc/')[1], opts.body.p_kind]); return { ok: true, uses: 1 }; }
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, [['moderate', 2, 12], ['free_gen_spend', 'template'], ['video_template_used', undefined]]);
});

test('ad unlock: blocked or unchecked content takes nothing', async () => {
  for (const moderation of [{ ok: false, status: 422, message: 'blocked' }, { ok: false, status: 503, message: 'down' }]) {
    let spent = false;
    const res = await freeTemplate(post(good), { authenticate: async () => USER, moderate: async () => moderation, request: async () => { spent = true; return { ok: true }; } });
    assert.equal(res.statusCode, moderation.status);
    assert.equal(spent, false);
  }
});

test('ad unlock: no uses left is refused', async () => {
  const res = await freeTemplate(post(good), { authenticate: async () => USER, moderate: async () => ({ ok: true }), request: async () => ({ ok: false, reason: 'none_left' }) });
  assert.equal(res.statusCode, 409);
  assert.equal(JSON.parse(res.body).error, 'none_left');
});

function creditDeps(extra = {}) {
  const calls = [];
  let t = 1_000_000;
  return {
    calls,
    deps: {
      authenticate: async () => USER, configured: () => true, now: () => (t += 10_000),
      creem: async (input) => { calls.push(['creem', input.tool]); return { ok: true, moderationId: 'mod_1' }; },
      frames: async () => { calls.push(['frames']); return { ok: true }; },
      readCredits: async () => 10,
      debit: async (uid, cost) => { calls.push(['debit', cost]); return { ok: true, credits: 10 - cost }; },
      recordSpend: async (input) => { calls.push(['spend', input.moderationId, input.cost]); },
      request: async () => (extra.owned ? [{ template: 'monthly-dump' }] : []),
      insert: async (table, value) => { calls.push(['insert', table, value.template]); return value; },
      giveBack: async (uid, n) => { calls.push(['giveBack', n]); },
      ...extra
    }
  };
}

test('credit unlock: Creem, then frames, then 20⚡ charged once, kept for good, Creem spend recorded', async () => {
  const { calls, deps } = creditDeps();
  const res = await creditTemplate(post(good), deps);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, [['creem', 'video-template'], ['frames'], ['debit', 2], ['insert', 'template_unlocks', 'monthly-dump'], ['spend', 'mod_1', 2]]);
});

test('credit unlock: an owned template is still checked but never charged again', async () => {
  const { calls, deps } = creditDeps({ owned: true });
  const res = await creditTemplate(post(good), { ...deps, authenticate: async () => ({ id: 'owner-1' }) });
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).cost, 0);
  assert.deepEqual(calls, [['creem', 'video-template'], ['frames']]);
  const check = await creditTemplate(post({ check: true, template: 'monthly-dump' }), { ...deps, authenticate: async () => ({ id: 'owner-2' }) });
  assert.equal(JSON.parse(check.body).owned, true);
});

test('credit unlock: credits are given back when the purchase cannot be saved', async () => {
  const { calls, deps } = creditDeps({ insert: async () => { throw new Error('db'); } });
  const res = await creditTemplate(post(good), { ...deps, authenticate: async () => ({ id: 'owner-3' }) });
  assert.equal(res.statusCode, 502);
  assert.deepEqual(calls.slice(-1), [['giveBack', 2]]);
});

test('free captions: 1 ad for up to 2 minutes, one token per video', async () => {
  const { handler: captions } = await import('../../netlify/functions/free-gen-captions.mjs');
  const spends = [];
  const deps = { authenticate: async () => USER, token: async () => 'tok', request: async (path, opts) => { spends.push(opts.body.p_kind); return { ok: true, uses: 0 }; } };
  const ok = await captions(post({ seconds: [50, 60] }), deps);
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(JSON.parse(ok.body).tokens, ['tok', 'tok']);
  assert.deepEqual(spends, ['captions']);
  const long = await captions(post({ seconds: [130] }), deps);
  assert.equal(long.statusCode, 400);
  assert.equal(spends.length, 1);
});

test('credit unlock: nothing is charged when Creem or the frame check says no', async () => {
  for (const extra of [
    { creem: async () => ({ ok: false, status: 422, body: { code: 'CONTENT_POLICY_BLOCKED' } }) },
    { frames: async () => ({ ok: false, status: 503, message: 'down' }) }
  ]) {
    const { calls, deps } = creditDeps(extra);
    const res = await creditTemplate(post({ ...good, run_id: 'tpl-' + Math.random().toString(36).slice(2, 12) }), { ...deps, authenticate: async () => ({ id: Math.random().toString() }) });
    assert.ok(res.statusCode >= 400);
    assert.equal(calls.some((c) => c[0] === 'debit'), false);
  }
});

test('credit unlock: not enough credits is refused before charging', async () => {
  const { calls, deps } = creditDeps({ readCredits: async () => 1 });
  const res = await creditTemplate(post(good), { ...deps, authenticate: async () => ({ id: 'poor-user' }) });
  assert.equal(res.statusCode, 402);
  assert.equal(calls.some((c) => c[0] === 'debit'), false);
});

test('offer: the general "use" ad is accepted', async () => {
  const res = await offer(post({ kind: 'use', platform: 'android' }), { authenticate: async () => USER, request: async (path, opts) => ({ ok: true, offer: 'o-1', kind: opts.body.p_kind }) });
  assert.equal(res.statusCode, 200);
  const bad = await offer(post({ kind: 'template' }), { authenticate: async () => USER, request: async () => ({ ok: true }) });
  assert.equal(bad.statusCode, 400);
});
