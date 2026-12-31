// Compares every function's answers in Cloudflare's real runtime (workerd, run locally) with the same code in Node.
// Nobody is signed in, there are no real keys, and nothing can reach the internet: every outside request gets a fake answer.
//   npm i --no-save miniflare@4 && node scripts/build-cloudflare-worker.mjs && node scripts/cloudflare-parity.mjs
import { readdirSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

const dist = fileURLToPath(new URL('../cloudflare/generated/dist/', import.meta.url));
const env = { SUPABASE_URL: 'https://supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_ANON_KEY: 'k', SUPABASE_BUCKET: 'media', URL: 'https://hansora.co' };
for (const key of Object.keys(process.env)) if (/KEY|TOKEN|SECRET|SUPABASE/.test(key)) delete process.env[key];
Object.assign(process.env, env);
const fake = async (request) => (new URL(request.url).pathname.includes('/auth/') ? Response.json({ message: 'no' }, { status: 401 }) : Response.json([]));
const files = readdirSync(dist).filter((name) => name.endsWith('.mjs')).sort((a) => (a === 'worker.mjs' ? -1 : 1));
const mf = new Miniflare({ modules: files.map((name) => ({ type: 'ESModule', path: dist + name })), modulesRoot: dist, compatibilityDate: '2026-06-01', compatibilityFlags: ['nodejs_compat'], bindings: env, outboundService: fake, cf: { country: 'AM' } });
await mf.ready;
globalThis.fetch = (input, init) => fake(new Request(input, init));
for (const module of [http, https]) module.request = module.get = () => { throw new Error('blocked'); };
const { functions } = await import(`${dist}worker.mjs`);
const clean = (text) => text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'T').replace(/\d{13}/g, 'N');
const limited = (promise) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, 9000, { status: 'timeout', text: async () => '' }))]);
const answer = async (run) => { try { const r = await limited(run()); return `${r.status} ${clean(await r.text())}`; } catch (error) { return `error ${error.message}`; } };
const names = Object.keys(functions).filter((name) => !functions[name].background && !functions[name].scheduled);
const { log } = console;
console.log = console.warn = console.error = () => {};
let same = 0;
const different = [];
for (let i = 0; i < names.length; i += 12) await Promise.all(names.slice(i, i + 12).map(async (name) => {
  for (const [method, body] of [['GET'], ['OPTIONS'], ['POST', '{}']]) {
    const url = `https://hansora.co/.netlify/functions/${name}`;
    const init = { method, body, redirect: 'manual', headers: { 'content-type': 'application/json', origin: 'https://hansora.co' } };
    const node = await answer(async () => (await functions[name].load()).default(new Request(url, init), { waitUntil() {}, geo: { country: { code: 'AM' } } }));
    const cloudflare = await answer(() => mf.dispatchFetch(url, init));
    if (node === cloudflare) same += 1; else different.push(`${name} ${method}\n    Node:       ${node.slice(0, 160)}\n    Cloudflare: ${cloudflare.slice(0, 160)}`);
  }
}));
log(`${names.length} functions, ${same + different.length} checks: ${same} the same, ${different.length} different\n${different.join('\n')}`);
process.exit(0);
