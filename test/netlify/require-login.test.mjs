import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { LOGIN_REQUIRED, withRequiredLogin } from '../../lib/netlify/require-login.mjs';

const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', HANSORA_QUEUE_SECRET: 'queue-secret' });
const login = async (url, { headers }) => headers.Authorization === 'Bearer good' ? Response.json({ id: ME }) : new Response('{}', { status: 401 });
function setup(fetchImpl = login) {
  const ran = [];
  const handler = withRequiredLogin(async event => { ran.push(event); return { statusCode: 201, body: '{}' }; }, 'run-veo31', { fetchImpl });
  const post = (headers, body, extra = {}) => handler({ httpMethod: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body), ...extra });
  return { ran, handler, post };
}

test('no login, a bad login or another user\'s ID never reaches the generator', async () => {
  const { ran, post } = setup();
  for (const [headers, body, status] of [
    [{ 'x-user-id': OTHER }, { prompt: 'x' }, 401],
    [{}, { uid: OTHER, prompt: 'x' }, 401],
    [{}, { prompt: 'x' }, 401],
    [{ authorization: 'Bearer expired', 'x-user-id': ME }, { uid: ME }, 401],
    [{ authorization: 'Bearer good', 'x-user-id': OTHER }, {}, 403],
    [{ authorization: 'Bearer good', 'X-USER-ID': ME }, { uid: OTHER }, 403],
    [{ authorization: 'Bearer good' }, { user_id: OTHER }, 403],
    [{ 'x-hansora-queue-secret': 'queue-secreT', 'x-user-id': OTHER }, {}, 401],
    [{ authorization: 'Bearer good' }, 'not json', 400]
  ]) assert.equal((await post(headers, body)).statusCode, status, JSON.stringify([headers, body]));
  assert.equal((await post({ authorization: 'Bearer good' }, {}, { queryStringParameters: { uid: OTHER } })).statusCode, 403);
  assert.equal(ran.length, 0);
});

test('a signed-in user runs as themselves, the request otherwise unchanged', async () => {
  const { ran, post } = setup();
  const request = { prompt: 'A cat', run_id: 'r1', urls: ['https://a/1.png'] };
  for (const [headers, body] of [[{ Authorization: 'Bearer good', 'X-USER-ID': ME }, { ...request, uid: ME }], [{ authorization: 'Bearer good' }, request], [{ authorization: 'Bearer good', 'x-user-id': 'anon' }, { ...request, user_id: ME }]]) {
    assert.equal((await post(headers, body)).statusCode, 201);
    const event = ran.pop();
    assert.equal(event.headers['x-user-id'], ME);
    assert.equal(event.headers['X-USER-ID'], undefined);
    assert.deepEqual(JSON.parse(event.body), { ...body, uid: ME });
  }
});

test('the Unlimited queue and preflight requests pass; a silent login service charges nothing', async () => {
  const ok = setup(() => { throw new Error('must not be called'); });
  assert.equal((await ok.post({ 'X-Hansora-Queue-Secret': 'queue-secret', 'X-USER-ID': OTHER }, { uid: OTHER })).statusCode, 201);
  assert.equal(ok.ran[0].headers['X-USER-ID'], OTHER);
  await ok.handler({ httpMethod: 'OPTIONS', headers: {} });
  assert.equal(ok.ran.length, 2);
  let calls = 0;
  const down = setup(async () => { calls += 1; return new Response('', { status: 502 }); });
  assert.equal((await down.post({ authorization: 'Bearer good' }, {})).statusCode, 503);
  assert.equal(calls, 2); assert.equal(down.ran.length, 0);
  let tries = 0;
  const blip = setup(async (...args) => { tries += 1; if (tries === 1) throw new Error('network'); return login(...args); });
  assert.equal((await blip.post({ authorization: 'Bearer good' }, {})).statusCode, 201);
});

// A new run-* generator must check the login: in its own code, in a shared launcher, or through LOGIN_REQUIRED.
test('every run-* function checks the login, and the built entry points do it before everything else', async () => {
  const functions = fileURLToPath(new URL('../../netlify/functions/', import.meta.url));
  const OWN = /\/auth\/v1\/user|lib\/reapi\/|lib\/images\/kie-launcher|lib\/kie\/upscale|lib\/kling4\/|lib\/kie\/kid-cartoon|lib\/app-credits/;
  const REFUSES = /uid_mismatch|auth_mismatch|unauthorized|lib\//;
  const open = [];
  for (const file of await readdir(functions)) {
    const name = file.replace(/\.(?:mjs|cjs|js)$/, '');
    if (!/^run-.*\.(?:mjs|cjs|js)$/.test(file) || LOGIN_REQUIRED.has(name)) continue;
    const source = await readFile(functions + file, 'utf8');
    if (!OWN.test(source) || !REFUSES.test(source)) open.push(name);
  }
  assert.deepEqual(open, [], `These take the user from the request. Add them to LOGIN_REQUIRED: ${open.join(', ')}`);
  const { buildFunctions } = await import('../../scripts/build-netlify-functions.mjs');
  const built = new Map((await buildFunctions()).map(entry => [entry.name, entry.content]));
  for (const name of LOGIN_REQUIRED) {
    const inner = name === 'run-video-prompt-builder' ? 'original\\.handler' : 'withCreemModeration\\(';
    assert.match(built.get(name) || '', new RegExp(`export default withLegacyHandler\\(withRequiredLogin\\(${inner}`), name);
  }
});
