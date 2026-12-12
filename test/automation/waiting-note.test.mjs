import test from 'node:test';
import assert from 'node:assert/strict';
import { sendWaitingNote, waitingNoteText, waitsForTeam } from '../../lib/automation/waiting-note.mjs';

const waiting = { id: 'c1', ai_enabled: false, status: 'needs_attention' };
const deps = (last, inserted = { id: 'm1' }) => {
  const calls = { inserts: [], updates: [] };
  return { calls, deps: {
    first: async path => path.includes('automation_messages') ? last : { primary_language: 'hy' },
    serviceInsert: async (table, value) => { calls.inserts.push(value); return inserted; },
    serviceUpdate: async (table, query, value) => { calls.updates.push(value); }
  } };
};

test('a chat waiting for the team gets one short note in the employee language', async () => {
  const { calls, deps: d } = deps({ id: 'ai-handoff', sender_type: 'ai', metadata: {} });
  const sent = [];
  assert.equal(await sendWaitingNote({ businessId: 'b', conversation: waiting, settings: {}, provider: 'telegram', send: async text => sent.push(text), deps: d }), true);
  assert.equal(sent[0], waitingNoteText('hy'));
  assert.equal(calls.inserts[0].idempotency_key, 'waiting-note:c1:ai-handoff');
  assert.equal(calls.inserts[0].billable, false);
  assert.equal(calls.updates[0].status, 'sent');
});

test('no second note, and none when the team is already writing or the AI is on', async () => {
  const send = async () => { throw new Error('must not send'); };
  assert.equal(await sendWaitingNote({ businessId: 'b', conversation: waiting, settings: {}, provider: 'x', send, deps: deps({ id: 'n', sender_type: 'system', metadata: { waiting_note: true } }).deps }), false);
  assert.equal(await sendWaitingNote({ businessId: 'b', conversation: waiting, settings: {}, provider: 'x', send, deps: deps({ id: 'h', sender_type: 'human', metadata: {} }).deps }), false);
  assert.equal(waitsForTeam({ ai_enabled: true, status: 'open' }), false);
  assert.equal(waitsForTeam({ ai_enabled: false, status: 'human_handling' }), false);
  assert.equal(waitsForTeam(waiting, { automatic_replies: false }), false);
  assert.equal(waitingNoteText('xx'), waitingNoteText('en'));
});

test('the waiting note follows the chat language, not only the business language', async () => {
  const { noteLanguage } = await import('../../lib/automation/waiting-note.mjs');
  assert.equal(noteLanguage('Thank you for reaching out! I have passed your proposal to our team.', 'hy'), 'en');
  assert.equal(noteLanguage('Շնորհակալություն, փոխանցել եմ թիմին', 'en'), 'hy');
  assert.equal(noteLanguage('Спасибо, передал команде', 'hy'), 'ru');
  assert.equal(noteLanguage('Gracias, lo pasé al equipo', 'es'), 'es');
  assert.equal(noteLanguage('', 'hy'), 'hy');
  const sent = [];
  const deps = { first: async path => path.includes('sender_type=eq.ai') ? { content: 'I have passed your proposal along to our team.' } : path.includes('automation_messages') ? null : { primary_language: 'hy' }, serviceInsert: async () => ({ id: 'n1' }), serviceUpdate: async () => ({}) };
  await sendWaitingNote({ businessId: 'b', conversation: { id: 'c', ai_enabled: false, status: 'open' }, settings: {}, provider: 'telegram', send: async text => sent.push(text), deps });
  assert.equal(sent[0], waitingNoteText('en'));
});

test('no waiting note for a message in the same burst as the AI hand-over', async () => {
  const sent = [];
  const deps = (at) => ({ first: async path => path.includes('sender_type=eq.ai') ? { content: 'Passed to the team.' } : path.includes('automation_messages') ? { id: 'm1', sender_type: 'ai', metadata: {}, occurred_at: at } : { primary_language: 'en' }, serviceInsert: async () => ({ id: 'n1' }), serviceUpdate: async () => ({}) });
  const conversation = { id: 'c', ai_enabled: false, status: 'open' };
  assert.equal(await sendWaitingNote({ businessId: 'b', conversation, settings: {}, provider: 'telegram', send: async text => sent.push(text), deps: deps(new Date(Date.now() - 4000).toISOString()) }), false);
  assert.equal(await sendWaitingNote({ businessId: 'b', conversation, settings: {}, provider: 'telegram', send: async text => sent.push(text), deps: deps(new Date(Date.now() - 10 * 60000).toISOString()) }), true);
  assert.equal(sent.length, 1);
});
