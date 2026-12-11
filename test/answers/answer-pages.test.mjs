import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pages } from '../../scripts/answers/pages.mjs';
import { renderPage, renderHub, renderLlmsTxt, updateSitemap } from '../../scripts/build-answer-pages.mjs';

const read = (rel) => readFileSync(new URL(`../../public/${rel}`, import.meta.url), 'utf8');

test('committed answer pages match the generator (run npm run build:answers)', () => {
  for (const p of pages) assert.equal(read(`answers/${p.slug}/index.html`), renderPage(p), p.slug);
  assert.equal(read('answers/index.html'), renderHub());
  assert.equal(read('llms.txt'), renderLlmsTxt());
  const sitemap = read('sitemap.xml');
  assert.equal(updateSitemap(sitemap), sitemap);
});

test('every page has a unique slug, one h1, a canonical URL and valid FAQ data', () => {
  const slugs = new Set();
  for (const p of pages) {
    assert.ok(/^[a-z0-9-]+$/.test(p.slug) && !slugs.has(p.slug), p.slug);
    slugs.add(p.slug);
    const html = renderPage(p);
    assert.equal(html.match(/<h1[\s>]/g).length, 1, p.slug);
    assert.ok(html.includes(`<link rel="canonical" href="https://hansora.co/answers/${p.slug}/">`), p.slug);
    assert.ok(p.description.length <= 170, `${p.slug} description is ${p.description.length} characters`);
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
    const faq = graph.find((n) => n['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, p.faq.length + 1, p.slug);
    for (const r of p.related) assert.ok(pages.some((x) => x.slug === r), `${p.slug} links to missing ${r}`);
  }
});

test('every page is in the sitemap and uses no wording the payment provider forbids', () => {
  const sitemap = read('sitemap.xml');
  for (const p of pages) {
    assert.ok(sitemap.includes(`<loc>https://hansora.co/answers/${p.slug}/</loc>`), p.slug);
    assert.doesNotMatch(renderPage(p), /uncensored|nsfw|face[- ]?swap|deepfake/i, p.slug);
  }
});
