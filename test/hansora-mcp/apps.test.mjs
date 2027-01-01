import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS, APP_PATHS, appForUrl, refusedModel } from '../../lib/hansora-mcp/apps.mjs';
import oauthMetadata from '../../netlify/functions/hansora-mcp-oauth-metadata.mjs';
import hansoraMcp, { config } from '../../netlify/functions/hansora-mcp.mjs';
import { appSurface, openApp } from './app-surface.mjs';

const BEFORE = JSON.parse(readFileSync(new URL('./fixtures/main-app-surface.json', import.meta.url), 'utf8'));

test('Hansora AI (/mcp) shows ChatGPT exactly what it showed before the apps were split', async () => {
  // Names, titles, descriptions, schemas, annotations, the card URI and server info: all byte for byte, as the
  // JSON ChatGPT receives (the in-memory connection used here passes objects, so it is compared as JSON).
  assert.equal(JSON.stringify(await appSurface('https://hansora.co/mcp'), null, 2) + '\n', readFileSync(new URL('./fixtures/main-app-surface.json', import.meta.url), 'utf8'));
  assert.equal(BEFORE.serverInfo.name, 'Hansora AI');
  assert.equal(BEFORE.tools.length, 18);
});

test('an address that belongs to no app is served as Hansora AI', async () => {
  assert.equal(appForUrl('https://hansora.co/mcp/'), APPS.main);
  assert.equal(appForUrl('https://hansora.co/somewhere'), APPS.main);
  assert.equal(appForUrl('not a url'), APPS.main);
});

test('every app has its own address, and the function is served at all of them', () => {
  assert.equal(new Set(APP_PATHS).size, APP_PATHS.length);
  assert.deepEqual([].concat(config.path).sort(), [...APP_PATHS].sort());
  for (const app of Object.values(APPS)) assert.equal(appForUrl(`https://hansora.co${app.path}`), app);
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

// ---- Hansora Music & Sounds (/music/app/mcp, tested in developer mode at /music/mcp) ----

const MUSIC_URL = 'https://hansora.co/music/app/mcp';

test('Music & Sounds shows only its finished-piece, music and sound effect tools, with no buying', async () => {
  for (const url of [MUSIC_URL, 'https://hansora.co/music/mcp']) {
    const surface = await appSurface(url);
    assert.equal(surface.serverInfo.name, 'Hansora Music & Sounds');
    assert.deepEqual(surface.tools.map((tool) => tool.name).sort(), [...APPS.music.tools].sort());
    assert.equal(APPS.music.tools.length, 8);
    // Reviewers see Hansora's names only, never the provider behind a part.
    assert.doesNotMatch(JSON.stringify({ instructions: surface.instructions, tools: surface.tools }), /suno|elevenlabs/i);
    assert.match(surface.instructions, /cannot purchase credits or take payments/);
    assert.match(surface.instructions, /never link to a pricing, top-up or checkout page/);
    // The tools and the card never point to buying (the instructions above only forbid it).
    assert.doesNotMatch(JSON.stringify({ tools: surface.tools, resources: surface.resources }), /pricing|checkout|top.?up|buy|(?<!cannot )purchase|upgrade/i);
    const tool = (name) => surface.tools.find((item) => item.name === name);
    assert.deepEqual(tool('create_audio').inputSchema.properties.audio_tool_id.enum, ['music']);
    assert.deepEqual(Object.keys(tool('create_generation').inputSchema.properties).sort(), ['duration', 'model_id', 'prompt']);
    assert.deepEqual(tool('create_generation').inputSchema.properties.model_id.enum, ['sound-effects']);
    assert.equal(tool('create_generation')._meta['openai/fileParams'], undefined);
    assert.match(tool('get_account').description, /cannot purchase credits/);
    // OpenAI checks the hints: reading is read-only, creating reaches the outside world and is not destructive.
    for (const name of ['quote_production', 'quote_generation', 'get_account']) assert.equal(tool(name).annotations.readOnlyHint, true, name);
    // The price check draws no generation card (nothing has started yet).
    assert.equal(tool('quote_production')._meta?.['openai/outputTemplate'], undefined);
    for (const name of ['make_production', 'create_audio', 'create_generation']) {
      assert.deepEqual(tool(name).annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }, name);
    }
    // The card is the same as Hansora AI's.
    assert.deepEqual(surface.resources, BEFORE.resources);
    assert.deepEqual(tool('create_audio')._meta, BEFORE.tools.find((item) => item.name === 'create_audio')._meta);
  }
});

async function withSafeRun(reply, run) {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options = {}) => {
    sent.push({ url: String(url), body: options.body ? JSON.parse(options.body) : null });
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try { return await run(sent); } finally { globalThis.fetch = realFetch; }
}

test('Music & Sounds makes a song through the same checked runner as Hansora AI', async () => {
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp(MUSIC_URL);
    try {
      const result = await opened.call('create_audio', { audio_tool_id: 'music', prompt: 'A song about summer', style: 'upbeat pop' });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      const call = sent.find((item) => item.url.endsWith('/.netlify/functions/safe-run'));
      assert.equal(call.body.target_endpoint, '/.netlify/functions/run-audio');
      assert.equal(call.body.model_id, 'music');
      assert.equal(call.body.payload.style, 'upbeat pop');
      assert.equal(call.body.payload.instrumental, false);
    } finally { await opened.close(); }
  });
});

test('Music & Sounds makes a sound effect, and the picker charges nothing', async () => {
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp(MUSIC_URL);
    try {
      const made = await opened.call('create_generation', { model_id: 'sound-effects', prompt: 'a door creak', duration: 3 });
      assert.notEqual(made.isError, true, JSON.stringify(made));
      const call = sent.find((item) => item.url.endsWith('/.netlify/functions/safe-run'));
      assert.equal(call.body.model_id, 'sound-effects');
      assert.equal(call.body.payload.kind, 'sfx');
      assert.equal(call.body.payload.duration_seconds, 3);
      sent.length = 0;
      const picker = await opened.call('create_generation', { model_id: 'sound-effects', prompt: 'picker' });
      assert.equal(JSON.parse(picker.content[0].text).credits_used, 0);
      assert.equal(sent.length, 0);
    } finally { await opened.close(); }
  });
});

test('Music & Sounds refuses voices, images and videos before anything starts', async () => {
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp(MUSIC_URL);
    try {
      for (const [name, args] of [
        ['quote_generation', { model_id: 'nano-banana-3' }],
        ['quote_generation', { model_id: 'seedance25' }],
        ['create_generation', { model_id: 'seedance25', prompt: 'a cat' }],
        ['create_audio', { audio_tool_id: 'voice', prompt: 'x', style: 'y' }]
      ]) {
        const result = await opened.call(name, args);
        assert.equal(result.isError, true, name);
      }
      assert.equal(sent.length, 0);
      const quote = await opened.call('quote_generation', { model_id: 'music' });
      assert.notEqual(quote.isError, true, JSON.stringify(quote));
    } finally { await opened.close(); }
  });
});

test('the Music & Sounds login details name its own address; Hansora AI\'s stay as they were', async () => {
  const read = async (path) => (await oauthMetadata(new Request(`https://hansora.co${path}`))).json();
  const main = await read('/.well-known/oauth-protected-resource/mcp');
  assert.equal(main.resource, 'https://hansora.co/mcp');
  assert.equal(main.resource_name, 'Hansora AI MCP');
  assert.deepEqual(await read('/.well-known/oauth-protected-resource'), main);
  for (const path of ['/music/app/mcp', '/music/mcp']) {
    const music = await read(`/.well-known/oauth-protected-resource${path}`);
    assert.equal(music.resource, `https://hansora.co${path}`);
    assert.equal(music.resource_name, 'Hansora Music & Sounds MCP');
    assert.deepEqual(music.authorization_servers, main.authorization_servers);
  }
  const response = await hansoraMcp(new Request(MUSIC_URL, { method: 'POST', body: '{}' }), {});
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate'), /oauth-protected-resource\/music\/app\/mcp"/);
});

// ---- Hansora Audio (/audio/app/mcp, tested in developer mode at /audio/mcp) ----

const AUDIO_URL = 'https://hansora.co/audio/app/mcp';

test('Hansora Audio shows only its speech tools, takes attached files, with no buying', async () => {
  for (const url of [AUDIO_URL, 'https://hansora.co/audio/mcp']) {
    const surface = await appSurface(url);
    assert.equal(surface.serverInfo.name, 'Hansora Audio');
    assert.deepEqual(surface.tools.map((tool) => tool.name).sort(), [...APPS.audio.tools].sort());
    assert.equal(APPS.audio.tools.length, 8);
    assert.match(surface.instructions, /cannot purchase credits or take payments/);
    assert.doesNotMatch(JSON.stringify({ tools: surface.tools, resources: surface.resources }), /pricing|checkout|top.?up|buy|(?<!cannot )purchase|upgrade/i);
    const tool = (name) => surface.tools.find((item) => item.name === name);
    assert.deepEqual(tool('create_audio').inputSchema.properties.audio_tool_id.enum, ['voice', 'isolation', 'transcription']);
    assert.deepEqual(tool('create_audio')._meta['openai/fileParams'], ['audio_files']);
    assert.deepEqual(tool('create_audio').annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true });
    for (const name of ['list_models', 'get_model', 'quote_generation', 'get_account', 'list_audio_voices']) assert.equal(tool(name).annotations.readOnlyHint, true, name);
    assert.deepEqual(surface.resources, BEFORE.resources);
  }
});

test('Hansora Audio lists its three tools; Hansora AI does not list speech to text', async () => {
  const listed = async (url) => {
    const opened = await openApp(url);
    try { return JSON.parse((await opened.call('list_models', {})).content[0].text); } finally { await opened.close(); }
  };
  const ids = (value) => JSON.stringify(value);
  const audio = await listed(AUDIO_URL);
  for (const id of ['"voice"', '"isolation"', '"transcription"']) assert.match(ids(audio), new RegExp(id));
  assert.doesNotMatch(ids(audio), /"music"|"sound-effects"|"seedance/);
  assert.doesNotMatch(ids(await listed('https://hansora.co/mcp')), /"transcription"/);
});

test('Hansora Audio sends an attached file to speech to text through the checked runner', async () => {
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp(AUDIO_URL);
    try {
      const result = await opened.call('create_audio', {
        audio_tool_id: 'transcription',
        audio_files: [{ download_url: 'https://files.example.com/a/interview.mp3', file_id: 'file_1', mime_type: 'audio/mpeg', file_name: 'interview.mp3' }]
      });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      assert.equal(JSON.parse(result.content[0].text).media_type, 'text');
      const call = sent.find((item) => item.url.endsWith('/.netlify/functions/safe-run'));
      assert.equal(call.body.target_endpoint, '/.netlify/functions/run-audio');
      assert.equal(call.body.model_id, 'transcription');
      assert.equal(call.body.payload.kind, 'transcription');
      assert.equal(call.body.payload.audio_url, 'https://files.example.com/a/interview.mp3');
      assert.equal(call.body.payload.fileType, 'audio/mpeg');
      const quote = JSON.parse((await opened.call('quote_generation', { model_id: 'transcription', audio_duration_seconds: 125 })).content[0].text);
      assert.equal(quote.displayed_credits ?? quote.displayedCredits ?? quote.credits, 3.6);
    } finally { await opened.close(); }
  });
});

test('Hansora Audio refuses music, sound effects, images and videos before anything starts', async () => {
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp(AUDIO_URL);
    try {
      for (const [name, args] of [
        ['get_model', { model_id: 'music' }],
        ['quote_generation', { model_id: 'sound-effects' }],
        ['quote_generation', { model_id: 'nano-banana-3' }],
        ['create_audio', { audio_tool_id: 'music', prompt: 'x' }]
      ]) {
        const result = await opened.call(name, args);
        assert.equal(result.isError, true, name);
      }
      assert.equal(sent.length, 0);
    } finally { await opened.close(); }
  });
});

test('the Hansora Audio login details name its own address', async () => {
  for (const path of ['/audio/app/mcp', '/audio/mcp']) {
    const audio = await (await oauthMetadata(new Request(`https://hansora.co/.well-known/oauth-protected-resource${path}`))).json();
    assert.equal(audio.resource, `https://hansora.co${path}`);
    assert.equal(audio.resource_name, 'Hansora Audio MCP');
  }
  const response = await hansoraMcp(new Request(AUDIO_URL, { method: 'POST', body: '{}' }), {});
  assert.equal(response.status, 401);
  assert.match(response.headers.get('www-authenticate'), /oauth-protected-resource\/audio\/app\/mcp"/);
});

test('voice and music without enough credits answer like images and videos: insufficient_credits with the account line', async () => {
  for (const [url, args] of [
    [AUDIO_URL, { audio_tool_id: 'voice', text: 'Hello there' }],
    [MUSIC_URL, { audio_tool_id: 'music', prompt: 'A song about winter', style: 'calm piano' }]
  ]) {
    await withSafeRun({ submitted: false, error: 'not_enough_credits' }, async () => {
      const opened = await openApp(url);
      try {
        const result = await opened.call('create_audio', args);
        // A choice for the user, not a failure: not marked isError (OpenAI counts that as a tool error).
        assert.notEqual(result.isError, true);
        assert.equal(result.structuredContent.ok, false);
        const value = JSON.parse(result.content[0].text);
        assert.equal(value.error, 'insufficient_credits');
        assert.equal(value.credits_used, 0);
        assert.equal(value.model_id, args.audio_tool_id);
        assert.match(value.next_step, /hansora\.co\/\?from=chatgpt_credits/);
        assert.doesNotMatch(result.content[0].text, /^not_enough_credits$/);
      } finally { await opened.close(); }
    });
  }
});

test('a sound effect without enough credits also gives the account line', async () => {
  await withSafeRun({ submitted: false, error: 'not_enough_credits' }, async () => {
    const opened = await openApp(MUSIC_URL);
    try {
      const result = await opened.call('create_generation', { model_id: 'sound-effects', prompt: 'a door creak', duration: 3 });
      // A choice for the user, not a failure: not marked isError (OpenAI counts that as a tool error).
      assert.notEqual(result.isError, true);
      assert.equal(result.structuredContent.ok, false);
      const value = JSON.parse(result.content[0].text);
      assert.equal(value.error, 'insufficient_credits');
      assert.match(value.next_step, /hansora\.co\/\?from=chatgpt_credits/);
    } finally { await opened.close(); }
  });
});

test('Photo Animator requires one photo and submits the selected image to the video runner', async () => {
  const app = APPS.photoAnimator;
  for (const path of [app.path, app.testPath]) {
    const url = 'https://hansora.co' + path;
    const metadata = await (await oauthMetadata(new Request('https://hansora.co/.well-known/oauth-protected-resource' + path))).json();
    assert.equal(metadata.resource, url);
    const surface = await appSurface(url);
    assert.equal(surface.serverInfo.name, app.name);
    assert.deepEqual(surface.tools.map(tool => tool.name).sort(), [...app.tools].sort());
    assert.deepEqual(surface.resources, BEFORE.resources);
  }
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp('https://hansora.co' + app.path);
    try {
      const request = { model_id: 'grok-video', prompt: 'Slow push in', duration: 6, resolution: '720p' };
      const card = await opened.call('open_image_to_video_upload_card', request);
      assert.equal(JSON.parse(card.content[0].text).mode, 'image_upload');
      assert.equal((await opened.call('create_generation', request)).isError, true);
      assert.equal((await opened.call('get_model', { model_id: 'music' })).isError, true);
      assert.equal(sent.filter(call => call.url.endsWith('/safe-run')).length, 0);
      const url = 'https://example.com/test-photo.jpg';
      const made = await opened.call('create_generation', { ...request, image_urls: [url] });
      assert.notEqual(made.isError, true, JSON.stringify(made));
      const run = sent.find(call => call.url.endsWith('/safe-run'));
      assert.equal(run.body.model_id, 'grok-video');
      assert.equal(run.body.payload.image_url, url);
    } finally { await opened.close(); }
  });
});

test('Photo Animator offers HappyWan, Magi 2.5, Kling 4 and Grok and starts each from the photo', async () => {
  const app = APPS.photoAnimator;
  assert.deepEqual(app.models, ['happywan', 'magi-2-5', 'kling40', 'grok-video', 'video-upscale']);
  for (const name of ['HappyWan', 'Magi 2.5', 'Kling 4', 'Grok']) assert.match(app.instructions, new RegExp(name));
  const photo = 'https://example.com/beach.jpg';
  for (const [model, check] of [
    ['happywan', (body) => { assert.equal(body.payload.first_frame_url, photo); assert.deepEqual(body.payload.reference_image_urls, []); }],
    ['magi-2', (body) => { assert.equal(body.target_endpoint, '/.netlify/functions/run-magi-2-5'); assert.equal(body.model_id, 'magi-2-5'); assert.equal(body.payload.first_frame_url, photo); assert.deepEqual(body.payload.reference_image_urls, []); }],
    ['kling40', (body) => { assert.deepEqual(body.payload.image_urls, [photo]); assert.match(body.payload.prompt, /@image_1/); }]
  ]) {
    await withSafeRun({ submitted: true }, async (sent) => {
      const opened = await openApp('https://hansora.co' + app.path);
      try {
        const made = await opened.call('create_generation', { model_id: model, prompt: 'Gentle waves roll in', duration: 6, image_urls: [photo] });
        assert.notEqual(made.isError, true, JSON.stringify(made));
        check(sent.find(call => call.url.endsWith('/safe-run')).body);
      } finally { await opened.close(); }
    });
  }
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp('https://hansora.co' + app.path);
    try {
      const other = await opened.call('create_generation', { model_id: 'seedance25', prompt: 'Waves', image_urls: [photo] });
      assert.equal(other.isError, true);
      const none = await opened.call('create_generation', { model_id: 'grok-video', prompt: 'Waves', duration: 6 });
      assert.equal(none.isError, true);
      assert.match(none.content[0].text, /open_image_to_video_upload_card/);
      assert.equal(sent.filter(call => call.url.endsWith('/safe-run')).length, 0);
    } finally { await opened.close(); }
  });
});

test('Photo Animator gives ChatGPT the four models in the owner\'s order, HappyWan recommended, at one length', async () => {
  const { photoAnimatorChoice } = await import('../../netlify/functions/hansora-mcp.mjs');
  const choice = photoAnimatorChoice();
  assert.deepEqual(choice.options.map(option => option.name), ['HappyWan', 'Magi 2.5', 'Kling 4', 'Grok']);
  assert.deepEqual(choice.options.map(option => option.duration), [6, 6, 6, 6]);
  assert.deepEqual(choice.options.map(option => option.resolution), ['720p', '1080p', '720p', '720p']);
  assert.match(choice.options[0].description, /strongest.*45 seconds.*Recommended/i);
  assert.match(choice.options[1].description, /affordable.*30 seconds/i);
  assert.match(choice.options[3].description, /most affordable and reliable/i);
  for (const option of choice.options) assert.ok(option.credits > 0);
  assert.deepEqual(photoAnimatorChoice(40).options.map(option => option.name), ['HappyWan']);
  assert.deepEqual(photoAnimatorChoice(7).options.map(option => option.duration), [7, 7, 7, 8]);
  const opened = await openApp('https://hansora.co' + APPS.photoAnimator.path);
  try {
    const quoted = JSON.parse((await opened.call('quote_generation', { model_id: 'happywan' })).content[0].text);
    assert.deepEqual(quoted.model_choice.options.map(option => option.model_id), ['happywan', 'magi-2', 'kling40', 'grok-video']);
    assert.equal(quoted.model_choice.options[1].name, 'Magi 2.5');
    assert.equal(quoted.simple_video_option, undefined);
    const listed = JSON.parse((await opened.call('list_models', {})).content[0].text);
    assert.equal(listed.video_selection_guide, undefined);
    assert.equal(listed.model_choice.options.length, 4);
    const model = JSON.parse((await opened.call('get_model', { model_id: 'grok-video' })).content[0].text);
    assert.equal(model.video_selection_guide, undefined);
  } finally { await opened.close(); }
});

test('Hansora Ads has its own address and tools, offers its five models first, and takes any other video model by name', async () => {
  const app = APPS.ads;
  for (const path of [app.path, app.testPath]) {
    const url = 'https://hansora.co' + path;
    const metadata = await (await oauthMetadata(new Request('https://hansora.co/.well-known/oauth-protected-resource' + path))).json();
    assert.equal(metadata.resource, url);
    const surface = await appSurface(url);
    assert.equal(surface.serverInfo.name, 'Hansora Ads');
    assert.deepEqual(surface.tools.map(tool => tool.name).sort(), [...app.tools].sort());
  }
  // The website reader is only in Hansora Ads.
  assert.ok(!(await appSurface('https://hansora.co/mcp')).tools.some(tool => tool.name === 'read_product_page'));
  assert.equal(refusedModel(app, { model_id: 'kling45' }), '');
  assert.equal(refusedModel(app, { model_id: 'seedance25-flash' }), '');
  for (const outside of ['music', 'motion-studio', 'henshin', 'nano-banana-pro', 'voice']) assert.equal(refusedModel(app, { model_id: outside }), outside);

  const { adsChoice } = await import('../../netlify/functions/hansora-mcp.mjs');
  // ChatGPT may answer without calling a tool, so the tool descriptions carry the real-people rule too.
  const adsSurface = await appSurface('https://hansora.co' + app.path);
  for (const name of ['list_models', 'create_generation']) assert.match(adsSurface.tools.find(tool => tool.name === name).description, /never shows real people.*even if the user insists.*invented character/);
  const one = adsChoice();
  assert.deepEqual(one.options.map(option => option.name), ['HappyWan', 'Seedance 2.5', 'Kling 4', 'Magi 2.5']);
  assert.deepEqual(one.options.map(option => option.duration), [10, 10, 10, 10]);
  assert.match(one.options[0].description, /highest quality.*good price.*Recommended/i);
  assert.match(one.options[1].description, /highest quality.*higher price/i);
  assert.match(one.options[3].description, /affordable/i);
  // Grok is not offered in the list but still works when the user names it.
  assert.equal(refusedModel(app, { model_id: 'grok-video' }), '');
  assert.match(one.other_models, /Grok/);
  const three = adsChoice(10, 3);
  for (const [i, option] of three.options.entries()) {
    assert.equal(option.ads, 3);
    assert.equal(option.total_credits, Number((one.options[i].credits * 3).toFixed(2)));
  }
  assert.deepEqual(adsChoice(40).options.map(option => option.name), ['HappyWan']);
  assert.equal(adsChoice(10, 9).options[0].ads, 5);
  for (const word of ['viral', 'hook', 'funny', 'professional', 'read_product_page', 'real person', 'one by one', 'its own card', 'even if the user insists', 'Do not offer to do the other task']) assert.match(app.instructions, new RegExp(word, 'i'));

  const opened = await openApp('https://hansora.co' + app.path);
  try {
    const quoted = JSON.parse((await opened.call('quote_generation', { model_id: 'happywan', duration: 10, quantity: 2 })).content[0].text);
    assert.deepEqual(quoted.model_choice.options.map(option => option.model_id), ['happywan', 'seedance25', 'kling40', 'magi-2-5']);
    assert.equal(quoted.model_choice.options[0].ads, 2);
    assert.equal(quoted.simple_video_option, undefined);
    const listed = JSON.parse((await opened.call('list_models', {})).content[0].text);
    assert.equal(listed.video_selection_guide, undefined);
    assert.ok(listed.models.every(model => model.category === 'video'));
    assert.ok(listed.models.some(model => model.id === 'kling45'));
  } finally { await opened.close(); }
});

test('Hansora Ads makes several ads in a row with the product photo as a reference, not as the first frame', async () => {
  const photo = 'https://example.com/can.jpg';
  await withSafeRun({ submitted: true }, async (sent) => {
    const opened = await openApp('https://hansora.co' + APPS.ads.path);
    try {
      for (const prompt of ['A girl drinks the soda from Image 1 while a toy dragon fights a toy robot behind her.', 'Hook: the can from Image 1 lands on a skateboard.']) {
        const made = await opened.call('create_generation', { model_id: 'happywan', prompt, duration: 10, resolution: '720p', aspect_ratio: '9:16', image_urls: [photo] });
        assert.notEqual(made.isError, true, JSON.stringify(made));
      }
      const runs = sent.filter(call => call.url.endsWith('/safe-run'));
      assert.equal(runs.length, 2);
      for (const run of runs) {
        assert.equal(run.body.model_id, 'happywan');
        assert.deepEqual(run.body.payload.reference_image_urls, [photo]);
        assert.equal(run.body.payload.first_frame_url, undefined);
        assert.equal(run.body.payload.aspect_ratio, '9:16');
      }
      // A text-only ad for a business with no photo is allowed.
      const text = await opened.call('create_generation', { model_id: 'seedance25', prompt: 'A bakery morning ad with fresh bread.', duration: 10, resolution: '720p' });
      assert.notEqual(text.isError, true, JSON.stringify(text));
    } finally { await opened.close(); }
  });
});

test('MAGI-2.5 replaces MAGI-2 in Ads and Photo Animator only; Hansora AI, UGC Avatar, Background Changer and the website keep MAGI-2', async () => {
  const { ugcChoice } = await import('../../netlify/functions/hansora-mcp.mjs');
  const { TIERS: BG_TIERS } = await import('../../lib/background-changer/engine.mjs');
  // UGC Avatar (its review recording uses Magi 2) and Background Changer Lite stay on MAGI-2.
  assert.ok(JSON.stringify(ugcChoice()).includes('"magi-2"'));
  assert.ok(!JSON.stringify(ugcChoice()).includes('magi-2-5'));
  assert.equal(BG_TIERS.lite.modelId, 'magi-2');
  assert.match(APPS.ugc.instructions, /Magi 2[^.]/);
  for (const key of ['main', 'ugc', 'backgroundChanger']) assert.equal(APPS[key].modelAliases, undefined);
  for (const [key, url] of [['main', 'https://hansora.co/mcp'], ['ads', 'https://hansora.co' + APPS.ads.path], ['ugc', 'https://hansora.co' + APPS.ugc.path]]) {
    const keeps = key !== 'ads';
    const runs = keeps ? 'run-magi-2' : 'run-magi-2-5';
    await withSafeRun({ submitted: true }, async (sent) => {
      const opened = await openApp(url);
      try {
        const made = await opened.call('create_generation', { model_id: 'magi-2', prompt: 'A product on a table, slow push in', duration: 5 });
        assert.notEqual(made.isError, true, JSON.stringify(made));
        assert.equal(sent.find(call => call.url.endsWith('/safe-run')).body.target_endpoint, `/.netlify/functions/${runs}`, key);
      } finally { await opened.close(); }
    });
    const opened = await openApp(url);
    try {
      const listed = JSON.parse((await opened.call('list_models', { category: 'video' })).content[0].text);
      const ids = (listed.models || []).map(model => model.id);
      if (keeps) { assert.ok(ids.includes('magi-2'), key); assert.ok(!ids.includes('magi-2-5'), key); }
      else { assert.ok(ids.includes('magi-2-5'), key); assert.ok(!ids.includes('magi-2'), key); }
    } finally { await opened.close(); }
  }
});
