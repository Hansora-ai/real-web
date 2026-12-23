// Guard for new features: Creem (merchant of record) requires every image/video generation or edit to pass its
// Moderation API before it runs. Any server function that charges credits must therefore be either
//   - a run-* generator (wrapped automatically at build time, see scripts/build-netlify-functions.mjs), or
//   - call moderateGeneration() from lib/content-safety/creem-moderation.mjs before charging, or
//   - be listed below with the reason it is not an image/video generation.
// If this test fails for a new feature that makes or edits images or video, add moderateGeneration() to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isModeratedGenerator } from '../../lib/content-safety/creem-moderation.mjs';

const dir = fileURLToPath(new URL('../../netlify/functions/', import.meta.url));
const NOT_IMAGE_OR_VIDEO = {
  'caption-studio-token': 'speech-to-text subtitles, no AI image or video',
  'audio-eleven-background': 'audio worker (speech, speech to text); charges the rest of a long transcription, no image or video',
  'automation-phone-line': 'phone numbers for Hansora Automation',
  'automation-test-chat': 'text chat test for Hansora Automation',
  'hansora-mcp': 'ChatGPT plugin; its generations go through safe-run to run-* generators',
  'lifecycle-emails': 'gives promotional credits, generates nothing',
  'unifically-grok-check': 'status check that refunds failed generations',
  'video-kie-callback': 'provider callback that refunds failed generations',
  'creem-credits-sync': 'debits Creem credit wallets with moderation IDs already recorded; generates nothing',
};
const CHARGES = /debit|chargeCredits|deduct|charge_credits|hansora_charge/;
// Phone-app-only tools paid with credits bought in the app (Apple / Google Play), never with Creem-sold credits.
// They use OpenAI moderation instead of Creem (owner's decision, see CLAUDE.md) and must not be named run-*.
const APP_ONLY_OPENAI = {
  'app-lipsync': 'Lipsync Avatar in the phone app, only with credits bought in the app',
  'app-kid-cartoon': 'Kid Cartoon in the phone app, only with credits bought in the app',
};

test('app-only tools check content with OpenAI (fail closed) and are not run-* functions', async () => {
  for (const name of Object.keys(APP_ONLY_OPENAI)) {
    assert.equal(isModeratedGenerator(name), false, name);
    const source = await readFile(dir + name + '.mjs', 'utf8');
    assert.match(source, /moderateFreeGeneration/, name);
    assert.match(source, /app_purchase_required/, name);
  }
});

test('every function that charges credits is moderated by Creem or is not an image/video generation', async () => {
  const missing = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:mjs|cjs|js)$/.test(entry.name)) continue;
    const name = entry.name.replace(/\.(?:mjs|cjs|js)$/, '');
    if (isModeratedGenerator(name) || name.startsWith('run-') || name.startsWith('automation-') && name.endsWith('-process-background') || name.includes('comment-process-background')) continue;
    const source = await readFile(dir + entry.name, 'utf8');
    if (!CHARGES.test(source)) continue;
    if (source.includes('moderateGeneration(') || NOT_IMAGE_OR_VIDEO[name] || APP_ONLY_OPENAI[name]) continue;
    missing.push(name);
  }
  assert.deepEqual(missing, [], `These functions charge credits without the Creem Moderation API: ${missing.join(', ')}`);
});
