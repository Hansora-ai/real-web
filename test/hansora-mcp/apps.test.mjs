import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS, appForUrl, refusedModel } from '../../lib/hansora-mcp/apps.mjs';
import hansoraMcp, { config } from '../../netlify/functions/hansora-mcp.mjs';
import { appSurface, openApp } from './app-surface.mjs';

const BEFORE = JSON.parse(readFileSync(new URL('./fixtures/main-app-surface.json', import.meta.url), 'utf8'));

test('Hansora AI (/mcp) shows ChatGPT exactly what it showed before the apps were split', async () => {
  // Names, titles, descriptions, schemas, annotations, the card URI and server info: all byte for byte, as the
  // JSON ChatGPT receives (the in-memory connection used here passes objects, so it is compared as JSON).
  assert.equal(JSON.stringify(await appSurface('https://hansora.co/mcp'), null, 2) + '\n', readFileSync(new URL('./fixtures/main-app-surface.json', import.meta.url), 'utf8'));
  assert.equal(BEFORE.serverInfo.name, 'Hansora AI');
  assert.equal(BEFORE.tools.length, 16);
});

test('an address that belongs to no app is served as Hansora AI', async () => {
  assert.equal(appForUrl('https://hansora.co/mcp/'), APPS.main);
  assert.equal(appForUrl('https://hansora.co/somewhere'), APPS.main);
  assert.equal(appForUrl('not a url'), APPS.main);
});

test('every app has its own address, and the function is served at all of them', () => {
  const paths = Object.values(APPS).map((app) => app.path);
  assert.equal(new Set(paths).size, paths.length);
  const served = [].concat(config.path);
  for (const path of paths) assert.ok(served.includes(path), `${path} is not in config.path`);
});

test('a login request is sent to the login details of the address it came to', async () => {
  const response = await hansoraMcp(new Request('https://hansora.co/mcp', { method: 'POST', body: '{}' }), {});
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate'), /resource_metadata="https:\/\/hansora\.co\/\.well-known\/oauth-protected-resource\/mcp"/);
});

// An app made only for this test: two tools, one model, its own wording for one tool.
const SONGS = Object.freeze({
  id: 'songs-test', path: '/songs-test/mcp', name: 'Hansora Songs Test',
  tools: ['list_models', 'create_audio'], models: ['music'],
  text: { create_audio: { description: 'Creates a song with Hansora.' } }
});

test('a focused app shows only its own tools, under its own name and wording', async () => {
  const surface = await appSurface('https://hansora.co/songs-test/mcp', SONGS);
  assert.equal(surface.serverInfo.name, 'Hansora Songs Test');
  assert.deepEqual(surface.tools.map((tool) => tool.name), ['list_models', 'create_audio']);
  const create = surface.tools.find((tool) => tool.name === 'create_audio');
  const main = BEFORE.tools.find((tool) => tool.name === 'create_audio');
  assert.equal(create.description, 'Creates a song with Hansora.');
  assert.deepEqual(create.inputSchema, main.inputSchema);
  assert.equal(create.title, main.title);
});

test('a focused app refuses another app\'s model before anything is started or charged', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('no network in this test'); };
  const opened = await openApp('https://hansora.co/songs-test/mcp', SONGS);
  try {
    const result = await opened.call('create_audio', { audio_tool_id: 'voice', text: 'Hello' });
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.error, 'model_not_in_this_app');
    assert.equal(result.structuredContent.credits_used, 0);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = realFetch;
    await opened.close();
  }
  assert.equal(refusedModel(SONGS, { audio_tool_id: 'music' }), '');
  assert.equal(refusedModel(SONGS, { model_id: 'seedance25' }), 'seedance25');
  assert.equal(refusedModel(APPS.main, { model_id: 'anything' }), '');
});
