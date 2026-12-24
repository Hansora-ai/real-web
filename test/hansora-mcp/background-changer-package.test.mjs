import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS } from '../../lib/hansora-mcp/apps.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../chatgpt-app/hansora-background-changer/${name}`, import.meta.url), 'utf8'));

test('the Hansora Background Changer package points to its own address, logs in with OAuth and matches its tools', () => {
  const plugin = read('plugin.json');
  const servers = Object.values(read('mcp.json').mcpServers);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].url, `https://hansora.co${APPS.backgroundChanger.path}`);
  assert.equal(servers[0].extensions['com.openai'].auth.type, 'oauth');
  const openai = plugin.extensions['com.openai'];
  assert.equal(openai.interface.displayName, APPS.backgroundChanger.name);
  const cases = openai.review.test_cases;
  assert.equal(cases.positive.length, 5);
  assert.equal(cases.negative.length, 3);
  for (const item of cases.positive) {
    for (const tool of item.tools_triggered.split(',').map((name) => name.trim())) assert.ok(APPS.backgroundChanger.tools.includes(tool), tool);
  }
  assert.doesNotMatch(JSON.stringify(cases), /credit|buy/i);
  assert.ok(plugin.keywords.length <= 25);
  const text = JSON.stringify(plugin);
  assert.doesNotMatch(text, /test_credentials|reviewer_instructions|password/i);
});

test('the Hansora Background Changer listing follows the portal rules', () => {
  const plugin = read('plugin.json');
  const ui = plugin.extensions['com.openai'].interface;
  // At most 30 characters (the portal subtitle).
  assert.match(ui.shortDescription, /background/i);
  assert.ok(ui.shortDescription.length <= 30);
  // developers.openai.com/plugins/deploy/submission-errors (plugin_category_unknown).
  assert.ok(['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication',
    'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other'].includes(ui.category));
  const listing = JSON.stringify({ description: plugin.description, keywords: plugin.keywords, ui, notes: plugin.extensions['com.openai'].publication });
  assert.doesNotMatch(listing, /cost|price|pricing|credit|free|paid|\bpay|discount|subscription|plan\b|\$/i);
  assert.doesNotMatch(listing, /kie|topaz|happywan|seedance|kling|magi|grok|veo|gemini|openai|chatgpt|gpt|tiktok|instagram|reels|youtube|facebook/i);
  assert.doesNotMatch(listing, /guarantee|scroll-stopping|exact|always/i);
});

test('the Hansora Background Changer ZIP holds the same files as the folder', async () => {
  const { execFileSync } = await import('node:child_process');
  const listing = execFileSync('unzip', ['-Z1', new URL('../../chatgpt-app/hansora-background-changer.zip', import.meta.url).pathname], { encoding: 'utf8' }).trim().split('\n').sort();
  assert.deepEqual(listing, ['assets/', 'assets/composer-icon.png', 'assets/logo.png', 'mcp.json', 'plugin.json']);
  for (const name of ['plugin.json', 'mcp.json']) {
    const zipped = execFileSync('unzip', ['-p', new URL('../../chatgpt-app/hansora-background-changer.zip', import.meta.url).pathname, name], { encoding: 'utf8' });
    assert.equal(zipped, readFileSync(new URL(`../../chatgpt-app/hansora-background-changer/${name}`, import.meta.url), 'utf8'));
  }
});
