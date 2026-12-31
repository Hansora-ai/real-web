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

export function createWorker(functions) {
  // Some functions also answer at their own address (the ChatGPT plugin at /mcp, for example).
  const byPath = new Map(Object.entries(functions).flatMap(([name, entry]) => (entry.paths || []).map((path) => [path, name])));
  return {
    async fetch(request, env, ctx) {
      const { pathname } = new URL(request.url);
      const own = byPath.get(pathname);
      if (!own && !pathname.startsWith(PREFIX)) return env.ASSETS ? env.ASSETS.fetch(request) : json(404, 'not_found');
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
