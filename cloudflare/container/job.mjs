// One job in its own process (server.mjs): a single ffmpeg/sharp step, or one of HEAVY_FUNCTIONS from start to end.
import { decode, encode, HEAVY_FUNCTIONS, packError, runTask } from '../../lib/cloudflare/heavy-tasks.mjs';

const root = new URL('../../', import.meta.url);
const finish = (message) => process.send(message, () => process.exit(0));

process.once('message', async (message) => {
  if (message.task) {
    try { finish({ text: encode(await runTask((file) => import(new URL(file, root)), decode(message.task))) }); } catch (error) { finish({ text: encode({ error: packError(error) }) }); }
    return;
  }
  const waiting = [];
  try {
    if (!HEAVY_FUNCTIONS.includes(message.name)) throw new Error('Unknown function.');
    const { default: handler } = await import(new URL(`netlify/runtime-functions/${message.name}.mjs`, root));
    const headers = new Headers(message.headers);
    const request = new Request(message.url, { method: message.method, headers, ...(message.body.length ? { body: message.body } : {}) });
    const context = { waitUntil: (promise) => { waiting.push(promise); }, geo: { country: { code: '' } }, ip: headers.get('x-nf-client-connection-ip') || '', requestId: headers.get('x-nf-request-id') || '' };
    const response = await handler(request, context) || new Response(null, { status: 204 });
    const answer = { status: response.status, headers: [...response.headers].flat(), body: Buffer.from(await response.arrayBuffer()) };
    if (message.background) await Promise.allSettled(waiting);
    process.send(answer, async () => { await Promise.allSettled(waiting); process.exit(0); });
  } catch (error) { finish({ failed: String(error?.stack || error) }); }
});
