import assert from 'node:assert/strict';
import test from 'node:test';
import { buildConversationContext, chatLanguage } from '../../lib/automation/history.mjs';
import { mediaFallback, mediaMessage } from '../../lib/automation/media.mjs';

// The real case: an Armenian chat typed in Latin letters, screenshots of an English page, and an earlier English slip.
const HISTORY = [
  'Customer: Barev dzes', 'Assistant: Բարև Ձեզ։ Ինչպե՞ս կարող եմ օգնել։',
  'Customer: 📷 Photo — The image shows an app icon.\n- **App Icon:** a letter H', "Assistant: That's the Hansora app!",
].join('\n');
const photo = (caption = '') => mediaMessage({ source: 'image', media: { kind: 'image', description: 'A screenshot: "Create your account".' }, caption });
const context = (note, history = HISTORY) => buildConversationContext({ intro: ['Continue.', note], memory: { history, saved: '' }, after: ['Live facts.'] });

test('a photo without words keeps the language of the chat, even after an earlier English slip', () => {
  assert.equal(chatLanguage(HISTORY), 'hy');
  assert.match(context(photo().note), /This chat is in Armenian: reply in Armenian\.$/);
  assert.match(context(photo().note, 'Customer: Привет\nAssistant: Здравствуйте!'), /reply in Russian\.$/);
  assert.match(context(mediaFallback({ source: 'share', kind: 'video' }).note), /reply in Armenian\.$/);
});

test('the AI never gets invented English words as the customer\'s message', () => {
  for (const text of [photo().aiText, mediaFallback({ kind: 'video' }).aiText, mediaFallback({ source: 'share' }).aiText]) assert.match(text, /^\[.*sent without words\]$/);
});

test('an English chat stays English, a changed language is followed, and a first photo uses the main language', () => {
  assert.equal(chatLanguage('Customer: Hello\nAssistant: Hi! How can I help?'), '');
  assert.equal(chatLanguage(`${HISTORY}\nCustomer: In English please\nAssistant: Of course!`), '');
  assert.match(context(photo().note, 'Customer: Hello\nAssistant: Hi!'), /own typed messages above/);
  assert.match(context(photo().note, ''), /not typed anything yet, reply in the business's main language\.$/);
});

test('a message with words is not touched', () => {
  assert.equal(photo('Sa inch e').aiText, 'Sa inch e');
  assert.match(context(photo('Sa inch e').note), /Live facts\.$/);
  assert.match(context(''), /Live facts\.$/);
});
