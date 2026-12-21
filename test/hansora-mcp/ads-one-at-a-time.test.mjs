import assert from 'node:assert/strict';
import test from 'node:test';

// The database is reached through fetch in this test (set before the server modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { appSurface, openApp } = await import('./app-surface.mjs');
test('Hansora Ads starts one ad per step, so each ad gets its own card', async () => {
  const app = APPS.ads;
  const realFetch = globalThis.fetch;
  const sent = [];
  let latest = null; // the newest ChatGPT run the database returns
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    sent.push({ url: href, body: options.body ? JSON.parse(options.body) : null });
    if (href.startsWith('https://supabase.test/') && href.includes('/rest/v1/user_generations') && href.includes('order=created_at.desc&limit=1') && href.includes('like.*-mcp-*')) {
      const since = decodeURIComponent((href.match(/created_at=gte\.([^&]+)/) || [])[1] || '');
      const rows = latest && Date.parse(latest.created_at) >= Date.parse(since) ? [latest] : [];
      return new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (href.startsWith('https://supabase.test/rest/v1/profiles')) return new Response(JSON.stringify([{ credits: 1000 }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (href.startsWith('https://supabase.test/')) return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ submitted: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const starts = () => sent.filter(call => call.url.endsWith('/safe-run')).length;
  const opened = await openApp('https://hansora.co' + app.path);
  try {
    const ad = { model_id: 'magi-2', prompt: 'A coffee ad', duration: 6, resolution: '1080p', aspect_ratio: '9:16' };
    // First ad of the step: no recent run, so it starts.
    const first = await opened.call('create_generation', ad);
    assert.notEqual(first.isError, true, JSON.stringify(first));
    assert.equal(starts(), 1);
    // Second ad a few seconds later in the same step: not started; its card follows the first ad.
    latest = { id: 1, kind: 'video', prompt: 'A coffee ad', result_url: null, created_at: new Date(Date.now() - 5000).toISOString(), meta: { run_id: 'u-mcp-1-a', status: 'processing', model_id: 'magi-2' } };
    const held = JSON.parse((await opened.call('create_generation', { ...ad, prompt: 'Second ad' })).content[0].text);
    assert.equal(starts(), 1);
    assert.equal(held.ad_started, false);
    assert.equal(held.credits_used, 0);
    assert.equal(held.run_id, 'u-mcp-1-a');
    assert.match(held.next_step, /separate_ticket/);
    // Sent again alone with the ticket: starts, and the ticket is not passed to the runner.
    const again = await opened.call('create_generation', { ...ad, prompt: 'Second ad', separate_ticket: held.separate_ticket });
    assert.notEqual(again.isError, true, JSON.stringify(again));
    assert.equal(starts(), 2);
    assert.equal(JSON.stringify(sent.filter(call => call.url.endsWith('/safe-run')).at(-1).body).includes('separate_ticket'), false);
    // A ticket while another ad started after it: waits again with a new ticket.
    latest = { ...latest, created_at: new Date(Date.now() + 1000).toISOString(), meta: { ...latest.meta, run_id: 'u-mcp-2-b' } };
    const waited = JSON.parse((await opened.call('create_generation', { ...ad, prompt: 'Third ad', separate_ticket: held.separate_ticket })).content[0].text);
    assert.equal(waited.ad_started, false);
    assert.equal(waited.run_id, 'u-mcp-2-b');
    assert.equal(starts(), 2);
  } finally { await opened.close(); globalThis.fetch = realFetch; }
  // Hansora AI is unchanged: no ticket field.
  const main = await appSurface('https://hansora.co/mcp');
  assert.equal(JSON.stringify(main.tools.find(tool => tool.name === 'create_generation').inputSchema).includes('separate_ticket'), false);
});
