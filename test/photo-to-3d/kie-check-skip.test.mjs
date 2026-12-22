// The shared KIE checker (website polling and ChatGPT cards) must leave Photo to 3D runs alone:
// it would save the model ZIP as a video and mark the run done before the 3D saver stores the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

test('kie-check ignores a processing Photo to 3D run (GET and POST callback) and never asks KIE', async () => {
  process.env.SUPABASE_URL = 'https://db.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  process.env.KIE_API_KEY = 'kie';
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method || 'GET'} ${url}`);
    if (String(url).startsWith('https://db.example/rest/v1/user_generations')) {
      return new Response(JSON.stringify([{ id: 'g1', user_id: 'u1', kind: '3d', result_url: null, created_at: new Date(0).toISOString(),
        meta: { source: 'photo-to-3d', status: 'processing', run_id: 'r1', task_id: 't1', checker: 'photo-to-3d' } }]), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };
  try {
    const { handler } = createRequire(import.meta.url)('../../netlify/functions/kie-check.js');
    const get = await handler({ httpMethod: 'GET', queryStringParameters: { uid: 'u1', run_id: 'r1' } });
    assert.equal(JSON.parse(get.body).reason, 'own_checker');
    const post = await handler({ httpMethod: 'POST', queryStringParameters: {}, headers: {},
      body: JSON.stringify({ code: 200, data: { taskId: 't1', state: 'success', resultJson: '{"resultUrls":["https://x/model.zip"]}' } }) });
    assert.equal(JSON.parse(post.body).reason, 'own_checker');
    assert.ok(calls.every((c) => c.startsWith('GET https://db.example/')), calls.join('\n'));
  } finally {
    globalThis.fetch = realFetch;
  }
});
