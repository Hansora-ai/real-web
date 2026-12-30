import assert from 'node:assert/strict';
import test from 'node:test';
import hansoraMcp from '../../netlify/functions/hansora-mcp.mjs';
import oauthMetadata, { config } from '../../netlify/functions/hansora-mcp-oauth-metadata.mjs';

test('OAuth discovery supports the root fallback and the MCP-specific URL', async () => {
  assert.deepEqual(config.path, [
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-protected-resource',
    // Hansora Music & Sounds (test/hansora-mcp/apps.test.mjs checks its answers).
    '/.well-known/oauth-protected-resource/music/app/mcp',
    '/.well-known/oauth-protected-resource/music/mcp',
    '/.well-known/oauth-protected-resource/audio/app/mcp',
    '/.well-known/oauth-protected-resource/audio/mcp',
    '/.well-known/oauth-protected-resource/photo-animator/app/mcp',
    '/.well-known/oauth-protected-resource/photo-animator/mcp',
    '/.well-known/oauth-protected-resource/ads/app/mcp',
    '/.well-known/oauth-protected-resource/ads/mcp',
    '/.well-known/oauth-protected-resource/upscaler/app/mcp',
    '/.well-known/oauth-protected-resource/upscaler/mcp',
    '/.well-known/oauth-protected-resource/ugc/app/mcp',
    '/.well-known/oauth-protected-resource/ugc/mcp',
    '/.well-known/oauth-protected-resource/video-editor/app/mcp',
    '/.well-known/oauth-protected-resource/video-editor/mcp',
    '/.well-known/oauth-protected-resource/photo-to-3d/app/mcp',
    '/.well-known/oauth-protected-resource/photo-to-3d/mcp',
    '/.well-known/oauth-protected-resource/photo-to-3d/claude/mcp',
    '/.well-known/oauth-protected-resource/background-changer/app/mcp',
    '/.well-known/oauth-protected-resource/background-changer/mcp'
  ]);
  for (const path of config.path.slice(0, 2)) {
    const response = await oauthMetadata(new Request(`https://hansora.co${path}`));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    const metadata = await response.json();
    assert.equal(metadata.resource, 'https://hansora.co/mcp');
    assert.deepEqual(metadata.authorization_servers, ['https://qmaealblegvcwodlmeht.supabase.co/auth/v1']);
  }
});

test('Unauthenticated MCP clients can read the OAuth challenge across origins', async () => {
  for (const method of ['GET', 'POST']) {
    const response = await hansoraMcp(new Request('https://hansora.co/mcp', { method }));
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('access-control-expose-headers'), /WWW-Authenticate/);
    assert.match(response.headers.get('www-authenticate'), /resource_metadata="https:\/\/hansora.co\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
