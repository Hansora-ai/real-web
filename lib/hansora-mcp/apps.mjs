// Hansora's ChatGPT apps, all served by netlify/functions/hansora-mcp.mjs with the same login, credits,
// moderation and pricing. OpenAI lets each MCP address belong to one app, so every app has a path of its own.
// An app lists the tools and models it shows (null = all of them) and may reword a tool for its own job (text).
// 'main' is Hansora AI at /mcp: it shows everything exactly as before; test/hansora-mcp/fixtures/main-app-surface.json
// holds what ChatGPT sees from it and test/hansora-mcp/apps.test.mjs fails if any of it changes.
export const APPS = Object.freeze({
  main: Object.freeze({ id: 'main', path: '/mcp', name: 'Hansora AI', tools: null, models: null, text: null })
});

export const MAIN_APP = APPS.main;

function cleanPath(pathname) {
  return String(pathname || '').replace(/\/+$/, '') || '/';
}

// The app an MCP request is for, from the address it was sent to. Anything unknown is the main app.
export function appForUrl(url) {
  let pathname = '';
  try { pathname = new URL(String(url || '')).pathname; } catch { return MAIN_APP; }
  const path = cleanPath(pathname);
  return Object.values(APPS).find((app) => app.path === path) || MAIN_APP;
}

export function toolAllowed(app, name) {
  return !app.tools || app.tools.includes(name);
}

export function modelAllowed(app, modelId) {
  return !app.models || app.models.includes(String(modelId || ''));
}

// The tool definition an app shows: the main app's own object unchanged, or the app's wording on top of it.
export function toolConfigFor(app, name, config) {
  const own = app.text && app.text[name];
  return own ? { ...config, ...own } : config;
}

// The model a tool call asks for (model_id, or audio_tool_id for audio tools), when it is not in this app.
export function refusedModel(app, input) {
  if (!app.models || !input || typeof input !== 'object') return '';
  for (const field of ['model_id', 'audio_tool_id']) {
    if (input[field] != null && !modelAllowed(app, input[field])) return String(input[field]);
  }
  return '';
}
