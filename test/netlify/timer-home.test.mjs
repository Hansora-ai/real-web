import assert from 'node:assert/strict';
import test from 'node:test';
import { timerAtHome } from '../../lib/netlify/timer-home.mjs';
import { buildFunctions } from '../../scripts/build-netlify-functions.mjs';

test('a timer does its work only where TIMERS is set (Cloudflare), never on Netlify', async () => {
  let runs = 0;
  const handler = async (request) => { runs += 1; return new Response(request); };
  assert.equal((await (await timerAtHome(handler, {})('x')).json()).skipped, 'timers_run_on_cloudflare');
  assert.equal(runs, 0);
  assert.equal(await (await timerAtHome(handler, { TIMERS: 'all' })('x')).text(), 'x');
  assert.equal(runs, 1);
});

test('all 22 timers are wrapped, and nothing else', async () => {
  const entries = await buildFunctions();
  const wrapped = entries.filter(({ content }) => content.includes('timerAtHome(')).map(({ name }) => name);
  assert.equal(wrapped.length, 22);
  for (const name of ['reapi-sweep', 'dispatch-unlimited-queue', 'automation-flow-jobs', 'hf-sweeper-cron', 'lifecycle-emails', 'creem-credits-sync']) assert.ok(wrapped.includes(name), name);
  for (const { name, content } of entries) if (/export const config = .*\bschedule\s*:/.test(content)) assert.ok(wrapped.includes(name), name);
});
