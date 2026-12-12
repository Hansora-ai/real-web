// netlify/edge-functions/link-preview.js
// Gives every page a link preview (the picture Instagram, WhatsApp, Telegram, Facebook, iMessage and X show when a
// link is sent). Pages that already have their own og:image are left as they are. Others get preview tags built
// from their own <title> and description: Automation pages get the Automation picture, every other page the
// Creative picture (the same one the home page uses, saved small enough for WhatsApp).

const SITE = 'https://hansora.co';
const IMAGES = {
  automation: { url: `${SITE}/og/automation.png`, type: 'image/png', width: 1200, height: 630, site: 'Hansora Automation' },
  creative: { url: `${SITE}/og/creative.jpg`, type: 'image/jpeg', width: 1200, height: 1200, site: 'Hansora AI' },
};

const escapeAttr = value => String(value).replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textOf = value => value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

function metaContent(html, attr, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const key = tag.match(new RegExp(`\\b${attr}\\s*=\\s*["']([^"']*)["']`, 'i'));
    if (!key || key[1].toLowerCase() !== name) continue;
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i);
    if (content) return content[1].trim();
  }
  return '';
}

export function previewTags(html, pathname) {
  if (/<meta\b[^>]*(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["']/i.test(html)) return '';
  const image = /^\/automation(?:[-_][a-z_-]+)?(?:\.html)?(?:\/|$)/i.test(pathname) ? IMAGES.automation : IMAGES.creative;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch && textOf(titleMatch[1])) || image.site;
  const description = metaContent(html, 'name', 'description') || 'Create stunning AI videos, images and voice with the best AI models in one place.';
  const url = SITE + pathname;
  const has = name => new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*["']${name}["']`, 'i').test(html);
  const tags = [];
  const add = (attr, name, content) => { if (!has(name)) tags.push(`<meta ${attr}="${name}" content="${escapeAttr(content)}">`); };
  add('property', 'og:type', 'website');
  add('property', 'og:site_name', image.site);
  add('property', 'og:url', url);
  add('property', 'og:title', title);
  add('property', 'og:description', description);
  add('property', 'og:image', image.url);
  add('property', 'og:image:secure_url', image.url);
  add('property', 'og:image:type', image.type);
  add('property', 'og:image:width', String(image.width));
  add('property', 'og:image:height', String(image.height));
  add('property', 'og:image:alt', title);
  add('name', 'twitter:card', 'summary_large_image');
  add('name', 'twitter:title', title);
  add('name', 'twitter:description', description);
  add('name', 'twitter:image', image.url);
  return tags.join('\n');
}

export default async (request, context) => {
  const res = await context.next();
  if (request.method !== 'GET' || res.status !== 200) return res;
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
  const html = await res.text();
  const tags = previewTags(html, new URL(request.url).pathname);
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  if (!tags || !/<\/head>/i.test(html)) return new Response(html, { status: res.status, headers });
  return new Response(html.replace(/<\/head>/i, `${tags}\n</head>`), { status: res.status, headers });
};
