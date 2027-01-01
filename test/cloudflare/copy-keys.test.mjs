import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, copyKeys } from '../../scripts/copy-keys-to-cloudflare.mjs';

const env = { CONTEXT: 'production', CLOUDFLARE_COPY_TOKEN: 'copy-token', KIE_API_KEY: 'hidden-value', TELEGRAM_BOT_TOKEN: 'live-bot', PATH: '/bin' };

test('sends only the listed keys to Cloudflare and never prints a value', async () => {
  const lines = []; let sent;
  assert.equal(await copyKeys(env, async (url, options) => { sent = { url, ...options }; return new Response('{}'); }, (line) => lines.push(line)), true);
  assert.match(sent.url, /^https:\/\/api\.cloudflare\.com\/.*\/hansora-test\/secrets-bulk$/);
  assert.deepEqual(JSON.parse(sent.body), { secrets: { KIE_API_KEY: { name: 'KIE_API_KEY', text: 'hidden-value', type: 'secret_text' }, TELEGRAM_BOT_TOKEN: { name: 'TELEGRAM_BOT_TOKEN', text: 'live-bot', type: 'secret_text' } } });
  await copyKeys(env, async () => Response.json({ errors: [{ code: 10000, message: 'hidden-value' }] }, { status: 403 }), (line) => lines.push(line));
  await copyKeys(env, async () => { throw new Error('hidden-value'); }, (line) => lines.push(line));
  assert.match(lines.join('\n'), /2 copied[\s\S]*status 403, code 10000[\s\S]*not copied, Error/);
  assert.doesNotMatch(lines.join('\n'), /hidden-value|copy-token|live-bot/);
});

test('does nothing in previews or without the token', async () => {
  const never = async () => assert.fail('must not send');
  assert.equal(await copyKeys({ ...env, CONTEXT: 'deploy-preview' }, never), false);
  assert.equal(await copyKeys({ ...env, CLOUDFLARE_COPY_TOKEN: '' }, never), false);
  assert.ok(!KEYS.includes('PATH')); assert.equal(new Set(KEYS).size, KEYS.length);
});
