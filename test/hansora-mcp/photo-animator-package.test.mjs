import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS } from '../../lib/hansora-mcp/apps.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../chatgpt-app/hansora-photo-animator/${name}`, import.meta.url), 'utf8'));

test('the Hansora Photo Animator package points to its own address and matches its tools', () => {
  const plugin = read('plugin.json');
  const servers = Object.values(read('mcp.json').mcpServers);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].url, `https://hansora.co${APPS.photoAnimator.path}`);
  const openai = plugin.extensions['com.openai'];
  assert.equal(openai.interface.displayName, APPS.photoAnimator.name);
  // Portal rules: a subtitle of at most 30 characters, and no prices in the listing.
  assert.ok(openai.interface.shortDescription.length <= 30);
  assert.doesNotMatch(JSON.stringify(openai.interface), /price|credit/i);
  assert.doesNotMatch(JSON.stringify(openai.review.test_cases), /credit|buy/i);
  assert.ok(plugin.keywords.length <= 25);
  const cases = openai.review.test_cases;
  assert.equal(cases.positive.length, 5);
  assert.equal(cases.negative.length, 3);
  for (const item of cases.positive) {
    for (const tool of item.tools_triggered.split(',').map((name) => name.trim())) assert.ok(APPS.photoAnimator.tools.includes(tool), tool);
  }
  // Reviewer logins go only into the OpenAI portal, never into the package.
  const text = JSON.stringify(plugin);
  assert.doesNotMatch(text, /test_credentials|reviewer_instructions|password/i);
  assert.doesNotMatch(text, /pricing|checkout|top.?up|upgrade/i);
});

test('the Photo Animator listing names no other AI model or platform', () => {
  const plugin = read('plugin.json');
  const listing = JSON.stringify({ description: plugin.description, keywords: plugin.keywords, interface: plugin.extensions['com.openai'].interface, notes: plugin.extensions['com.openai'].publication });
  assert.doesNotMatch(listing, /happywan|magi|kling|grok|seedance|veo|openai|chatgpt|gpt/i);
});

test('the Photo Animator listing uses an allowed category and mentions no cost', () => {
  const plugin = read('plugin.json');
  const ui = plugin.extensions['com.openai'].interface;
  // The categories OpenAI accepts (developers.openai.com/plugins/deploy/submission-errors, plugin_category_unknown).
  assert.ok(['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication',
    'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other'].includes(ui.category));
  assert.doesNotMatch(JSON.stringify({ description: plugin.description, ui, notes: plugin.extensions['com.openai'].publication }), /cost|price|pricing|credit|free|paid|pay|discount|subscription|plan\b|\$/i);
});
