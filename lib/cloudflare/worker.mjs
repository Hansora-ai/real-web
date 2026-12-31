// Runs the existing Netlify functions (netlify/runtime-functions) on Cloudflare Workers, unchanged.
// Step 1 of the move: a trial. Production is still Netlify.
//
// Not handled yet, on purpose, so nothing looks as if it worked:
// - "-background" functions run for up to 15 minutes; a Worker gets 30 seconds after its answer. They need a queue.
// - Scheduled functions must not run here while Netlify runs them too (double refunds, double messages).
const PREFIX = '/.netlify/functions/';
const json = (status, error) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

// Functions read the visitor's address and country from Netlify's headers. What a visitor sends under these names is
// never trusted.
export function toNetlifyRequest(request) {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('x-nf-') || name === 'client-ip') headers.delete(name);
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
    return new Response(request.method === 'HEAD' ? null : NOT_FOUND, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}
const NOT_FOUND = '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page not found</title><body style="font:16px system-ui;text-align:center;padding:20vh 20px;background:#0b0c12;color:#fff"><h1>Page not found</h1><p><a style="color:#9b8cff" href="/">Back to Hansora</a></p>';

export function createWorker(functions, siteFiles) {
  const site = createSite(siteFiles);
  // Some functions also answer at their own address (the ChatGPT plugin at /mcp, for example).
  const byPath = new Map(Object.entries(functions).flatMap(([name, entry]) => (entry.paths || []).map((path) => [path, name])));
  return {
    async fetch(request, env, ctx) {
      const { pathname } = new URL(request.url);
      const own = byPath.get(pathname);
      if (!own && !pathname.startsWith(PREFIX)) return site(request, env);
      const name = own || pathname.slice(PREFIX.length).split('/')[0];
      const entry = Object.hasOwn(functions, name) ? functions[name] : null;
      if (!entry || entry.scheduled) return json(404, 'not_found');
      if (entry.background) return json(501, 'background_functions_not_moved_yet');
      const { default: handler } = await entry.load();
      const context = {
        waitUntil: (promise) => ctx.waitUntil(promise),
        geo: { country: { code: request.cf?.country || '' } },
        ip: request.headers.get('cf-connecting-ip') || '',
        requestId: request.headers.get('cf-ray') || '',
      };
      const response = await handler(toNetlifyRequest(request), context);
      return response || new Response(null, { status: 204 });
    },
  };
}
