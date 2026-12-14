// Talks to one Hansora MCP app in memory: what ChatGPT sees from it (server info, tools, resources) and tool calls.
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createHansoraServer } from '../../netlify/functions/hansora-mcp.mjs';

export async function openApp(url = 'https://hansora.co/mcp', app = undefined) {
  const ctx = { authInfo: { token: 'test', extra: { userId: 'test-user' } }, requestInfo: { url } };
  const server = app ? createHansoraServer(ctx, app) : createHansoraServer(ctx);
  const [client, transport] = InMemoryTransport.createLinkedPair();
  const waiters = new Map();
  let nextId = 1;
  client.onmessage = (message) => { const done = waiters.get(message.id); if (done) { waiters.delete(message.id); done(message); } };
  await client.start();
  await server.connect(transport);
  const ask = async (method, params = {}) => {
    const id = nextId++;
    const reply = new Promise((resolve) => waiters.set(id, resolve));
    await client.send({ jsonrpc: '2.0', id, method, params });
    return reply;
  };
  const init = await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } });
  await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  return {
    async surface() {
      const tools = await ask('tools/list');
      const resources = await ask('resources/list');
      return { serverInfo: init.result.serverInfo, capabilities: init.result.capabilities, instructions: init.result.instructions ?? null, tools: tools.result.tools, resources: resources.result.resources };
    },
    call: async (name, args) => (await ask('tools/call', { name, arguments: args })).result,
    close: () => server.close()
  };
}

export async function appSurface(url, app) {
  const opened = await openApp(url, app);
  try { return await opened.surface(); } finally { await opened.close(); }
}
