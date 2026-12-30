import assert from 'node:assert/strict';
import test from 'node:test';

// Storage is reached through fakes in this test (set before the modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
process.env.KIE_API_KEY = 'kie-key';
process.env.URL = 'https://hansora.co';
const link = await import('../../lib/photo-to-3d/upload-link.mjs');
const { default: uploadFunction } = await import('../../netlify/functions/photo-to-3d-upload.mjs');
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { appSurface, openApp } = await import('../hansora-mcp/app-surface.mjs');
const { config: mcpConfig } = await import('../../netlify/functions/hansora-mcp.mjs');

const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
const linkFields = (url) => Object.fromEntries(new URL(url).searchParams);

// Hansora's storage as a map: photos and the list of an upload.
function fakeStorage() {
  const objects = new Map();
  const fetchImpl = async (url, init = {}) => {
    const href = String(url);
    const prefix = 'https://supabase.test/storage/v1/object/media/';
    if (!href.startsWith(prefix)) return new Response('{}', { status: 404 });
    const path = href.slice(prefix.length);
    if ((init.method || 'GET') === 'POST') { objects.set(path, typeof init.body === 'string' ? init.body : Buffer.from(init.body)); return new Response('{}'); }
    return objects.has(path) ? new Response(objects.get(path)) : new Response('{}', { status: 404 });
  };
  return { objects, fetchImpl };
}

test('upload link: signed for one user and one upload, expires after 2 hours, cannot be changed', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  const made = link.newUploadLink('user-1234', now);
  assert.match(made.upload_url, /^https:\/\/hansora\.co\/3d-upload\.html\?u=user-1234&id=[a-f0-9]{32}&e=\d+&t=[a-f0-9]{64}$/);
  const fields = linkFields(made.upload_url);
  assert.deepEqual(link.checkLink(fields, now), { ok: true, userId: 'user-1234', uploadId: made.upload_id });
  assert.equal(link.checkLink(fields, now + link.LINK_MS + 1).error, 'link_expired');
  assert.equal(link.checkLink({ ...fields, u: 'user-9999' }, now).error, 'link_invalid');
  assert.equal(link.checkLink({ ...fields, e: String(Number(fields.e) + 3600000) }, now).error, 'link_invalid');
  assert.equal(link.checkLink({ ...fields, t: '0'.repeat(64) }, now).error, 'link_invalid');
  assert.equal(link.checkLink({}, now).error, 'link_invalid');
  assert.throws(() => link.newUploadLink(''), /user_required/);
});

test('upload: photos saved in Hansora uploads with their sides; only that user can read them back', async () => {
  const storage = fakeStorage();
  const id = 'a'.repeat(32);
  const saved = await link.saveUpload({ userId: 'user-1234', uploadId: id, photos: [{ bytes: JPEG, mime: 'image/jpeg', view: 'front' }, { bytes: JPEG, mime: 'image/jpeg', view: 'back' }] }, { fetchImpl: storage.fetchImpl });
  assert.deepEqual(saved, { ok: true, photos: 2, views: ['front', 'back'] });
  const photoPaths = [...storage.objects.keys()].filter((key) => !key.endsWith('.json'));
  assert.equal(photoPaths.length, 2);
  for (const path of photoPaths) assert.match(path, /^images\/user-uploads\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f]{16}-chatgpt\.jpg$/);
  const read = await link.readUpload('user-1234', id, { fetchImpl: storage.fetchImpl });
  assert.equal(read.ok, true);
  assert.deepEqual(read.views, ['front', 'back']);
  for (const url of read.photoUrls) assert.ok(url.startsWith('https://supabase.test/storage/v1/object/public/media/images/user-uploads/'));
  assert.equal((await link.readUpload('user-9999', id, { fetchImpl: storage.fetchImpl })).error, 'not_uploaded');
  assert.equal((await link.readUpload('user-1234', '../x', { fetchImpl: storage.fetchImpl })).error, 'not_uploaded');
  // Wrong input: nothing saved.
  for (const [photos, error] of [[[], 'photo_needed'], [[{ bytes: JPEG, mime: 'image/gif', view: 'front' }], 'photo_type'], [[{ bytes: JPEG, mime: 'image/jpeg', view: 'back' }, { bytes: JPEG, mime: 'image/jpeg', view: 'left' }], 'front_needed'], [Array(7).fill({ bytes: JPEG, mime: 'image/jpeg', view: 'front' }), 'too_many_photos'], [[{ bytes: Buffer.alloc(link.PHOTO_MAX_BYTES + 1), mime: 'image/jpeg', view: 'front' }], 'photo_too_large']]) {
    const before = storage.objects.size;
    assert.equal((await link.saveUpload({ userId: 'user-1234', uploadId: 'b'.repeat(32), photos }, { fetchImpl: storage.fetchImpl })).error, error);
    assert.equal(storage.objects.size, before, error);
  }
});

test('upload function: the link is the permission; a wrong or expired link saves nothing', async () => {
  const made = link.newUploadLink('user-1234');
  const calls = [];
  const deps = { saveUpload: async (input) => { calls.push(input); return { ok: true, photos: input.photos.length, views: ['front'] }; } };
  const post = (body) => uploadFunction(new Request('https://hansora.co/.netlify/functions/photo-to-3d-upload', { method: 'POST', body: JSON.stringify(body) }), {}, deps);
  const photos = [{ view: 'front', mime: 'image/jpeg', data: JPEG.toString('base64') }];
  const ok = await post({ ...linkFields(made.upload_url), photos });
  assert.equal(ok.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].userId, 'user-1234');
  assert.equal(calls[0].uploadId, made.upload_id);
  assert.deepEqual(calls[0].photos[0].bytes, JPEG);
  assert.equal((await post({ ...linkFields(made.upload_url), u: 'someone-else', photos })).status, 403);
  const expired = await uploadFunction(new Request('https://hansora.co/x', { method: 'POST', body: JSON.stringify({ ...linkFields(made.upload_url), photos }) }), {}, { ...deps, now: () => Date.now() + link.LINK_MS + 1000 });
  assert.equal(expired.status, 410);
  assert.equal((await uploadFunction(new Request('https://hansora.co/x'), {}, deps)).status, 405);
  assert.equal(calls.length, 1);
});

test('Claude app: its own address and tools; the ChatGPT apps do not show the Claude tools', async () => {
  const app = APPS.photoTo3dClaude;
  assert.equal(app.path, '/photo-to-3d/claude/mcp');
  assert.ok([].concat(mcpConfig.path).includes(app.path));
  const surface = await appSurface(`https://hansora.co${app.path}`);
  assert.deepEqual(surface.tools.map((tool) => tool.name).sort(), [...app.tools].sort());
  for (const tool of surface.tools) {
    assert.ok(tool.title, tool.name);
    for (const hint of ['readOnlyHint', 'destructiveHint', 'openWorldHint']) assert.equal(typeof tool.annotations?.[hint], 'boolean', `${tool.name} ${hint}`);
    assert.doesNotMatch(tool.description, /ChatGPT|card/i, tool.name);
  }
  assert.equal(surface.tools.find((tool) => tool.name === 'start_3d_model').annotations.readOnlyHint, false);
  assert.match(surface.instructions, /open_3d_upload/);
  assert.match(surface.instructions, /real people/);
  for (const url of ['https://hansora.co/mcp', `https://hansora.co${APPS.photoTo3d.path}`]) {
    const tools = (await appSurface(url)).tools.map((tool) => tool.name);
    for (const name of ['open_3d_upload', 'quote_3d_upload', 'get_3d_model']) assert.equal(tools.includes(name), false, `${url} ${name}`);
  }
});

test('Claude app: upload link → price from the uploaded photos → viewer and download links when ready', async () => {
  const storage = fakeStorage();
  const realFetch = globalThis.fetch;
  let row = null;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://supabase.test/rest/v1/user_generations')) return Response.json(row ? [row] : []);
    return storage.fetchImpl(url, init);
  };
  const opened = await openApp(`https://hansora.co${APPS.photoTo3dClaude.path}`);
  try {
    const opened3d = (await opened.call('open_3d_upload', {})).structuredContent;
    assert.equal(opened3d.ok, true);
    assert.match(opened3d.next_step, new RegExp(opened3d.upload_id));
    assert.equal(linkFields(opened3d.upload_url).u, 'test-user');
    const early = (await opened.call('quote_3d_upload', { upload_id: opened3d.upload_id })).structuredContent;
    assert.equal(early.error, 'not_uploaded');
    assert.equal(early.charged, false);
    // The user uploads on the page.
    const response = await uploadFunction(new Request('https://hansora.co/x', { method: 'POST', body: JSON.stringify({ ...linkFields(opened3d.upload_url), photos: [{ view: 'front', mime: 'image/jpeg', data: JPEG.toString('base64') }] }) }), {});
    assert.equal(response.status, 200);
    const priced = (await opened.call('quote_3d_upload', { upload_id: opened3d.upload_id, quality: 'ultra', file_format: 'usdz' })).structuredContent;
    assert.equal(priced.ok, true);
    assert.equal(priced.credits, 354);
    assert.equal(priced.charged, false);
    assert.match(priced.file_ref, /^p3d1;ultra;t4k;usdz;-;front=\d{4}\/\d{2}\/\d{2}\/[0-9a-f]{16}-chatgpt\.jpg$/);
    // Not ready, then ready.
    row = { id: 'row-1', user_id: 'test-user', result_url: null, created_at: new Date().toISOString(), meta: { source: 'photo-to-3d', run_id: 'run-1', status: 'processing' } };
    assert.equal((await opened.call('get_3d_model', { run_id: 'run-1' })).structuredContent.status, 'working');
    const model = 'https://supabase.test/storage/v1/object/public/generation-history/u/model.glb';
    row = { ...row, result_url: model, meta: { ...row.meta, status: 'done', preview_url: model, file_format: 'glb' } };
    const ready = (await opened.call('get_3d_model', { run_id: 'run-1' })).structuredContent;
    assert.equal(ready.status, 'ready');
    assert.equal(ready.download_url, model);
    const viewer = new URL(ready.viewer_url);
    assert.equal(viewer.origin + viewer.pathname, 'https://hansora.co/3d-viewer.html');
    assert.equal(viewer.searchParams.get('url'), model);
    row = { ...row, result_url: null, meta: { ...row.meta, status: 'failed', refunded: true } };
    const failed = (await opened.call('get_3d_model', { run_id: 'run-1' })).structuredContent;
    assert.equal(failed.status, 'failed');
    assert.equal(failed.refunded, true);
  } finally { await opened.close(); globalThis.fetch = realFetch; }
});
