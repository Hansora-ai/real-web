import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS } from '../../lib/hansora-mcp/apps.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../chatgpt-app/hansora-video-editor/${name}`, import.meta.url), 'utf8'));

test('the Hansora Video Editor package points to its own address, logs in with OAuth and matches its tools', () => {
  const plugin = read('plugin.json');
  const servers = Object.values(read('mcp.json').mcpServers);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].url, `https://hansora.co${APPS.videoEditor.path}`);
  assert.equal(servers[0].extensions['com.openai'].auth.type, 'oauth');
  const openai = plugin.extensions['com.openai'];
  assert.equal(openai.interface.displayName, APPS.videoEditor.name);
  const cases = openai.review.test_cases;
  assert.equal(cases.positive.length, 5);
  assert.equal(cases.negative.length, 3);
  for (const item of cases.positive) {
    for (const tool of item.tools_triggered.split(',').map((name) => name.trim())) assert.ok(APPS.videoEditor.tools.includes(tool), tool);
  }
  assert.doesNotMatch(JSON.stringify(cases), /credit|buy/i);
  assert.ok(plugin.keywords.length <= 25);
  const text = JSON.stringify(plugin);
  assert.doesNotMatch(text, /test_credentials|reviewer_instructions|password/i);
});

test('the Hansora Video Editor listing follows the portal rules', () => {
  const plugin = read('plugin.json');
  const ui = plugin.extensions['com.openai'].interface;
  // "Your AI video editor" (the owner's wording), at most 30 characters.
  assert.match(ui.shortDescription, /AI video editor/);
  assert.ok(ui.shortDescription.length <= 30);
  // developers.openai.com/plugins/deploy/submission-errors (plugin_category_unknown).
  assert.ok(['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication',
    'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other'].includes(ui.category));
  const listing = JSON.stringify({ description: plugin.description, keywords: plugin.keywords, ui, notes: plugin.extensions['com.openai'].publication });
  assert.doesNotMatch(listing, /cost|price|pricing|credit|free|paid|\bpay|discount|subscription|plan\b|\$/i);
  assert.doesNotMatch(listing, /kie|topaz|happywan|seedance|kling|magi|grok|veo|gemini|openai|chatgpt|gpt|tiktok|instagram|reels|youtube|facebook/i);
  assert.doesNotMatch(listing, /guarantee|scroll-stopping|exact|always/i);
});
