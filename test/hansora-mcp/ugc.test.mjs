import assert from 'node:assert/strict';
import test from 'node:test';

// The database is reached through fetch in this test (set before the server modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { APPS, refusedModel } = await import('../../lib/hansora-mcp/apps.mjs');
const { default: oauthMetadata } = await import('../../netlify/functions/hansora-mcp-oauth-metadata.mjs');
const { ugcChoice } = await import('../../netlify/functions/hansora-mcp.mjs');
const { quote } = await import('../../lib/hansora-mcp/registry.mjs');
const { appSurface, openApp } = await import('./app-surface.mjs');

const app = APPS.ugc;
const RULE = /invented people.*even if the user insists.*any other language only with Gemini Omni 1\.2/;

test('Hansora UGC Avatar has its own address and tools; the rules are in the tool descriptions too', async () => {
  for (const path of [app.path, app.testPath]) {
    const url = 'https://hansora.co' + path;
    const metadata = await (await oauthMetadata(new Request('https://hansora.co/.well-known/oauth-protected-resource' + path))).json();
    assert.equal(metadata.resource, url);
    const surface = await appSurface(url);
    assert.equal(surface.serverInfo.name, 'Hansora UGC Avatar');
    assert.deepEqual(surface.tools.map((tool) => tool.name).sort(), [...app.tools].sort());
    // ChatGPT may answer without calling a tool, so the descriptions carry the presenter and language rules.
    for (const name of ['list_models', 'create_generation']) assert.match(surface.tools.find((tool) => tool.name === name).description, RULE);
  }
  for (const word of ['casual', 'funny', 'interrupted', 'professional', 'excited', 'story', 'unboxing', 'their own style', 'invented', 'real person', 'photo of a real person', 'English or Chinese', 'Gemini Omni 1.2', '15 seconds', 'split', 'Never drop or shorten the speech', 'one by one', 'its own card', 'read_product_page', 'Do not offer to do the other task']) {
    assert.match(app.instructions, new RegExp(word, 'i'), word);
  }
  assert.equal(refusedModel(app, { model_id: 'gemini-omni-flash-1-2' }), '');
  for (const outside of ['music', 'motion-studio', 'henshin', 'nano-banana-pro', 'voice']) assert.equal(refusedModel(app, { model_id: outside }), outside);
});

test('the model list: the four models for English or Chinese, Gemini Omni 1.2 for any other language', () => {
  const one = ugcChoice(10, 1);
  assert.deepEqual(one.english_or_chinese.map((option) => option.model_id), ['happywan', 'seedance25', 'kling40', 'magi-2-5']);
  assert.deepEqual(one.other_languages.map((option) => option.model_id), ['gemini-omni-flash-1-2']);
  assert.equal(one.other_languages[0].credits, quote('gemini-omni-flash-1-2', { duration: 10, resolution: '720p' }).displayedCredits);
  assert.equal(one.other_languages[0].product_photo_in_prompt, 'the reference image');
  assert.match(one.next_step, /HappyWan is the recommended/);
  assert.match(one.next_step, /only Gemini Omni 1\.2 speaks it/);
  // Several videos: totals for each model.
  const three = ugcChoice(10, 3);
  assert.equal(three.english_or_chinese[0].videos, 3);
  assert.equal(three.english_or_chinese[0].total_credits, Number((one.english_or_chinese[0].credits * 3).toFixed(2)));
  assert.equal(three.other_languages[0].videos, 3);
  // 15 seconds still fits one Gemini video; 20 seconds needs two parts of 10 seconds.
  assert.equal(ugcChoice(15).other_languages[0].duration, 15);
  assert.equal(ugcChoice(15).other_languages[0].parts_per_video, undefined);
  const long = ugcChoice(20);
  assert.equal(long.other_languages[0].parts_per_video, 2);
  assert.equal(long.other_languages[0].seconds_per_part, 10);
  assert.equal(long.other_languages[0].credits_per_video, long.other_languages[0].credits * 2);
  assert.match(long.next_step, /2 parts of 10 seconds/);
});

test('quote_generation in Hansora UGC Avatar returns both groups, and videos start one per step', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  let latest = null;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    sent.push({ url: href, body: options.body ? JSON.parse(options.body) : null });
    if (href.startsWith('https://supabase.test/') && href.includes('/rest/v1/user_generations') && href.includes('like.*-mcp-*')) {
      return new Response(JSON.stringify(latest ? [latest] : []), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (href.startsWith('https://supabase.test/rest/v1/profiles')) return new Response(JSON.stringify([{ credits: 1000 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (href.startsWith('https://supabase.test/')) return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ submitted: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const opened = await openApp('https://hansora.co' + app.path);
  try {
    const quoted = JSON.parse((await opened.call('quote_generation', { model_id: 'happywan', duration: 10, quantity: 2 })).content[0].text);
    assert.deepEqual(quoted.model_choice.english_or_chinese.map((option) => option.model_id), ['happywan', 'seedance25', 'kling40', 'magi-2-5']);
    assert.equal(quoted.model_choice.other_languages[0].model_id, 'gemini-omni-flash-1-2');
    assert.equal(quoted.model_choice.other_languages[0].videos, 2);
    assert.equal(quoted.simple_video_option, undefined);
    const listed = JSON.parse((await opened.call('list_models', {})).content[0].text);
    assert.equal(listed.video_selection_guide, undefined);
    assert.ok(listed.model_choice.other_languages.length === 1);

    const video = { model_id: 'gemini-omni-flash-1-2', prompt: 'A presenter says in Spanish: "Este café me cambió la mañana."', duration: 10, resolution: '720p', aspect_ratio: '9:16' };
    const starts = () => sent.filter((call) => call.url.endsWith('/safe-run')).length;
    const first = await opened.call('create_generation', video);
    assert.notEqual(first.isError, true, JSON.stringify(first));
    assert.equal(starts(), 1);
    // A second video in the same step waits for its own step, so it gets its own card.
    latest = { id: 1, kind: 'video', prompt: video.prompt, result_url: null, created_at: new Date(Date.now() - 5000).toISOString(), meta: { run_id: 'u-mcp-1-a', status: 'processing', model_id: 'gemini-omni-flash-1-2' } };
    const held = JSON.parse((await opened.call('create_generation', { ...video, prompt: 'Second video' })).content[0].text);
    assert.equal(starts(), 1);
    assert.equal(held.credits_used, 0);
    assert.match(held.next_step, /separate_ticket/);
  } finally { await opened.close(); globalThis.fetch = realFetch; }
  // Hansora AI is unchanged.
  const main = await appSurface('https://hansora.co/mcp');
  assert.ok(!main.tools.some((tool) => tool.name === 'read_product_page'));
});
