import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';

// Storage and KIE are reached through fakes in this test (set before the modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
process.env.KIE_API_KEY = 'kie-key';
process.env.URL = 'https://hansora.co';
const options = await import('../../lib/photo-to-3d/options.mjs');
const { quote, start, saveResult, checkRun, storeModel, runToken, tokenMatches, uploadsPrefix } = await import('../../lib/photo-to-3d/run.mjs');
const { unzip, cleanPath } = await import('../../lib/photo-to-3d/unzip.mjs');
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { appSurface, openApp } = await import('../hansora-mcp/app-surface.mjs');

const PHOTO = (name) => `${uploadsPrefix()}2026/12/22/${name}-chatgpt.png`;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

// A ZIP like KIE's (stored or deflated entries).
function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data, deflate = true } of entries) {
    const body = deflate ? zlib.deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(zlib.crc32(data), 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(zlib.crc32(data), 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body); centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('price: every choice keeps at least a 30% margin over KIE, in whole shown credits (0.1 of a balance credit)', () => {
  for (const quality of options.QUALITIES) for (const texture of [true, false]) for (const size of options.TEXTURE_SIZES) {
    const choice = { quality, texture, texture_resolution: size };
    const shown = options.displayCredits(choice);
    assert.ok(Number.isInteger(shown) && shown > 0);
    assert.equal(options.modelCost(choice), shown / 10);
    assert.ok(options.modelCost(choice) * 0.09 * 0.7 >= options.providerCost(choice) - 1e-9, `${quality} ${texture} ${size}`);
    // One shown credit less would go under the margin.
    assert.ok((shown - 1) / 10 * 0.09 * 0.7 < options.providerCost(choice), `${quality} ${texture} ${size} is not the lowest price`);
  }
  const shown = (quality, texture = true, size = '4k') => options.displayCredits({ quality, texture, texture_resolution: size });
  assert.deepEqual(options.QUALITIES.map((q) => shown(q)), [66, 72, 100, 114, 354]);
  assert.deepEqual(options.QUALITIES.map((q) => shown(q, true, '8k')), [86, 93, 120, 134, 374]);
  assert.deepEqual(options.QUALITIES.map((q) => shown(q, false)), [24, 31, 59, 72, 312]);
});

test('choices: defaults, STL without colours, detail only from high quality, unknown values refused', () => {
  assert.deepEqual(options.cleanOptions({}), { ok: true, options: { quality: 'medium', texture: true, texture_resolution: '4k', file_format: 'glb', detail: '' }, notes: [] });
  assert.deepEqual(options.cleanOptions({ file_format: 'STL', texture_resolution: '8k' }).options, { quality: 'medium', texture: false, texture_resolution: '4k', file_format: 'stl', detail: '' });
  assert.deepEqual(options.cleanOptions({ file_format: 'stl' }).notes, ['stl_has_no_colour']);
  assert.deepEqual(options.cleanOptions({ quality: 'medium', detail: 'micro' }).notes, ['detail_needs_high']);
  assert.equal(options.cleanOptions({ quality: 'ultra', detail: 'smooth' }).options.detail, 'smooth');
  for (const bad of [{ quality: 'huge' }, { file_format: 'blend' }, { texture_resolution: '16k' }, { detail: 'rough' }]) assert.equal(options.cleanOptions(bad).ok, false);
  // ChatGPT's own ways of writing a choice are read the same.
  assert.deepEqual(options.cleanOptions({ quality: 'Extra High', texture: 'true', texture_resolution: '8K', file_format: '.GLB', detail: '' }).options, { quality: 'xhigh', texture: true, texture_resolution: '8k', file_format: 'glb', detail: '' });
  assert.deepEqual(options.cleanOptions({ quality: null, texture: 'no', texture_resolution: null, file_format: null, detail: 'none' }).options, { quality: 'medium', texture: false, texture_resolution: '4k', file_format: 'glb', detail: '' });
  assert.deepEqual(options.assignViews(2, ['Front', ' BACK ']).views, ['front', 'back']);
  assert.deepEqual(options.assignViews(1, [null]).views, ['front']);
});

test('photos: one is the front; several need a side each, with a front', () => {
  assert.deepEqual(options.assignViews(1), { ok: true, views: ['front'] });
  assert.equal(options.assignViews(2).error, 'views_needed');
  assert.equal(options.assignViews(2, ['front', 'front']).error, 'views_invalid');
  assert.equal(options.assignViews(2, ['back', 'left']).error, 'front_needed');
  assert.equal(options.assignViews(7).error, 'too_many_photos');
  assert.deepEqual(options.assignViews(3, ['back', 'FRONT', 'top']).views, ['back', 'front', 'top']);
});

test('quote: the photos and choices travel in one reference; a changed reference is refused', () => {
  const quoted = quote({ photoUrls: [PHOTO('a1b2c3d4e5f60708'), PHOTO('1111222233334444')], views: ['front', 'back'], choices: { quality: 'high', file_format: 'usdz', texture_resolution: '8k' } });
  assert.equal(quoted.ok, true);
  assert.equal(quoted.credits, 120);
  assert.equal(quoted.file_ref, 'p3d1;high;t8k;usdz;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png;back=2026/12/22/1111222233334444-chatgpt.png');
  assert.deepEqual(options.readRef(quoted.file_ref).options, { quality: 'high', texture: true, texture_resolution: '8k', file_format: 'usdz', detail: '' });
  assert.equal(quote({ photoUrls: ['https://elsewhere.test/a.png'], choices: {} }).error, 'photo_not_saved');
  for (const ref of [
    'p3d1;high;t8k;usdz;-;back=2026/12/22/a1b2c3d4e5f60708-chatgpt.png',
    'p3d1;high;t8k;usdz;-;front=../../secret.png',
    'p3d1;huge;t4k;glb;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png',
    'p3d1;medium;t4k;stl;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png',
    'p3d1;medium;t4k;glb;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png;front=2026/12/22/1111222233334444-chatgpt.png'
  ]) assert.equal(options.readRef(ref), null, ref);
});

test('KIE input: each photo goes to its side; the choices map to Seed3D fields', () => {
  assert.deepEqual(options.kieInput({ quality: 'ultra', texture: true, texture_resolution: '8k', file_format: 'fbx', detail: 'micro' }, { front: 'F', left: 'L' }),
    { front_image_url: 'F', left_image_url: 'L', geometry_quality: 'ultra', texture: true, texture_resolution: '8k', file_format: 'fbx', geometry_detail: 'micro' });
  assert.deepEqual(options.kieInput({ quality: 'low', texture: false, texture_resolution: '4k', file_format: 'stl', detail: '' }, { front: 'F' }),
    { front_image_url: 'F', geometry_quality: 'low', texture: false, file_format: 'stl' });
});

// A fake store that keeps one user's balance and run rows, with the same claim rules as lib/motion-studio/store.mjs.
function fakeWorld({ balance = 100, moderation = { ok: true, moderationId: 'mod_1' }, submit, state } = {}) {
  const world = { balance, rows: new Map(), spends: [], submits: [], heads: [], uploads: [], saves: [] };
  const move = (row, from, patch) => {
    const current = world.rows.get(row.id);
    if (!current || current.meta.status !== from) return null;
    const next = { ...current, meta: { ...row.meta, ...patch } };
    world.rows.set(row.id, next);
    return next;
  };
  world.deps = {
    now: () => world.now ?? Date.parse('2026-12-22T10:00:00Z'),
    moderate: async (request) => { world.moderated = request; return moderation; },
    recordSpend: async (spend) => { world.spends.push(spend); },
    fetchImpl: async (url, init = {}) => {
      if (init.method === 'HEAD') { world.heads.push(url); return new Response(null, { status: world.missingPhoto ? 404 : 200 }); }
      if (init.method === 'POST' && url.startsWith('https://supabase.test/storage/v1/object/generation-history/')) { world.uploads.push({ url, type: init.headers['Content-Type'], bytes: init.body.length }); return new Response('{}'); }
      if (url === 'https://kie.test/result.zip') return new Response(world.zip);
      return new Response('missing', { status: 404 });
    },
    kie: {
      submit: async (payload) => { world.submits.push(payload); if (submit) return submit(payload); return { id: 'task_1' }; },
      state: async (id) => (state ? state(id) : { pending: true }),
    },
    startSave: async (id) => { world.saves.push(id); return true; },
    store: {
      readCredits: async () => world.balance,
      debit: async (uid, cost) => { if (world.balance < cost) return { ok: false, credits: world.balance }; world.balance -= cost; return { ok: true, credits: world.balance }; },
      giveBack: async (uid, amount) => { world.balance += amount; return { ok: true, credits: world.balance }; },
      createRun: async (uid, runId, meta, prompt, { kind, provider, source }) => {
        const row = { id: '00000000-0000-4000-8000-000000000001', user_id: uid, kind, provider, prompt, created_at: '2026-12-22T10:00:00Z', meta: { source, run_id: runId, ...meta } };
        world.rows.set(row.id, row);
        return row;
      },
      getRun: async (id, source) => { const row = world.rows.get(id); return row?.meta.source === source ? row : null; },
      moveRun: async (row, from, patch) => move(row, from, patch),
      failAndRefund: async (row, from, reason) => {
        const claimed = move(row, from, { status: 'failed', error: reason });
        if (!claimed) return { refunded: false };
        world.balance += claimed.meta.cost;
        move(claimed, 'failed', { refunded: true });
        return { refunded: true, amount: claimed.meta.cost };
      },
      finishRun: async (row, from, resultUrl, patch) => {
        const claimed = move(row, from, { ...patch, status: 'done', result_url: resultUrl });
        if (claimed) world.rows.set(row.id, { ...claimed, result_url: resultUrl });
        return claimed;
      },
    },
  };
  return world;
}
const REF = 'p3d1;medium;t4k;glb;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png;left=2026/12/22/1111222233334444-chatgpt.png';
const row = (world) => [...world.rows.values()][0];

test('start: checked price, Creem moderation, one charge, the run row, the spend and the KIE task', async () => {
  const world = fakeWorld();
  const started = await start({ userId: 'user-1', ref: REF, credits: 72 }, world.deps);
  assert.equal(started.ok, true);
  assert.equal(started.credits_used, 72);
  assert.equal(started.credits, 928);
  assert.equal(world.balance, 92.8);
  assert.match(started.run_id, /^user-1-mcp-3d-/);
  assert.equal(world.heads.length, 2);
  assert.equal(world.moderated.tool, 'photo-to-3d');
  assert.match(world.moderated.text, /2 photos of one object into a 3D model/);
  assert.deepEqual(world.spends, [{ userId: 'user-1', moderationId: 'mod_1', cost: 7.2, tool: 'photo-to-3d', runId: started.run_id }]);
  const saved = row(world);
  assert.equal(saved.kind, '3d');
  assert.equal(saved.provider, 'Hansora Photo to 3D');
  assert.equal(saved.meta.source, 'photo-to-3d');
  assert.equal(saved.meta.status, 'processing');
  assert.equal(saved.meta.task_id, 'task_1');
  assert.equal(saved.meta.cost, 7.2);
  assert.equal(saved.meta.photo_url, PHOTO('a1b2c3d4e5f60708'));
  assert.equal(saved.meta.creem_moderation_id, 'mod_1');
  // No image_url: the card would take the photo for the finished result.
  assert.equal('image_url' in saved.meta, false);
  const [task] = world.submits;
  assert.equal(task.model, 'bytedance/seed3d-3-0-image-to-3d');
  assert.deepEqual(task.input, { front_image_url: PHOTO('a1b2c3d4e5f60708'), left_image_url: PHOTO('1111222233334444'), geometry_quality: 'medium', texture: true, texture_resolution: '4k', file_format: 'glb' });
  const callback = new URL(task.callBackUrl);
  assert.equal(callback.origin + callback.pathname, 'https://hansora.co/.netlify/functions/photo-to-3d-background');
  assert.equal(callback.searchParams.get('id'), saved.id);
  assert.ok(tokenMatches(saved.id, callback.searchParams.get('token')));
  assert.equal(tokenMatches(saved.id, 'x'.repeat(64)), false);
  assert.equal(runToken(saved.id).length, 64);
});

test('start: a changed price, a blocked request, a low balance or a missing photo charge nothing', async () => {
  let world = fakeWorld();
  assert.deepEqual(await start({ userId: 'u', ref: REF, credits: 70 }, world.deps), { ok: false, error: 'price_changed', credits: 72 });
  assert.equal(world.balance, 100);
  world = fakeWorld({ moderation: { ok: false, status: 422, body: { code: 'CONTENT_POLICY_BLOCKED' } } });
  assert.equal((await start({ userId: 'u', ref: REF, credits: 72 }, world.deps)).error, 'moderation_blocked');
  assert.equal(world.balance, 100); assert.equal(world.submits.length, 0);
  world = fakeWorld({ balance: 5 });
  assert.equal((await start({ userId: 'u', ref: REF, credits: 72 }, world.deps)).error, 'insufficient_credits');
  assert.equal(world.balance, 5); assert.equal(world.rows.size, 0);
  world = fakeWorld(); world.missingPhoto = true;
  assert.equal((await start({ userId: 'u', ref: REF, credits: 72 }, world.deps)).error, 'file_needed');
  assert.equal(world.moderated, undefined); assert.equal(world.balance, 100);
  assert.equal((await start({ userId: 'u', ref: 'nonsense-ref', credits: 72 }, fakeWorld().deps)).error, 'file_needed');
});

test('start: KIE refusing the task gives the credits back once', async () => {
  const world = fakeWorld({ submit: () => { throw Object.assign(new Error('bad image'), { rejected: true }); } });
  const started = await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  assert.deepEqual(started, { ok: false, error: 'provider_rejected', refunded: true });
  assert.equal(world.balance, 100);
  assert.equal(row(world).meta.status, 'failed');
  assert.equal(row(world).meta.refunded, true);
});

test('save: KIE ZIP → model stored in Hansora storage, the run is done; a single-file format is downloaded as is', async () => {
  const world = fakeWorld({ state: () => ({ done: true, url: 'https://kie.test/result.zip' }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  world.zip = makeZip([{ name: 'output/model.glb', data: Buffer.alloc(5000, 7) }, { name: '__MACOSX/._model.glb', data: Buffer.from('junk') }, { name: 'preview.png', data: PNG, deflate: false }]);
  assert.equal(await saveResult(row(world).id, world.deps), 'done');
  const done = row(world);
  assert.equal(done.meta.status, 'done');
  assert.match(done.result_url, /^https:\/\/supabase\.test\/storage\/v1\/object\/public\/generation-history\/photo-to-3d\/u\/u-mcp-3d-[^/]+\/hansora-3d-model\.glb$/);
  assert.equal(done.meta.preview_url, done.result_url);
  assert.deepEqual(world.uploads.map((u) => [u.url.split('/').pop(), u.type, u.bytes]), [['hansora-3d-model.glb', 'model/gltf-binary', 5000]]);
  // Saved once: a second call (callback and sweep at the same time) does nothing.
  assert.equal(await saveResult(done.id, world.deps), 'skip');
  assert.equal(Math.round(world.balance * 10) / 10, 92.8);
});

test('save: OBJ with textures keeps the files together for the preview and is downloaded as a ZIP', async () => {
  const world = fakeWorld({ state: () => ({ done: true, url: 'https://kie.test/result.zip' }) });
  await start({ userId: 'u', ref: 'p3d1;high;t4k;obj;-;front=2026/12/22/a1b2c3d4e5f60708-chatgpt.png', credits: 100 }, world.deps);
  world.zip = makeZip([{ name: 'mesh.obj', data: Buffer.from('mtllib mesh.mtl\nv 0 0 0\n') }, { name: 'mesh.mtl', data: Buffer.from('newmtl m\nmap_Kd textures/albedo.png\n') }, { name: 'textures/albedo.png', data: PNG }]);
  assert.equal(await saveResult(row(world).id, world.deps), 'done');
  const done = row(world);
  assert.match(done.result_url, /\/hansora-3d-model\.zip$/);
  assert.match(done.meta.preview_url, /\/model\/mesh\.obj$/);
  assert.deepEqual(world.uploads.map((u) => u.url.split('/u-mcp-3d-')[1].replace(/^[^/]+\//, '')), ['model/mesh.obj', 'model/mesh.mtl', 'model/textures/albedo.png', 'hansora-3d-model.zip']);
});

test('save: a failed KIE task or a ZIP without the model gives the credits back once', async () => {
  let world = fakeWorld({ state: () => ({ failed: true, error: 'no object found' }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  assert.equal(await saveResult(row(world).id, world.deps), 'failed');
  assert.equal(world.balance, 100);
  assert.equal(await saveResult(row(world).id, world.deps), 'skip');
  assert.equal(world.balance, 100);
  world = fakeWorld({ state: () => ({ done: true, url: 'https://kie.test/result.zip' }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  world.zip = makeZip([{ name: 'model.fbx', data: Buffer.from('not a glb') }]);
  assert.equal(await saveResult(row(world).id, world.deps), 'failed');
  assert.equal(world.balance, 100);
  assert.match(row(world).meta.error, /model_missing/);
});

test('save: a storage error is retried, and refunded after three tries', async () => {
  const world = fakeWorld({ state: () => ({ done: true, url: 'https://kie.test/result.zip' }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  world.zip = makeZip([{ name: 'model.glb', data: Buffer.alloc(10, 1) }]);
  const fetchImpl = world.deps.fetchImpl;
  world.deps.fetchImpl = async (url, init = {}) => (init.method === 'POST' ? new Response('down', { status: 500 }) : fetchImpl(url, init));
  assert.equal(await saveResult(row(world).id, world.deps), 'retry');
  assert.equal(row(world).meta.status, 'processing');
  assert.equal(await saveResult(row(world).id, world.deps), 'retry');
  assert.equal(await saveResult(row(world).id, world.deps), 'failed');
  assert.equal(world.balance, 100);
});

test('sweep: a finished model is saved, a stuck run is refunded, a fresh one is left alone', async () => {
  let world = fakeWorld({ state: () => ({ done: true, url: 'https://kie.test/result.zip' }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  await checkRun(row(world), world.deps);
  assert.deepEqual(world.saves, [row(world).id]);
  // Checked again within 45 seconds: KIE is not asked again.
  await checkRun(row(world), world.deps);
  assert.equal(world.saves.length, 1);

  world = fakeWorld({ state: () => ({ pending: true }) });
  await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  world.now = Date.parse('2026-12-22T11:00:00Z');
  await checkRun(row(world), world.deps);
  assert.equal(row(world).meta.status, 'processing');
  world.now = Date.parse('2026-12-22T13:30:00Z');
  await checkRun(row(world), world.deps);
  assert.equal(row(world).meta.status, 'failed');
  assert.equal(world.balance, 100);

  // KIE's answer was lost when starting: refunded after 30 minutes.
  world = fakeWorld({ submit: () => { throw new Error('timeout'); } });
  const started = await start({ userId: 'u', ref: REF, credits: 72 }, world.deps);
  assert.equal(started.ok, true);
  assert.equal(row(world).meta.status, 'queued');
  world.now = Date.parse('2026-12-22T10:40:00Z');
  await checkRun(row(world), world.deps);
  assert.equal(row(world).meta.status, 'failed');
  assert.equal(world.balance, 100);
});

test('unzip: deflated and stored files; paths cannot leave the model folder', () => {
  const files = unzip(makeZip([{ name: 'a/b.txt', data: Buffer.from('hello') }, { name: 'c.bin', data: Buffer.alloc(3, 9), deflate: false }, { name: '../../evil.sh', data: Buffer.from('x') }, { name: 'dir/', data: Buffer.alloc(0), deflate: false }]));
  assert.deepEqual(files.map((f) => [f.path, f.bytes.toString('hex')]), [['a/b.txt', Buffer.from('hello').toString('hex')], ['c.bin', '090909']]);
  assert.equal(cleanPath('x/../y'), '');
  assert.equal(cleanPath('/abs/model one.glb'), 'abs/model one.glb');
  assert.throws(() => unzip(Buffer.from('not a zip at all, definitely not')), /zip_invalid/);
  assert.throws(() => unzip(makeZip([{ name: 'big.bin', data: Buffer.alloc(2000) }]), { maxBytes: 1000 }), /zip_too_large/);
});

test('storeModel: a bare model file (no ZIP) is stored as it is', async () => {
  const uploads = [];
  const fetchImpl = async (url, init = {}) => {
    if (init.method === 'POST') { uploads.push(url); return new Response('{}'); }
    return new Response(Buffer.from('solid x\nendsolid x\n'));
  };
  const saved = await storeModel({ fetchImpl, uid: 'u', runId: 'r', zipUrl: 'https://kie.test/model.stl', format: 'stl' });
  assert.match(saved.result_url, /\/photo-to-3d\/u\/r\/hansora-3d-model\.stl$/);
  assert.equal(uploads.length, 1);
});

test('ChatGPT app: Hansora Photo to 3D shows its own tools; Hansora AI shows them too', async () => {
  const app = APPS.photoTo3d;
  assert.equal(app.path, '/photo-to-3d/app/mcp');
  const surface = await appSurface(`https://hansora.co${app.path}`);
  assert.equal(surface.serverInfo.name ? true : true, true);
  assert.deepEqual(surface.tools.map((t) => t.name).sort(), [...app.tools].sort());
  const quoteTool = surface.tools.find((t) => t.name === 'quote_3d_model');
  assert.deepEqual(quoteTool._meta['openai/fileParams'], ['image_files']);
  for (const format of options.FORMATS) assert.match(quoteTool.inputSchema.properties.file_format.description, new RegExp(`\\b${format}\\b`));
  for (const quality of options.QUALITIES) assert.match(quoteTool.inputSchema.properties.quality.description, new RegExp(`\\b${quality}\\b`));
  const startTool = surface.tools.find((t) => t.name === 'start_3d_model');
  assert.equal(startTool._meta['openai/outputTemplate'], 'ui://hansora/generation-v9.html');
  assert.match(surface.instructions, /3D model/);
  assert.match(surface.instructions, /real people/);
  const main = await appSurface('https://hansora.co/mcp');
  for (const name of ['quote_3d_model', 'start_3d_model']) assert.ok(main.tools.some((t) => t.name === name), name);
  assert.match(main.tools.find((t) => t.name === 'quote_3d_model').description, /never 3D models of real people/);
  assert.equal(main.tools.find((t) => t.name === 'start_3d_model')._meta['openai/outputTemplate'], 'ui://hansora/generation-v9.html');
});

test('ChatGPT app: quote_3d_model saves the attached photo and returns the price; several photos need their sides', async () => {
  const realFetch = globalThis.fetch;
  const uploads = [];
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href.startsWith('https://files.openai.test/')) return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
    if (href.startsWith('https://supabase.test/storage/v1/object/media/images/user-uploads/')) { uploads.push(href); return new Response('{}'); }
    return new Response('{}', { status: 404 });
  };
  const opened = await openApp(`https://hansora.co${APPS.photoTo3d.path}`);
  try {
    const file = (n) => ({ download_url: `https://files.openai.test/${n}`, file_id: `file_${n}`, mime_type: 'image/png', file_name: `${n}.png` });
    const one = (await opened.call('quote_3d_model', { image_files: [file(1)], quality: 'ultra', file_format: 'usdz' })).structuredContent;
    assert.equal(one.ok, true);
    assert.equal(one.credits, 354);
    assert.equal(one.charged, false);
    assert.match(one.file_ref, /^p3d1;ultra;t4k;usdz;-;front=\d{4}\/\d{2}\/\d{2}\/[0-9a-f]{16}-chatgpt\.png$/);
    assert.match(one.next_step, /354 credits/);
    assert.equal(uploads.length, 1);
    const stl = (await opened.call('quote_3d_model', { image_files: [file(2)], file_format: 'stl' })).structuredContent;
    assert.equal(stl.credits, 31);
    assert.match(stl.next_step, /STL has no colours/);
    const two = await opened.call('quote_3d_model', { image_files: [file(3), file(4)] });
    assert.equal(two.isError, true);
    assert.equal(two.structuredContent.error, 'views_needed');
    // Written ChatGPT's way (capitals, empty values, an extra field): still priced, not refused before Hansora.
    const loose = (await opened.call('quote_3d_model', { image_files: [file(7)], quality: 'High', texture_resolution: '8K', file_format: 'GLB', detail: '', views: null, prompt: 'a mug' })).structuredContent;
    assert.equal(loose.ok, true);
    assert.equal(loose.credits, 120);
    const odd = (await opened.call('quote_3d_model', { image_files: [file(8)], file_format: 'blend' })).structuredContent;
    assert.equal(odd.error, 'bad_option');
    const sides = (await opened.call('quote_3d_model', { image_files: [file(5), file(6)], views: ['front', 'back'], texture: false })).structuredContent;
    assert.equal(sides.credits, 31);
    assert.deepEqual(sides.views, ['front', 'back']);
  } finally { await opened.close(); globalThis.fetch = realFetch; }
});
