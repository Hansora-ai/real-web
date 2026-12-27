import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');

test('Channels opens the TikTok account page, never the comment builder', () => {
  const agent = read('automation-agent.js');
  assert.match(agent, /tiktok: `automation-connect\.html\?channel=tiktok&/);
  assert.doesNotMatch(agent, /automation-tiktok-comments\.html/);
});

test('the TikTok account page links to its comment automations', () => {
  assert.match(read('automation-connect.html'), /id="tiktok-comments-row" hidden/);
  assert.match(read('automation-connect.js'), /automation-workflows\.html\?business=\$\{encodeURIComponent\(businessId\)\}&platform=tiktok/);
});

test('the TikTok account page says nothing about direct messages until TikTok approves them', () => {
  const source = read('automation-connect.js');
  const tiktok = source.slice(source.indexOf("    tiktok: {"), source.indexOf("primaryLabel:'Answer TikTok messages'"));
  assert.doesNotMatch(tiktok, /direct message/i);
  assert.match(source, /const accountOnly = channel === 'tiktok';/);
  assert.match(source, /automatic_replies:false\},status:'connected'/);
});
