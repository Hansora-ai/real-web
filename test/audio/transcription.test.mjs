import assert from 'node:assert/strict';
import test from 'node:test';
import pricing from '../../public/transcription-pricing.js';

const { transcriptText, transcriptSeconds } = await import('../../netlify/functions/audio-eleven-background.mjs');

test('speech to text costs 1.2 shown credits per started minute (40% margin), at least one minute', () => {
  assert.deepEqual(pricing.quote({ duration: 30 }), { internalCredits: 0.12, displayedCredits: 1.2, minutes: 1 });
  assert.equal(pricing.quote({ duration: 61 }).displayedCredits, 2.4);
  assert.equal(pricing.quote({ duration: 600 }).displayedCredits, 12);
  assert.equal(pricing.quote({}).displayedCredits, 1.2);
  // ElevenLabs Scribe costs at most $0.40/hour; one shown credit sells for about $0.01.
  const costPerMinute = 0.40 / 60;
  const pricePerMinute = pricing.quote({ duration: 60 }).displayedCredits * 0.01;
  assert.ok((pricePerMinute - costPerMinute) / pricePerMinute >= 0.4);
});

test('one speaker gives the plain text; several speakers get "Speaker N:" lines', () => {
  assert.equal(transcriptText({ text: ' Hello there. ', words: [{ text: 'Hello', type: 'word', speaker_id: 'speaker_0', end: 0.5 }] }), 'Hello there.');
  const words = [
    { text: 'Hi', type: 'word', speaker_id: 'a', end: 0.4 }, { text: ' ', type: 'spacing', speaker_id: 'a' }, { text: 'Anna.', type: 'word', speaker_id: 'a', end: 0.9 },
    { text: ' ', type: 'spacing', speaker_id: 'a' }, { text: '(laughs)', type: 'audio_event', speaker_id: 'b', end: 1.2 },
    { text: 'Hello!', type: 'word', speaker_id: 'b', end: 2.5 },
    { text: 'Bye.', type: 'word', speaker_id: 'a', end: 74.2 }
  ];
  assert.equal(transcriptText({ text: 'x', words }), 'Speaker 1: Hi Anna.\n\nSpeaker 2: Hello!\n\nSpeaker 1: Bye.');
  assert.equal(transcriptSeconds({ words }), 74.2);
  assert.equal(transcriptSeconds({}), 0);
});
