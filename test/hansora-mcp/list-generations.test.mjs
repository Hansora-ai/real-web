import assert from 'node:assert/strict';
import test from 'node:test';
import { listedGeneration } from '../../netlify/functions/hansora-mcp.mjs';

const URL = 'https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/generation-history/u/v.mp4';
const big = { prompt: 'p'.repeat(2000), kind: 'video', result_url: URL, created_at: '2026-12-20T22:36:30Z', provider: 'kie',
  meta: { run_id: 'u-mcp-1', model_id: 'magi-2', media_type: 'video', status: 'done', recipe: 'x'.repeat(5000), reference_image_urls: ['https://a/b.png'] } };

test('list_generations: each entry is short and keeps the exact result link and run_id', () => {
  const item = listedGeneration(big);
  assert.equal(item.result_url, URL);
  assert.equal(item.run_id, 'u-mcp-1');
  assert.equal(item.status, 'ready');
  assert.equal(item.media_type, 'video');
  assert.equal(item.prompt.length, 301);
  assert.equal('meta' in item, false);
  assert.ok(JSON.stringify(item).length < 700);
});

test('list_generations: failed and running entries, and several result links', () => {
  assert.equal(listedGeneration({ meta: { run_id: 'r', status: 'refunded' } }).status, 'failed');
  assert.equal(listedGeneration({ meta: { run_id: 'r', status: 'processing' } }).result_url, null);
  const many = listedGeneration({ result_url: URL, meta: { result_urls: [URL, URL + '2'] } });
  assert.deepEqual(many.result_urls, [URL, URL + '2']);
  assert.equal('result_urls' in listedGeneration(big), false);
});
