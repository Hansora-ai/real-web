import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorker, toNetlifyRequest } from '../../lib/cloudflare/worker.mjs';

const seen = [];
const worker = createWorker({
  hello: { load: async () => ({ default: async (request, context) => { seen.push([request, context]); return new Response('hi'); } }) },
  plugin: { paths: ['/mcp'], load: async () => ({ default: async () => new Response('plugin') }) },
  'work-background': { background: true, load: async () => assert.fail('must not run') },
  sweep: { scheduled: true, load: async () => assert.fail('must not run') },
});
const waited = [];
const get = (path, headers) => worker.fetch(new Request(`https://test.dev${path}`, { headers }), {}, { waitUntil: (p) => waited.push(p) });

test('functions answer at their Netlify address and at their own address', async () => {
  assert.equal(await (await get('/.netlify/functions/hello')).text(), 'hi');
  assert.equal(await (await get('/mcp')).text(), 'plugin');
  seen[0][1].waitUntil(Promise.resolve());
  assert.equal(waited.length, 1);
});

test('background and scheduled functions never run by accident; unknown names are not found', async () => {
  assert.equal((await get('/.netlify/functions/work-background')).status, 501);
  for (const name of ['sweep', 'nothing', 'constructor', '__proto__']) assert.equal((await get(`/.netlify/functions/${name}`)).status, 404, name);
});

test('the visitor\'s address comes from Cloudflare; a faked Netlify header is dropped', () => {
  const headers = toNetlifyRequest(new Request('https://test.dev/', { headers: { 'cf-connecting-ip': '1.2.3.4', 'x-nf-client-connection-ip': '9.9.9.9', 'x-nf-event': 'schedule', 'x-forwarded-for': '9.9.9.9' } })).headers;
  assert.equal(headers.get('x-nf-client-connection-ip'), '1.2.3.4');
  assert.equal(headers.get('x-forwarded-for'), '1.2.3.4');
  assert.equal(headers.get('x-nf-event'), null);
});
