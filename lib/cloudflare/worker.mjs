// Runs the existing Netlify functions (netlify/runtime-functions) on Cloudflare Workers, unchanged.
// A trial: production is still Netlify, so timers run here only when TIMERS says so (double refunds, double messages).
// TIMERS: nothing = none, "all" = every timer, or the names that may run, separated by commas.
//
// "-background" functions run as jobs (objects.mjs). Steps that need ffmpeg or sharp run in a container (heavy-tasks.mjs).
import { askContainer } from './objects.mjs';

const PREFIX = '/.netlify/functions/';
const json = (status, error) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

// Functions read the visitor's address and country from Netlify's headers. What a visitor sends under these names is
// never trusted.
export function toNetlifyRequest(request) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('x-nf-') || name === 'client-ip' || name === 'x-timer') headers.delete(name);
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (ip) { headers.set('x-nf-client-connection-ip', ip); headers.set('x-forwarded-for', ip); }
  headers.set('x-nf-request-id', request.headers.get('cf-ray') || crypto.randomUUID());
  const country = request.cf?.country || '';
  if (country) headers.set('x-nf-geo', btoa(JSON.stringify({ country: { code: country } })));
  return new Request(request, { headers });
}

// Addresses no file has. Like Netlify: another spelling (/Termsofuse, /models/) goes to the real page, capital letters in
// a file's name do not matter, and /media/ passes on finished videos, pictures and audio from storage.
const plain = (path) => path.toLowerCase().replace(/\.html$/, '').replace(/(^|\/)index$/, '$1').replace(/\/+$/, '');
export function createSite({ pages = [], files = [], media = {} } = {}) {
  const pageBy = new Map(pages.map((path) => [plain(path), path]));
  const fileBy = new Map(files.map((path) => [path.toLowerCase(), path]));
  return async (request, env) => {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, 'method_not_allowed');
    const storage = Object.keys(media).find((prefix) => url.pathname.startsWith(prefix));
    if (storage) {
      const headers = new Headers();
      for (const name of ['range', 'if-range', 'if-none-match', 'if-modified-since', 'accept']) if (request.headers.has(name)) headers.set(name, request.headers.get(name));
      return fetch(media[storage] + url.pathname.slice(storage.length) + url.search, { method: request.method, headers });
    }
    const editor = url.pathname.match(/^\/video-edit(_ru|_arm)?(?:\.html)?\/?$/i); // Same as the phone menu's edge function.
    if (editor) return new Response(null, { status: 302, headers: { location: `/henshin${(editor[1] || '').toLowerCase()}.html?mode=edit`, 'cache-control': 'no-store' } });
    const page = pageBy.get(plain(url.pathname));
    if (page && page !== url.pathname) return new Response(null, { status: 301, headers: { location: page + url.search } });
    let file; try { file = fileBy.get(decodeURIComponent(url.pathname).toLowerCase()); } catch { /* broken address */ }
    if (file && env.ASSETS) return env.ASSETS.fetch(new Request(new URL(encodeURI(file), url), request));
    const packed = fileBy.get(`${url.pathname}.br`.toLowerCase());
    if (packed && env.ASSETS) return unpacked(await env.ASSETS.fetch(new Request(new URL(encodeURI(packed), url), request)), url.pathname);
    return new Response(request.method === 'HEAD' ? null : NOT_FOUND, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}
// A file too big for Cloudflare is stored compressed (name.br). The browser unpacks it by itself.
function unpacked(stored, path) {
  const headers = new Headers(stored.headers);
  headers.delete('content-length');
  headers.set('content-type', path.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
  if (stored.status === 200) headers.set('content-encoding', 'br');
  return new Response(stored.body, { status: stored.status, headers, encodeBody: 'manual' });
}
const NOT_FOUND = '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page not found</title><body style="font:16px system-ui;text-align:center;padding:20vh 20px;background:#0b0c12;color:#fff"><h1>Page not found</h1><p><a style="color:#9b8cff" href="/">Back to Hansora</a></p>';

// Runs one function here and now. `waitUntil` keeps work going after the answer.
async function run(entry, request, waitUntil) {
  const { default: handler } = await entry.load();
  const context = {
    waitUntil,
    geo: { country: { code: request.cf?.country || '' } },
    ip: request.headers.get('x-nf-client-connection-ip') || '',
    requestId: request.headers.get('x-nf-request-id') || '',
  };
  return await handler(request, context) || new Response(null, { status: 204 });
}

// The five cron fields, in UTC: minute, hour, day, month, weekday. Only what our timers use: *, */5, 7 and lists.
export function isDue(schedule, time) {
  const fields = schedule.trim().split(/\s+/);
  if (fields.length !== 5 || fields.some((field) => !/^(\*(\/\d+)?|\d+(,\d+)*)$/.test(field))) throw new Error(`Unknown timer: ${schedule}`);
  const date = new Date(time);
  const now = [date.getUTCMinutes(), date.getUTCHours(), date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCDay()];
  return fields.every((field, index) => field.startsWith('*') ? now[index] % Number(field.slice(2) || 1) === 0 : field.split(',').map(Number).includes(now[index]));
}

export function createWorker(functions, siteFiles) {
  const site = createSite(siteFiles);
  // Some functions also answer at their own address (the ChatGPT plugin at /mcp, for example).
  const byPath = new Map(Object.entries(functions).flatMap(([name, entry]) => (entry.paths || []).map((path) => [path, name])));
  const named = (pathname) => byPath.get(pathname) || (pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length).split('/')[0] : '');
  return {
    async fetch(request, env, ctx) {
      connect(env);
      const url = new URL(request.url);
      if (url.hostname.startsWith('www.')) { // Like on Netlify: www goes to the site's main address.
        url.hostname = url.hostname.slice(4);
        return new Response(null, { status: request.method === 'GET' || request.method === 'HEAD' ? 301 : 308, headers: { location: url.href } });
      }
      const { pathname } = url;
      const name = named(pathname);
      if (!name) return pathname.startsWith(PREFIX) ? json(404, 'not_found') : site(request, env);
      const entry = Object.hasOwn(functions, name) ? functions[name] : null;
      if (!entry || entry.schedule) return json(404, 'not_found');
      const asked = toNetlifyRequest(request);
      if (entry.heavy) return globalThis.hansoraHeavy(asked);
      if (entry.background) return env.JOBS.get(env.JOBS.newUniqueId()).fetch(asked);
      return run(entry, asked, (promise) => ctx.waitUntil(promise));
    },
    // Cloudflare calls this every minute. Each timer that is due runs on its own, like on Netlify.
    async scheduled({ scheduledTime }, env) {
      connect(env);
      const on = String(env.TIMERS || '').split(',').map((name) => name.trim());
      const names = Object.keys(functions).filter((name) => functions[name].schedule && (on.includes('all') || on.includes(name)) && isDue(functions[name].schedule, scheduledTime));
      const results = await Promise.allSettled(names.map((name) => env.JOBS.getByName(`timer-${name}`).fetch(new Request(`${env.URL}${PREFIX}${name}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-nf-event': 'schedule', 'x-timer': '1' },
        body: JSON.stringify({ next_run: new Date(scheduledTime + 60_000).toISOString() }),
      }))));
      results.forEach((result, index) => { if (result.status === 'rejected') console.error('timer did not start', names[index], result.reason?.message); });
    },
    // Called by a background job; finished only when the work the function left running is finished too.
    async runJob(request, env) {
      connect(env);
      const waiting = [], name = named(new URL(request.url).pathname), started = Date.now();
      const answer = await run(functions[name], request, (promise) => { waiting.push(promise); });
      await Promise.allSettled(waiting);
      // One line for every timer run, and for every job that answered with an error: otherwise nobody would see it.
      if (answer.status >= 400) console.error('failed', name, answer.status, (await answer.text()).slice(0, 300));
      else if (functions[name].schedule) console.log('timer', name, answer.status, `${Date.now() - started} ms`);
    },
  };
}

const nativeFetch = globalThis.fetch;
let connected;
function connect(env) {
  if (connected === env) return;
  connected = env;
  if (env.HEAVY) globalThis.hansoraHeavy = askContainer(env.HEAVY, Number(env.CONTAINERS || 1));
  // Functions start each other through the site's own address. Cloudflare does not let a Worker fetch itself, so those
  // calls go through a direct connection.
  if (env.SELF && env.URL) globalThis.fetch = (input, init) => {
    const url = String(input?.url || input);
    return url.startsWith(`${env.URL}/`) ? env.SELF.fetch(new Request(input, init)) : nativeFetch(input, init);
  };
}
