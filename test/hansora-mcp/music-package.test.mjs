import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APPS } from '../../lib/hansora-mcp/apps.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../../chatgpt-app/hansora-music/${name}`, import.meta.url), 'utf8'));

test('the Hansora Music & Sounds package points to its own address and matches its tools', () => {
  const plugin = read('plugin.json');
  const servers = Object.values(read('mcp.json').mcpServers);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].url, `https://hansora.co${APPS.music.path}`);
  const openai = plugin.extensions['com.openai'];
  assert.equal(openai.interface.displayName, APPS.music.name);
  assert.ok(plugin.keywords.length <= 25);
  const cases = openai.review.test_cases;
  assert.equal(cases.positive.length, 5);
  assert.equal(cases.negative.length, 3);
  for (const item of cases.positive) {
    for (const tool of item.tools_triggered.split(',').map((name) => name.trim())) assert.ok(APPS.music.tools.includes(tool), tool);
  }
  // Reviewer logins go only into the OpenAI portal, never into the package.
  const text = JSON.stringify(plugin);
  assert.doesNotMatch(text, /test_credentials|reviewer_instructions|password/i);
  assert.doesNotMatch(text, /pricing|checkout|top.?up|upgrade/i);
  // No provider names, and the review tries never mention credits or buying.
  assert.doesNotMatch(text, /suno|elevenlabs/i);
  assert.doesNotMatch(JSON.stringify(cases), /credit|buy|purchase/i);
  assert.ok(openai.interface.shortDescription.length <= 30);
  assert.ok(cases.positive.filter((item) => item.tools_triggered.includes('make_production')).length >= 4, 'the finished-piece workflow is what reviewers try');
});
