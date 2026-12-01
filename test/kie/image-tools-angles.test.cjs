// Full Angles runs on GPT Image 2.6 at reAPI; Expand stays on Nano Banana Pro at KIE.
const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.KIE_API_KEY = 'kie';
process.env.REAPI_API_KEY = 'reapi';
const run = require('../../netlify/functions/run-image-tools.js').handler;

function mock() {
  const state = { rows: [], credits: 10, kie: [], reapi: [] };
  state.fetch = async (url, options = {}) => {
    const u = new URL(url), body = options.body ? JSON.parse(options.body) : null, method = options.method || 'GET';
    if (u.pathname === '/auth/v1/user') return Response.json({ id: 'user-1' });
    if (u.hostname === 'reapi.ai') { state.reapi.push(body); return Response.json({ id: 'reapi-task-1', status: 'processing' }); }
    if (u.hostname === 'api.kie.ai') { state.kie.push(body); return Response.json({ code: 200, data: { taskId: 'kie-task-1' } }); }
    if (u.pathname === '/rest/v1/profiles') {
      if (method === 'PATCH') { state.credits = body.credits; return Response.json([{ credits: state.credits }]); }
      return Response.json([{ credits: state.credits }]);
    }
    if (u.pathname === '/rest/v1/user_generations') {
      if (method === 'POST') { state.rows.push({ id: 'row-1', ...body }); return Response.json([state.rows.at(-1)]); }
      if (method === 'PATCH') { const row = state.rows[0]; if (row) Object.assign(row, body); return Response.json(row ? [row] : []); }
      return Response.json(state.rows);
    }
    throw new Error('unexpected ' + method + ' ' + url);
  };
  return state;
}
const event = (tool, imageUrls) => ({ httpMethod: 'POST', headers: { authorization: 'Bearer session' }, body: JSON.stringify({ uid: 'user-1', run_id: 'run-' + tool, tool, imageUrls }) });

test('Full Angles submits GPT Image 2.6 to reAPI at 2K 16:9 and is followed as a reAPI image', async () => {
  const m = mock(), original = global.fetch; global.fetch = m.fetch;
  try {
    const result = JSON.parse((await run(event('different_angles', ['https://uploads.test/a.png', 'https://uploads.test/b.png']))).body);
    assert.equal(result.submitted, true, JSON.stringify(result)); assert.equal(result.taskId, 'reapi-task-1');
    assert.equal(m.kie.length, 0); assert.equal(m.reapi.length, 1);
    assert.deepEqual(m.reapi[0].image_urls, ['https://uploads.test/a.png', 'https://uploads.test/b.png']);
    assert.equal(m.reapi[0].model, 'gpt-image-2.6-sunburst'); assert.equal(m.reapi[0].size, '2048x1152'); assert.equal(m.reapi[0].quality, 'high');
    assert.equal(m.credits, 8.5, 'the same 1.5 (15 shown) credits as before');
    const meta = m.rows[0].meta; assert.equal(meta.provider_api, 'reapi-image'); assert.equal(meta.task_id, 'reapi-task-1'); assert.equal(meta.model_id, 'gpt-image-2-6');
  } finally { global.fetch = original; }
});

test('Expand still runs on Nano Banana Pro at KIE', async () => {
  const m = mock(), original = global.fetch; global.fetch = m.fetch;
  try {
    const result = JSON.parse((await run(event('expand', ['https://uploads.test/a.png']))).body);
    assert.equal(result.submitted, true, JSON.stringify(result)); assert.equal(m.reapi.length, 0); assert.equal(m.kie[0].model, 'nano-banana-pro');
  } finally { global.fetch = original; }
});
