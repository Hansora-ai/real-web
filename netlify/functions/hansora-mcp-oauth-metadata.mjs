const SUPABASE_AUTH_ISSUER = 'https://qmaealblegvcwodlmeht.supabase.co/auth/v1';
const RESOURCE = 'https://hansora.co/mcp';
// Hansora's other ChatGPT apps on the same login (lib/hansora-mcp/apps.mjs): each address has its own resource.
const APP_RESOURCES = {
  '/.well-known/oauth-protected-resource/music/app/mcp': { resource: 'https://hansora.co/music/app/mcp', name: 'Hansora Music & Sounds MCP' },
  '/.well-known/oauth-protected-resource/music/mcp': { resource: 'https://hansora.co/music/mcp', name: 'Hansora Music & Sounds MCP' },
  '/.well-known/oauth-protected-resource/audio/app/mcp': { resource: 'https://hansora.co/audio/app/mcp', name: 'Hansora Audio MCP' },
  '/.well-known/oauth-protected-resource/audio/mcp': { resource: 'https://hansora.co/audio/mcp', name: 'Hansora Audio MCP' },
  '/.well-known/oauth-protected-resource/photo-animator/app/mcp': { resource: 'https://hansora.co/photo-animator/app/mcp', name: 'Hansora Photo Animator MCP' },
  '/.well-known/oauth-protected-resource/photo-animator/mcp': { resource: 'https://hansora.co/photo-animator/mcp', name: 'Hansora Photo Animator MCP' },
  '/.well-known/oauth-protected-resource/ads/app/mcp': { resource: 'https://hansora.co/ads/app/mcp', name: 'Hansora Ads MCP' },
  '/.well-known/oauth-protected-resource/ads/mcp': { resource: 'https://hansora.co/ads/mcp', name: 'Hansora Ads MCP' },
  '/.well-known/oauth-protected-resource/upscaler/app/mcp': { resource: 'https://hansora.co/upscaler/app/mcp', name: 'Hansora Upscaler MCP' },
  '/.well-known/oauth-protected-resource/upscaler/mcp': { resource: 'https://hansora.co/upscaler/mcp', name: 'Hansora Upscaler MCP' },
  '/.well-known/oauth-protected-resource/ugc/app/mcp': { resource: 'https://hansora.co/ugc/app/mcp', name: 'Hansora UGC Avatar MCP' },
  '/.well-known/oauth-protected-resource/ugc/mcp': { resource: 'https://hansora.co/ugc/mcp', name: 'Hansora UGC Avatar MCP' },
  '/.well-known/oauth-protected-resource/video-editor/app/mcp': { resource: 'https://hansora.co/video-editor/app/mcp', name: 'Hansora Video Editor MCP' },
  '/.well-known/oauth-protected-resource/video-editor/mcp': { resource: 'https://hansora.co/video-editor/mcp', name: 'Hansora Video Editor MCP' },
  '/.well-known/oauth-protected-resource/photo-to-3d/app/mcp': { resource: 'https://hansora.co/photo-to-3d/app/mcp', name: 'Hansora Photo to 3D MCP' },
  '/.well-known/oauth-protected-resource/photo-to-3d/mcp': { resource: 'https://hansora.co/photo-to-3d/mcp', name: 'Hansora Photo to 3D MCP' },
  '/.well-known/oauth-protected-resource/photo-to-3d/claude/mcp': { resource: 'https://hansora.co/photo-to-3d/claude/mcp', name: 'Hansora Photo to 3D MCP' },
  '/.well-known/oauth-protected-resource/background-changer/app/mcp': { resource: 'https://hansora.co/background-changer/app/mcp', name: 'Hansora Background Changer MCP' },
  '/.well-known/oauth-protected-resource/background-changer/mcp': { resource: 'https://hansora.co/background-changer/mcp', name: 'Hansora Background Changer MCP' }
};

export default async function oauthMetadata(request) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' } });
  }
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, OPTIONS' } });
  const app = APP_RESOURCES[new URL(request.url).pathname.replace(/\/+$/, '')];
  return Response.json({
    resource: app ? app.resource : RESOURCE,
    authorization_servers: [SUPABASE_AUTH_ISSUER],
    scopes_supported: ['email', 'profile'],
    bearer_methods_supported: ['header'],
    resource_name: app ? app.name : 'Hansora AI MCP',
    resource_documentation: 'https://hansora.co/mcp-setup.html'
  }, { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' } });
}

export const config = {
  path: ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/music/app/mcp', '/.well-known/oauth-protected-resource/music/mcp', '/.well-known/oauth-protected-resource/audio/app/mcp', '/.well-known/oauth-protected-resource/audio/mcp', '/.well-known/oauth-protected-resource/photo-animator/app/mcp', '/.well-known/oauth-protected-resource/photo-animator/mcp', '/.well-known/oauth-protected-resource/ads/app/mcp', '/.well-known/oauth-protected-resource/ads/mcp', '/.well-known/oauth-protected-resource/upscaler/app/mcp', '/.well-known/oauth-protected-resource/upscaler/mcp', '/.well-known/oauth-protected-resource/ugc/app/mcp', '/.well-known/oauth-protected-resource/ugc/mcp', '/.well-known/oauth-protected-resource/video-editor/app/mcp', '/.well-known/oauth-protected-resource/video-editor/mcp', '/.well-known/oauth-protected-resource/photo-to-3d/app/mcp', '/.well-known/oauth-protected-resource/photo-to-3d/mcp', '/.well-known/oauth-protected-resource/photo-to-3d/claude/mcp', '/.well-known/oauth-protected-resource/background-changer/app/mcp', '/.well-known/oauth-protected-resource/background-changer/mcp']
};
