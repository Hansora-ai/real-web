import assert from 'node:assert/strict';
import test from 'node:test';
import { imageSize, ownFile } from '../../lib/motion-studio/remote.mjs';
import { allowedOrigin } from '../../render-server/origin.mjs';
import { getModel, quote } from '../../lib/hansora-mcp/registry.mjs';
import { motionCost } from '../../public/motion-studio/plan.mjs';

test('the render server only opens Hansora and its previews', () => {
  assert.equal(allowedOrigin('https://hansora.co'), true);
  assert.equal(allowedOrigin('https://deploy-preview-400--webhansora.netlify.app'), true);
  assert.equal(allowedOrigin('https://evil.example'), false);
  assert.equal(allowedOrigin('https://hansora.co.evil.example'), false);
  assert.equal(allowedOrigin('http://hansora.co'), false);
});

test('only files Hansora stores are given to the render server', () => {
  assert.equal(ownFile('https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/uploads/a.mp4'), true);
  assert.equal(ownFile('https://files.openai.com/a.mp4'), false);
  assert.equal(ownFile('http://169.254.169.254/latest'), false);
});

test('picture sizes are read from PNG, JPEG and WebP headers', () => {
  const png = Buffer.alloc(32); png.set([0x89, 0x50, 0x4e, 0x47], 0); png.writeUInt32BE(640, 16); png.writeUInt32BE(320, 20);
  assert.deepEqual(imageSize(png), { width: 640, height: 320 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { width: 640, height: 480 });
  assert.equal(imageSize(Buffer.from('not a picture at all')), null);
});

test('Motion Studio is listed for ChatGPT with the website price', () => {
  assert.equal(getModel('motion-studio').id, 'motion-studio');
  assert.equal(getModel('Motion Studio').id, 'motion-studio');
  assert.equal(quote('motion-studio', { duration: 60 }).displayedCredits, motionCost(60) * 10);
  assert.throws(() => quote('motion-studio', {}), /price_unavailable/);
});

test('ChatGPT does not receive the working data of a Motion Studio run', async () => {
  const { publicGeneration } = await import('../../netlify/functions/hansora-mcp.mjs');
  const row = { id: 'x', provider: 'Motion Studio', result_url: null, meta: { source: 'motion-studio', status: 'designing', run_id: 'r', cost: 12, video_url: 'v', code: 'function render(){}', face: [[0, 0.1, 0.2, 0.3, 0.4]], words: [['hi', 0, 1]], frames: [{ t: 0, url: 'f' }], transcript: 't', usage: [{}], images: [], provider: 'reapi' } };
  const out = publicGeneration(row);
  assert.deepEqual(Object.keys(out.meta).sort(), ['cost', 'run_id', 'source', 'status', 'video_url']);
  assert.equal(row.meta.code, 'function render(){}'); // the row itself is untouched
  const other = { meta: { source: 'kie', code: 'keep' } };
  assert.equal(publicGeneration(other), other);
});
