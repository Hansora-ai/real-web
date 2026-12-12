import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import upscaleUI from '../../public/video-upscale-ui.js';

test('"Upscale to 1080p" is offered on finished videos below 1080p only', () => {
  const row = {kind:'video', status:'ready', result_url:'https://stored.test/v.mp4', provider:'Grok', meta:{run_id:'run-1', resolution:'720p'}};
  assert.equal(upscaleUI.eligible(row), true);
  assert.equal(upscaleUI.eligible({...row, meta:{run_id:'run-1'}}), true, 'unknown resolution: the server checks the real file');
  for (const resolution of ['1080p', '1080P', '2K', '4k']) assert.equal(upscaleUI.eligible({...row, meta:{...row.meta, resolution}}), false, resolution);
  assert.equal(upscaleUI.eligible({...row, kind:'image'}), false);
  assert.equal(upscaleUI.eligible({...row, result_url:''}), false);
  assert.equal(upscaleUI.eligible({...row, status:'failed'}), false);
  assert.equal(upscaleUI.eligible({...row, provider:'KIE Video Upscale'}), false);
  assert.equal(upscaleUI.eligible({...row, meta:{...row.meta, tool_feature:'video-upscale'}}), false);
});

for (const locale of ['', '_ru', '_arm']) test(`Search Models${locale} shows the upscale action instead of the Seedance re-render (${locale || 'en'})`, async () => {
  const html = await readFile(new URL(`../../public/search-models${locale}.html`, import.meta.url), 'utf8');
  assert.match(html, /<script src="\/video-upscale-ui\.js\?v=\d+"><\/script>/);
  assert.doesNotMatch(html, /seedance-draft\.js|createSeedanceFinalAction/);
  assert.equal((html.match(/createVideoUpscaleAction\(data, 'chip'\)/g) || []).length, 2);
  assert.match(html, /window\.createVideoUpscaleAction\(data, 'wide'\)\.button/);
});
