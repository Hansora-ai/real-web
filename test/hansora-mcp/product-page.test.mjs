import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPublicUrl, fetchOnce, isPublicAddress, publicGet, readProductHtml, readProductPage } from '../../lib/hansora-mcp/product-page.mjs';

test('only public web addresses can be read', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '104.16.1.1', '2606:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
  for (const link of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'https://localhost/', 'file:///etc/passwd', 'ftp://example.com/', 'https://user:pass@example.com/', 'https://example.com:8080/', 'http://[::1]/', 'https://printer.local/']) {
    assert.throws(() => checkPublicUrl(link), /invalid_link|address_not_public/, link);
  }
  assert.equal(checkPublicUrl('https://shop.example.com/p/1').hostname, 'shop.example.com');
});

test('a redirect to a private address is refused', async () => {
  const get = async (url) => (url.hostname === 'shop.example.com' ? { redirect: new URL('http://169.254.169.254/') } : { body: Buffer.from('x'), type: 'text/html', url });
  await assert.rejects(publicGet('https://shop.example.com/', { get }), /address_not_public/);
});

test('the product name, description, brand and photos are read from the page', () => {
  const html = `<html><head><title>Shop</title>
    <meta property="og:title" content="BURP Dragon Soda">
    <meta name="description" content="A fizzy grape soda &amp; a plush dragon.">
    <meta property="og:image" content="/img/can.png">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"BURP Grape Soda","brand":{"name":"BURP"},"image":["https://cdn.example.com/can-front.jpg","https://cdn.example.com/can-back.jpg"],"description":"Grape soda with a dragon."}</script>
    </head><body><img src="/logo.png"><img src="/img/pack.jpg"></body></html>`;
  const found = readProductHtml(html, 'https://shop.example.com/p/burp');
  assert.equal(found.name, 'BURP Grape Soda');
  assert.equal(found.brand, 'BURP');
  assert.equal(found.description, 'Grape soda with a dragon.');
  assert.deepEqual(found.photo_links, ['https://cdn.example.com/can-front.jpg', 'https://cdn.example.com/can-back.jpg', 'https://shop.example.com/img/can.png', 'https://shop.example.com/img/pack.jpg']);
});

test('read_product_page saves the photos it can read and skips the rest', async () => {
  const html = '<meta property="og:title" content="Tea"><meta property="og:image" content="https://cdn.example.com/a.jpg"><script type="application/ld+json">{"@type":"Product","image":["https://cdn.example.com/broken.jpg","https://cdn.example.com/tiny.png"]}</script>';
  const get = async (url) => {
    if (url.pathname === '/broken.jpg') throw new Error('page_status_404');
    if (url.pathname === '/tiny.png') return { body: Buffer.alloc(100), type: 'image/png', url };
    if (url.pathname === '/a.jpg') return { body: Buffer.alloc(5000), type: 'image/jpeg', url };
    return { body: Buffer.from(html), type: 'text/html; charset=utf-8', url };
  };
  const stored = [];
  const page = await readProductPage('https://tea.example.com/', { get, store: async (body, type) => { stored.push(type); return 'https://storage.example.com/saved-' + stored.length + '.jpg'; } });
  assert.equal(page.name, 'Tea');
  assert.deepEqual(page.photos, ['https://storage.example.com/saved-1.jpg']);
  assert.deepEqual(stored, ['image/jpeg']);
});

test('read_product_page is not marked read-only: it saves copies of the photos (OpenAI review 6.3)', async () => {
  const { appSurface } = await import('./app-surface.mjs');
  for (const path of ['/ads/app/mcp', '/ugc/app/mcp']) {
    const tool = (await appSurface(`https://hansora.co${path}`)).tools.find((item) => item.name === 'read_product_page');
    assert.ok(tool, path);
    assert.deepEqual(
      { readOnlyHint: tool.annotations.readOnlyHint, destructiveHint: tool.annotations.destructiveHint, openWorldHint: tool.annotations.openWorldHint },
      { readOnlyHint: false, destructiveHint: false, openWorldHint: true }, path);
  }
});

test('the Cloudflare reader checks the address first, hands redirects back and stops at the size limit', async () => {
  const limits = { maxBytes: 20, accept: 'text/html', timeoutMs: 1000 }, url = new URL('https://shop.example.com/a');
  const publicHost = (host, options, done) => done(null, [{ address: '93.184.216.34', family: 4 }]);
  let fetched = 0;
  const answer = (body, init) => async (href, options) => { fetched += 1; assert.equal(options.redirect, 'manual'); return new Response(body, init); };
  const refused = (host, options, done) => done(new Error('address_not_public'));
  await assert.rejects(fetchOnce(url, limits, { lookup: refused, fetchImpl: answer('x') }), /address_not_public/);
  assert.equal(fetched, 0, 'nothing is opened when the address is not public');
  const page = await fetchOnce(url, limits, { lookup: publicHost, fetchImpl: answer('<h1>Shoes</h1>', { headers: { 'content-type': 'text/html' } }) });
  assert.equal(page.body.toString(), '<h1>Shoes</h1>');
  assert.equal(page.type, 'text/html');
  const moved = await fetchOnce(url, limits, { lookup: publicHost, fetchImpl: answer(null, { status: 302, headers: { location: '/b' } }) });
  assert.equal(moved.redirect.href, 'https://shop.example.com/b');
  await assert.rejects(fetchOnce(url, limits, { lookup: publicHost, fetchImpl: answer('x'.repeat(21)) }), /too_large/);
  await assert.rejects(fetchOnce(url, limits, { lookup: publicHost, fetchImpl: answer('no', { status: 403 }) }), /page_status_403/);
});
