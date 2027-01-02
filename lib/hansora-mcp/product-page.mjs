import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { storeImageBytes } from './file-inputs.mjs';

// Hansora Ads: reads a product or business web page the user gives (name, description and product photos), so a
// link alone is enough to make an ad. Only public web pages: every address a link resolves to is checked when
// the connection is made, so a link (or a redirect, or a DNS answer) can never reach Hansora's own or a private
// network. Pages and photos are size- and time-limited.

const PAGE_MAX_BYTES = 2 * 1024 * 1024;
const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const MAX_PHOTOS = 4;
const USER_AGENT = 'Mozilla/5.0 (compatible; HansoraAds/1.0; +https://hansora.co)';

function privateIPv4(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

export function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !privateIPv4(ip);
  if (family !== 6) return false;
  const lower = ip.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return !privateIPv4(mapped[1]);
  if (lower === '::' || lower === '::1') return false;
  const first = parseInt(lower.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (lower.startsWith('64:ff9b:') || lower.startsWith('2001:db8')) return false;
  return true;
}

// The DNS lookup every connection uses: it refuses the whole connection if any answer is not a public address.
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = Array.isArray(addresses) ? addresses : [];
    if (!list.length || list.some((entry) => !isPublicAddress(entry.address))) {
      return callback(Object.assign(new Error('address_not_public'), { code: 'EADDRNOTPUBLIC' }));
    }
    if (options && options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

export function checkPublicUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new Error('invalid_link'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('invalid_link');
  if (url.username || url.password) throw new Error('invalid_link');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('invalid_link');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error('address_not_public');
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/i.test(host)) throw new Error('address_not_public');
  return url;
}

function getOnce(url, { maxBytes, accept, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request(url, {
      method: 'GET',
      lookup: publicLookup,
      headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'en' },
      timeout: timeoutMs
    }, (response) => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        return resolve({ redirect: new URL(response.headers.location, url) });
      }
      if (status < 200 || status >= 300) { response.resume(); return reject(new Error(`page_status_${status}`)); }
      const length = Number(response.headers['content-length'] || 0);
      if (length > maxBytes) { response.destroy(); return reject(new Error('too_large')); }
      const chunks = []; let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) { response.destroy(); reject(new Error('too_large')); return; }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({ body: Buffer.concat(chunks), type: String(response.headers['content-type'] || ''), url }));
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', reject);
    request.end();
  });
}

// Cloudflare's engine refuses a connection with its own `lookup`, so there the addresses are checked first and the page
// is fetched right after. Its outgoing requests go to the public internet only, never to a private network.
const onCloudflare = () => globalThis.navigator?.userAgent === 'Cloudflare-Workers';
export async function fetchOnce(url, { maxBytes, accept, timeoutMs }, { lookup = publicLookup, fetchImpl = fetch } = {}) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(host)) await new Promise((resolve, reject) => lookup(host, { all: true }, (error) => (error ? reject(error) : resolve())));
  const response = await fetchImpl(url.href, {
    redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'en' }
  });
  const drop = () => response.body?.cancel().catch(() => {});
  const location = response.headers.get('location');
  if (response.status >= 300 && response.status < 400 && location) { await drop(); return { redirect: new URL(location, url) }; }
  if (!response.ok) { await drop(); throw new Error(`page_status_${response.status}`); }
  if (Number(response.headers.get('content-length') || 0) > maxBytes) { await drop(); throw new Error('too_large'); }
  const chunks = []; let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('too_large');
    chunks.push(chunk);
  }
  return { body: Buffer.concat(chunks), type: String(response.headers.get('content-type') || ''), url };
}

// GET a public link, following a few redirects (each one checked again). Tests pass their own `get`.
export async function publicGet(value, options = {}) {
  const get = options.get || (onCloudflare() ? fetchOnce : getOnce);
  let url = checkPublicUrl(value);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const result = await get(url, { maxBytes: options.maxBytes || PAGE_MAX_BYTES, accept: options.accept || 'text/html,application/xhtml+xml', timeoutMs: options.timeoutMs || 10000 });
    if (!result.redirect) return result;
    url = checkPublicUrl(result.redirect.href);
  }
  throw new Error('too_many_redirects');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decode(match[2] ?? match[3] ?? match[4] ?? '') : '';
}

function metaContent(html, keys) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = (attr(tag, 'property') || attr(tag, 'name') || attr(tag, 'itemprop')).toLowerCase();
    if (keys.includes(key)) {
      const content = attr(tag, 'content');
      if (content) return content;
    }
  }
  return '';
}

function jsonLdProducts(html) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const type = [].concat(node['@type'] || []).map(String);
    if (type.some((value) => /^(Product|ProductGroup|Organization|LocalBusiness|Brand)$/i.test(value))) found.push(node);
    if (node['@graph']) visit(node['@graph']);
  };
  for (const match of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1].trim())); } catch { /* not JSON */ }
  }
  return found;
}

function imageList(value) {
  return [].concat(value || []).map((item) => (typeof item === 'string' ? item : item?.url || item?.contentUrl || '')).filter(Boolean);
}

// Name, description, brand and photo links from a page's HTML (no network).
export function readProductHtml(html, pageUrl) {
  const text = String(html || '').slice(0, PAGE_MAX_BYTES);
  const products = jsonLdProducts(text);
  const product = products.find((node) => /Product/i.test([].concat(node['@type']).join(' '))) || products[0] || {};
  const title = decode((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const name = decode(product.name || '') || metaContent(text, ['og:title', 'twitter:title']) || title;
  const description = decode(product.description || '') || metaContent(text, ['og:description', 'description', 'twitter:description']);
  const brand = decode(typeof product.brand === 'string' ? product.brand : product.brand?.name || '') || metaContent(text, ['og:site_name']);
  const candidates = [
    ...imageList(product.image),
    ...imageList(product.logo),
    metaContent(text, ['og:image', 'og:image:secure_url', 'og:image:url']),
    metaContent(text, ['twitter:image', 'twitter:image:src']),
    ...(text.match(/<img\b[^>]*>/gi) || []).slice(0, 40).map((tag) => attr(tag, 'src') || attr(tag, 'data-src')).filter((src) => /\.(jpe?g|png|webp)(\?|$)/i.test(src) && !/logo|icon|sprite|pixel|tracking|avatar/i.test(src))
  ];
  const photos = [];
  for (const raw of candidates) {
    if (!raw || raw.startsWith('data:')) continue;
    try {
      const url = new URL(raw, pageUrl);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !photos.includes(url.href)) photos.push(url.href);
    } catch { /* bad link */ }
    if (photos.length >= MAX_PHOTOS * 2) break;
  }
  return {
    name: name.slice(0, 200),
    description: description.slice(0, 1200),
    brand: brand.slice(0, 120),
    photo_links: photos
  };
}

// Reads the page and saves up to four of its product photos in Hansora's storage (stable JPG/PNG links the video
// models accept). A photo that cannot be read is skipped.
export async function readProductPage(link, options = {}) {
  const page = await publicGet(link, options);
  if (!/html|xml/i.test(page.type) && page.type) throw new Error('not_a_web_page');
  const found = readProductHtml(page.body.toString('utf8'), page.url.href);
  const photos = [];
  for (const photoLink of found.photo_links) {
    if (photos.length >= MAX_PHOTOS) break;
    try {
      const image = await publicGet(photoLink, { ...options, maxBytes: IMAGE_MAX_BYTES, accept: 'image/*', timeoutMs: 15000 });
      if (image.body.length < 2000) continue; // tracking pixels and tiny icons
      const stored = await (options.store || storeImageBytes)(image.body, image.type);
      if (stored) photos.push(stored);
    } catch (error) {
      console.warn('product_page_photo_skipped', JSON.stringify({ reason: String(error?.message || error).slice(0, 80) }));
    }
  }
  return { link: page.url.href, name: found.name, brand: found.brand, description: found.description, photos };
}
