import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';

// A fake Supabase (credits, runs, storage) and a fake render server, so the whole run is tested with its credit steps.
const SUPABASE = 'https://qmaealblegvcwodlmeht.supabase.co';
process.env.SUPABASE_URL = SUPABASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
process.env.MOTION_RENDER_URL = 'https://render.test';
process.env.MOTION_RENDER_SECRET = 'render-test';
delete process.env.CREEM_API_KEY;

const db = { credits: new Map(), rows: new Map(), uploads: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (url.origin !== SUPABASE) return realFetch(input, init);
  const method = init.method || 'GET';
  const q = decodeURIComponent(url.search);
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
  if (url.pathname === '/rest/v1/profiles') {
    const uid = q.match(/user_id=eq\.([^&]+)/)[1];
    if (method === 'GET') return json([{ credits: db.credits.get(uid) ?? 0 }]);
    const expected = Number(q.match(/credits=eq\.([^&]+)/)[1]);
    if (db.credits.get(uid) !== expected) return json([]);
    db.credits.set(uid, JSON.parse(init.body).credits);
    return json([{ credits: db.credits.get(uid) }]);
  }
  if (url.pathname === '/rest/v1/user_generations') {
    if (method === 'POST') { const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...JSON.parse(init.body) }; db.rows.set(row.id, row); return json([row]); }
    const id = q.match(/id=eq\.([^&]+)/)?.[1];
    const row = db.rows.get(id);
    if (method === 'GET') return json(row && q.includes(`meta->>source=eq.${row.meta.source}`) ? [row] : []);
    const status = q.match(/meta->>status=eq\.([^&]+)/)?.[1];
    if (!row || row.meta.status !== status) return json([]);
    Object.assign(row, JSON.parse(init.body));
    return json([row]);
  }
  if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) return json({ url: `${url.pathname.replace('/storage/v1', '')}?token=t` });
  if (url.pathname.startsWith('/storage/v1/object/')) { db.uploads.push(url.pathname); return json({ Key: 'ok' }); }
  return json({ error: 'not faked' }, 404);
};

const { editCost, toEnginePlan, parsePlan, transcriptText, qualityText, editorContent, MAX_INPUT_SECONDS } = await import('../../lib/video-editor/plan.mjs');
const { quoteEdit, startEdit, runEdit, requestPlan, clipUrls, refundIfStuck } = await import('../../lib/video-editor/remote.mjs');
const { publicGeneration } = await import('../../netlify/functions/hansora-mcp.mjs');
const { APPS, appForUrl, toolAllowed } = await import('../../lib/hansora-mcp/apps.mjs');

const clipInfo = (o = {}) => ({ duration: 30, width: 1920, height: 1080, has_audio: true, ...o });

test('the price keeps a margin over the measured cost and grows with the footage', () => {
  assert.deepEqual([10, 60, 120].map((s) => editCost(s) * 10), [20, 40, 70]);
  assert.equal(editCost(500), editCost(MAX_INPUT_SECONDS), 'never more than the 2-minute price');
  // Cost estimate: $0.08 + $0.0025/s; a credit is about $0.09 net; at least 30% margin.
  for (const s of [5, 30, 90, 120]) assert.ok(editCost(s) * 0.09 * 0.7 >= 0.08 + 0.0025 * s, `${s}s`);
});

test("Claude's plan becomes the render server's plan; titles stay on their part", () => {
  const answer = parsePlan('Here it is:\n```json\n' + JSON.stringify({
    summary: 'Kept the best take.', aspect: '9:16',
    segments: [
      { clip: 1, from: 2, to: 5, transition: 'fade', transition_seconds: 0.5 },
      { clip: 9, from: 0, to: 3 },
      { clip: 2, from: 1, to: 1.05 },
      { clip: 2, from: 4, to: 8, stabilize: true },
    ],
    texts: [{ segment: 3, at: 1, duration: 2, text: 'Second place' }, { segment: 1, at: 0, text: 'dropped part' }, { segment: 0, at: 0, duration: 99, text: 'Hook', position: 'top' }],
    captions: { style: 'bold' }, fade_out: true,
  }) + '\n```');
  const { plan, length, summary } = toEnginePlan(answer, [clipInfo(), clipInfo({ duration: 10 })]);
  assert.equal(summary, 'Kept the best take.');
  assert.equal(plan.aspect, '9:16');
  assert.deepEqual(plan.segments.map((s) => [s.clip, s.from, s.to, s.stabilize]), [[0, 2, 5, false], [1, 4, 8, true]]);
  assert.equal(length, 6.5);
  assert.deepEqual(plan.texts.map((t) => [t.text, t.start, t.end]), [['Second place', 3.5, 5.5], ['Hook', 0, 10]]);
  assert.equal(plan.captions.style, 'bold');
  assert.equal(plan.music, null, 'no music yet');
  assert.equal(toEnginePlan(answer, [clipInfo(), clipInfo({ duration: 10 })], { aspect: '1:1' }).plan.aspect, '1:1', "the user's shape wins");
  assert.throws(() => toEnginePlan({ segments: [] }, [clipInfo()]), /empty_plan/);
  assert.throws(() => toEnginePlan(null, [clipInfo()]), /plan_unreadable/);
  assert.equal(parsePlan('no json here'), null);
});

test('Claude sees every word with its time, the shot scores and the sheets', () => {
  assert.equal(transcriptText([['hey', 0.1, 0.3], ['guys', 0.35, 0.6], ['so', 2, 2.2]]), 'hey(0.10-0.30) guys(0.35-0.60)\nso(2.00-2.20)');
  assert.match(qualityText({ per_second: [{ t: 0, blur: 5, light: 50, motion: 2, shake: 1, loud: -20 }], frozen: [[3, 4]], black: [] }), /typical blur 5\.0\nsec blur light motion shake loud\n0 5 50 2 1 -20\nfrozen: 3-4/);
  const content = editorContent({ clips: [{ ...clipInfo(), sheets: [{ from: 0, to: 11, url: 'https://x/s.jpg' }], words: [], quality: null }], request: 'make it for TikTok', aspect: '9:16' });
  assert.deepEqual(content.filter((c) => c.type === 'image').map((c) => c.source.url), ['https://x/s.jpg']);
  const text = content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  assert.match(text, /CLIP 1: 30\.0 s, 1920×1080 \(landscape\), with sound/);
  assert.match(text, /make it for TikTok/);
  assert.match(text, /chose the shape 9:16/);
});

test('the Video Editor is its own ChatGPT app; Hansora AI does not show its tools', () => {
  const app = appForUrl('https://hansora.co/video-editor/app/mcp');
  assert.equal(app.id, 'video-editor');
  assert.equal(appForUrl('https://hansora.co/video-editor/mcp').id, 'video-editor');
  for (const tool of ['quote_video_edit', 'start_video_edit', 'get_generation', 'get_account']) assert.equal(toolAllowed(app, tool), true, tool);
  for (const tool of ['create_generation', 'quote_upscale']) assert.equal(toolAllowed(app, tool), false, tool);
  for (const tool of ['quote_video_edit', 'start_video_edit']) assert.equal(toolAllowed(APPS.main, tool), false, tool);
  assert.match(app.instructions, /Not available in this app yet: adding music/);
});

const fakeRender = (log, { analyze, edit } = {}) => async (kind, args) => {
  log.push([kind, args]);
  if (kind === 'intake') return { clips: args.clips.map((_, i) => ({ duration: [20, 15][i] ?? 10, width: 1080, height: 1920, has_audio: true })) };
  if (kind === 'measure') return { clips: args.clips.map((_, i) => ({ duration: [20, 15][i] ?? 10, width: 1080, height: 1920, has_audio: true, video: true })) };
  if (kind === 'analyze') {
    if (analyze) return analyze(args);
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(600)]).toString('base64');
    return { language: 'en', clips: args.clips.map((_, i) => ({ duration: [20, 15][i], width: 1080, height: 1920, has_audio: true, sheets: [{ from: 0, to: 11, data: jpg }], words: [['hello', 1, 1.4]], quality: { per_second: [] }, scenes: [], silences: [] })) };
  }
  if (kind === 'edit') { if (edit) return edit(args); return { bytes: 12345, duration: 6, width: 1080, height: 1920 }; }
  throw Error(`unexpected ${kind}`);
};

test('quote saves the clips with single-use links and prices the footage; nothing is charged', async () => {
  const uid = crypto.randomUUID();
  db.credits.set(uid, 100);
  const log = [];
  const q = await quoteEdit({ userId: uid, links: ['https://files.openai.test/a', 'https://files.openai.test/b'] }, { render: fakeRender(log) });
  assert.equal(q.ok, true);
  assert.equal(q.seconds, 35);
  assert.equal(q.credits, editCost(35) * 10);
  assert.match(q.file_ref, /^ve1\.[0-9a-f-]{36}\.2$/);
  assert.equal(log[0][0], 'intake');
  assert.deepEqual(log[0][1].clips.map((c) => c.url), ['https://files.openai.test/a', 'https://files.openai.test/b']);
  assert.ok(log[0][1].clips.every((c) => c.upload_url.startsWith(`${SUPABASE}/storage/v1/object/upload/sign/`)));
  assert.equal(db.credits.get(uid), 100, 'nothing charged');
  const long = await quoteEdit({ userId: uid, links: ['https://a.test/x'] }, { render: async () => ({ clips: [{ duration: 200 }] }) });
  assert.deepEqual([long.ok, long.error], [false, 'too_long']);
  const slow = await quoteEdit({ userId: uid, links: ['https://a.test/x'] }, { render: async () => { throw Object.assign(Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }); } });
  assert.equal(slow.error, 'intake_slow');
  assert.equal((await quoteEdit({ userId: uid, links: [] })).error, 'video_missing');
  assert.deepEqual(clipUrls(uid, 'bad-ref'), null);
});

test('a full run: charged once, analysed, planned by Claude, rendered and finished', async () => {
  const uid = crypto.randomUUID();
  db.credits.set(uid, 100);
  const log = [];
  const render = fakeRender(log);
  const q = await quoteEdit({ userId: uid, links: ['https://f.test/a', 'https://f.test/b'] }, { render });
  let background = null;
  const wrong = await startEdit({ userId: uid, ref: q.file_ref, credits: q.credits + 10 }, { render, startBackground: async () => true });
  assert.deepEqual([wrong.error, wrong.credits], ['price_changed', q.credits]);
  const started = await startEdit({ userId: uid, ref: q.file_ref, request: 'TikTok, keep it short', aspect: '9:16', credits: q.credits }, { render, startBackground: async (id) => { background = id; return true; } });
  assert.equal(started.ok, true);
  const cost = editCost(35);
  assert.equal(db.credits.get(uid), 100 - cost, 'charged once');
  assert.equal(started.credits_used, cost * 10);
  let asked = null;
  const result = await runEdit(background, {
    render, speechToken: async () => 'single-use', uploadFile: async (u, r, name) => `${SUPABASE}/storage/v1/object/public/b/${name}`,
    requestPlan: async (input) => { asked = input; return { plan: toEnginePlan({ summary: 'Best take kept.', segments: [{ clip: 2, from: 1, to: 7 }] }, input.clips).plan, length: 6, summary: 'Best take kept.', provider: 'reapi', usage: {} }; },
  });
  assert.equal(result, 'done');
  assert.equal(asked.request, 'TikTok, keep it short');
  assert.equal(asked.aspect, '9:16');
  assert.equal(asked.clips[0].sheets[0].url.endsWith('sheet-1-1.jpg'), true);
  const kinds = log.map(([k]) => k);
  assert.deepEqual(kinds, ['intake', 'measure', 'measure', 'analyze', 'edit']);
  const editArgs = log.find(([k]) => k === 'edit')[1];
  assert.deepEqual(editArgs.clips.map((c) => c.words), [[['hello', 1, 1.4]], [['hello', 1, 1.4]]]);
  const row = db.rows.get(background);
  assert.equal(row.meta.status, 'done');
  assert.equal(row.meta.resolution, '1080p', 'the card does not offer an upscale of a 1080p edit');
  assert.match(row.result_url, /edit-final\.mp4$/);
  assert.equal(row.meta.summary, 'Best take kept.');
  assert.equal(db.credits.get(uid), 100 - cost, 'no refund for a finished edit');
  const shown = publicGeneration(row);
  for (const key of ['plan', 'clip_urls', 'usage']) assert.equal(key in shown.meta, false, key);
  assert.equal(shown.meta.summary, 'Best take kept.');
  assert.equal(await runEdit(background, { render }), 'nothing to do', 'a run is done only once');
});

test('any failure gives the credits back once', async () => {
  for (const failing of ['analyze', 'plan', 'edit']) {
    const uid = crypto.randomUUID();
    db.credits.set(uid, 50);
    const render = fakeRender([], {
      analyze: failing === 'analyze' ? () => { throw Error('render server down'); } : undefined,
      edit: failing === 'edit' ? () => { throw Error('ffmpeg failed'); } : undefined,
    });
    const q = await quoteEdit({ userId: uid, links: ['https://f.test/a'] }, { render });
    let id = null;
    await startEdit({ userId: uid, ref: q.file_ref, credits: q.credits }, { render, startBackground: async (rowId) => { id = rowId; return true; } });
    assert.equal(db.credits.get(uid), 50 - editCost(20));
    const result = await runEdit(id, {
      render, speechToken: async () => 't', uploadFile: async () => `${SUPABASE}/storage/v1/object/public/b/s.jpg`,
      requestPlan: async (input) => { if (failing === 'plan') throw Error('All providers failed'); return { plan: toEnginePlan({ segments: [{ clip: 1, from: 0, to: 5 }] }, input.clips).plan, length: 5, summary: '', provider: 'kie' }; },
    });
    assert.equal(result, 'failed', failing);
    assert.equal(db.credits.get(uid), 50, `refunded after a failed ${failing}`);
    const row = db.rows.get(id);
    assert.equal(row.meta.status, 'failed');
    assert.equal(row.meta.refunded, true);
    assert.equal(await refundIfStuck(row), null, 'a failed run is not refunded again');
    assert.equal(db.credits.get(uid), 50);
  }
});

test('no charge when the balance is too low, the worker can not start, or the run gets stuck', async () => {
  const uid = crypto.randomUUID();
  db.credits.set(uid, 1);
  const render = fakeRender([]);
  const q = await quoteEdit({ userId: uid, links: ['https://f.test/a'] }, { render });
  const poor = await startEdit({ userId: uid, ref: q.file_ref, credits: q.credits }, { render, startBackground: async () => true });
  assert.equal(poor.error, 'insufficient_credits');
  assert.equal(db.credits.get(uid), 1);
  db.credits.set(uid, 100);
  const busy = await startEdit({ userId: uid, ref: q.file_ref, credits: q.credits }, { render, startBackground: async () => false });
  assert.deepEqual([busy.error, busy.refunded], ['busy', true]);
  assert.equal(db.credits.get(uid), 100, 'given back when the worker could not start');
  let id;
  await startEdit({ userId: uid, ref: q.file_ref, credits: q.credits }, { render, startBackground: async (rowId) => { id = rowId; return true; } });
  const row = db.rows.get(id);
  assert.equal(await refundIfStuck(row), null, 'a fresh run is left alone');
  row.meta.started_at = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  assert.equal((await refundIfStuck(row)).refunded, true, 'a run that never left the queue is refunded');
  assert.equal(db.credits.get(uid), 100);
});

test('a plan Claude gets wrong is asked for once more; providers fall back', async () => {
  const clips = [{ ...clipInfo(), sheets: [], words: [], quality: null }];
  const calls = [];
  const answers = ['no json at all', '```json\n{"segments":[{"clip":1,"from":1,"to":4}],"summary":"ok"}\n```'];
  const providers = [
    { name: 'reapi', key: () => 'k', url: () => 'https://reapi.test', headers: () => ({}), extra: {} },
    { name: 'kie', key: () => 'k', url: () => 'https://kie.test', headers: () => ({}), extra: {} },
  ];
  const call = async (url, headers, body) => {
    calls.push([url, body.messages.length]);
    if (url === 'https://reapi.test') throw Error('HTTP 500');
    return { content: [{ type: 'text', text: answers.shift() }] };
  };
  const out = await requestPlan({ clips, request: '' }, { providers, call, log: {} });
  assert.equal(out.provider, 'kie');
  assert.deepEqual(out.plan.segments.map((s) => [s.from, s.to]), [[1, 4]]);
  assert.deepEqual(calls, [['https://reapi.test', 1], ['https://kie.test', 1], ['https://kie.test', 3]]);
  await assert.rejects(requestPlan({ clips, request: '' }, { providers: [{ ...providers[0], key: () => '' }], call, log: {} }), /All providers failed/);
});
