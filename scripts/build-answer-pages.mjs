#!/usr/bin/env node
// Builds the question-and-answer pages at /answers/ from scripts/answers/pages.mjs.
//
// Output (committed, served as static files):
//   public/answers/index.html            hub page listing every question
//   public/answers/<slug>/index.html     one page per question
//   public/sitemap.xml                   answers URLs added or refreshed (other entries kept)
//   public/llms.txt                      short site guide for AI assistants and crawlers
//
// Run: npm run build:answers   (then commit the changed files)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pages, UPDATED } from './answers/pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const SITE = 'https://hansora.co';
const BASE = `${SITE}/answers/`;
const OG_IMAGE = `${SITE}/resources/assets/resource-center-share.png`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const strip = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const ldJson = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const humanDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const bySlug = new Map(pages.map((p) => [p.slug, p]));

// Same head as the other public pages: the OpenAI Ads pixel and its conversion events.
const PIXEL = `<!-- OpenAI Ads pixel (ads in ChatGPT). Conversion events: /oai-ads.js -->
<script>
(function(w,d,s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments);};q.q=[];w.oaiq=q;var js=d.createElement(s);js.async=true;js.src=u;var f=d.getElementsByTagName(s)[0];f.parentNode.insertBefore(js,f);})(window,document,"script","https://bzrcdn.openai.com/sdk/oaiq.min.js");
oaiq("init",{pixelId:"P9V87pxHU7Xw62iU3qQJCX"});
</script>
<script defer src="/oai-ads.js"></script>`;

const header = (current) => `<header class="site-header"><div class="shell header-inner">
<a class="brand" href="${SITE}/" aria-label="Hansora AI home"><span class="brand-mark" aria-hidden="true"></span>HANSORA <em>AI</em></a>
<nav class="top-nav" aria-label="Main navigation"><a href="${current ? './' : '../'}"${current ? ' aria-current="true"' : ''}>Answers</a><a href="${SITE}/resources/">Guides</a><a href="${SITE}/pricing.html">Pricing</a><a class="nav-cta" href="${SITE}/search-models.html?utm_source=answers&amp;utm_medium=organic&amp;utm_campaign=nav">Start creating ↗</a></nav>
</div></header>`;

const footer = `<footer class="site-footer"><div class="shell footer-inner"><span>© 2026 Hansora AI</span><nav class="footer-links" aria-label="Footer"><a href="${SITE}/">Hansora home ↗</a><a href="${SITE}/answers/">Answers</a><a href="${SITE}/mcp-setup.html">Hansora in ChatGPT</a><a href="${SITE}/termsofuse">Terms</a><a href="${SITE}/policy">Privacy</a></nav></div></footer>`;

function head({ title, description, url, type, extra = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
${PIXEL}

<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<meta name="theme-color" content="#0b0d13">
<meta property="og:site_name" content="Hansora AI">
<meta property="og:type" content="${type}">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${OG_IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${OG_IMAGE}">
<link rel="stylesheet" href="${type === 'article' ? '../' : ''}../resources/assets/resources.css">
${extra}</head>`;
}

function card(p, n, prefix) {
  return `<article class="guide"><div class="guide-top"><span class="eyebrow">${esc(p.topic)}</span><span class="guide-number" aria-hidden="true">${String(n).padStart(2, '0')}</span></div><h3><a href="${prefix}${p.slug}/">${esc(p.question)}</a></h3><p>${esc(p.deck)}</p><div class="guide-meta"><span>Updated ${humanDate(UPDATED)}</span><a href="${prefix}${p.slug}/" aria-label="Read: ${esc(p.question)}">Read answer ↗</a></div></article>`;
}

export function renderPage(p) {
  const url = `${BASE}${p.slug}/`;
  const words = strip([p.answer, ...p.sections.map((s) => s.html), ...p.faq.map((f) => `${f.q} ${f.a}`)].join(' ')).split(' ').length;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Hansora AI', url: `${SITE}/`, logo: `${SITE}/hansora-logo.png` },
      {
        '@type': 'Article', '@id': `${url}#article`, headline: p.question, description: p.description, url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url }, inLanguage: 'en', datePublished: UPDATED, dateModified: UPDATED,
        author: { '@id': `${SITE}/#organization` }, publisher: { '@id': `${SITE}/#organization` }, image: [OG_IMAGE],
        articleSection: p.topic, wordCount: words, isAccessibleForFree: true,
      },
      {
        '@type': 'FAQPage', '@id': `${url}#faq`,
        mainEntity: [{ q: p.question, a: p.answer }, ...p.faq].map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: strip(f.a) } })),
      },
      {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Answers', item: BASE },
          { '@type': 'ListItem', position: 3, name: p.question, item: url },
        ],
      },
    ],
  };
  const toc = [...p.sections.map((s) => `<li><a href="#${s.id}">${esc(s.h)}</a></li>`), '<li><a href="#faq">Questions</a></li>'].join('');
  const sections = p.sections.map((s) => `<h2 id="${s.id}">${esc(s.h)}</h2>${s.html.trim()}`).join('\n');
  const faq = p.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('');
  const related = p.related.map((slug, i) => bySlug.get(slug)).filter(Boolean).map((r, i) => card(r, i + 1, '../')).join('');
  const cta = `${SITE}/search-models.html?utm_source=answers&amp;utm_medium=organic&amp;utm_campaign=${p.slug}`;

  return `${head({ title: `${p.metaTitle} | Hansora AI`, description: p.description, url, type: 'article', extra: `<meta property="article:published_time" content="${UPDATED}"><meta property="article:modified_time" content="${UPDATED}">\n<script type="application/ld+json">${ldJson(graph)}</script>\n` })}
<body id="top">
<a class="skip" href="#main">Skip to content</a>
${header(false)}<main id="main" class="shell"><nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="${SITE}/">Home</a></li><li><a href="../">Answers</a></li><li aria-current="page">${esc(p.question)}</li></ol></nav><article><header class="article-hero"><span class="eyebrow">${esc(p.topic)} / Quick answer</span><h1>${esc(p.question)}</h1><p class="article-deck">${esc(p.deck)}</p><div class="byline"><span>By <strong>Hansora AI</strong></span><span>Updated <time datetime="${UPDATED}">${humanDate(UPDATED)}</time></span></div></header><div class="article-layout"><nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${toc}</ol></nav><div class="prose"><p class="answer"><strong>Short answer:</strong> ${esc(p.answer)}</p>
${sections}
<h2 id="faq">Questions people also ask</h2>${faq}
<aside class="takeaway" aria-label="Try it"><h2>Try it yourself</h2><p>New Hansora accounts get free credits for a first short video. Every generation shows its price before it runs, on the website or inside ChatGPT.</p></aside><div class="article-cta"><p>Make it now on Hansora, or ask the Hansora app in ChatGPT.</p><a class="button" href="${cta}">Start creating ↗</a></div><p class="source-note">Facts on this page come from Hansora’s live model catalog and pricing as of ${humanDate(UPDATED)}. Models and prices can change; the price card before each generation is always current.</p></div></div></article><section class="related" aria-labelledby="related-title"><h2 id="related-title">Related answers</h2><div class="guide-grid">${related}</div><a class="back-top" href="#top">Back to top ↑</a></section></main>${footer}</body></html>
`;
}

export function renderHub() {
  const url = BASE;
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Hansora AI', url: `${SITE}/` },
      { '@type': 'CollectionPage', '@id': `${url}#page`, name: 'AI video and image questions, answered', url, inLanguage: 'en', dateModified: UPDATED,
        hasPart: pages.map((p) => ({ '@type': 'Article', headline: p.question, url: `${BASE}${p.slug}/` })) },
    ],
  };
  return `${head({ title: 'AI Video & Image Questions, Answered | Hansora AI', description: 'Short, practical answers about making AI videos, images and music: models, lengths, languages, prices and how to do it inside ChatGPT.', url, type: 'website', extra: `<script type="application/ld+json">${ldJson(graph)}</script>\n` })}
<body id="top">
<a class="skip" href="#main">Skip to content</a>
${header(true)}<main id="main" class="shell"><section class="hero" aria-labelledby="hero-title"><div><div class="eyebrow"><span class="dot" aria-hidden="true"></span>Hansora AI / Answers</div><h1 id="hero-title">AI video questions.<br><span>Straight answers.</span></h1></div><div class="hero-copy"><p>Which model makes the longest videos, which ones speak your language, what a clip really costs, and how to make videos inside ChatGPT.</p><div class="hero-note">${pages.length} answers · Updated ${humanDate(UPDATED)}</div></div></section>
<section aria-labelledby="all"><div class="section-heading"><h2 id="all">All answers</h2><p>Facts from Hansora’s live model catalog.</p></div><div class="guide-grid">${pages.map((p, i) => card(p, i + 1, '')).join('')}</div></section></main>${footer}</body></html>
`;
}

export function renderLlmsTxt() {
  return `# Hansora AI

> Hansora (https://hansora.co) is an AI creation platform for video, images, music and voice. One pay-per-use credit balance works on many models: Google Veo 3.1, Kling 4.0, Seedance 2.5, HappyWan (up to 45-second videos), Wan 3.0, MAGI-2, Grok Video, Gemini Omni, Nano Banana Pro, GPT Image and Seedream. It works on the website and inside ChatGPT through the Hansora AI app. Every generation shows its price before it runs; no subscription is required.

## Key pages
- [Start creating](${SITE}/search-models.html): pick a model and generate
- [Pricing](${SITE}/pricing.html): credit packs from $9.99 and optional plans
- [All models](${SITE}/models.html)
- [Use Hansora in ChatGPT, Claude or Cursor](${SITE}/mcp-setup.html)
- [Guides](${SITE}/resources/)

## Answers
${pages.map((p) => `- [${p.question}](${BASE}${p.slug}/): ${p.answer}`).join('\n')}
`;
}

export function updateSitemap(xml) {
  const kept = xml.replace(/\s*<url>\s*<loc>https:\/\/hansora\.co\/answers\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '');
  const urls = [BASE, ...pages.map((p) => `${BASE}${p.slug}/`)]
    .map((loc) => `\n  <url>\n    <loc>${loc}</loc>\n    <lastmod>${UPDATED}</lastmod>\n  </url>`).join('');
  return kept.replace(/\s*<\/urlset>\s*$/, `${urls}\n</urlset>\n`);
}

export function build() {
  const write = (rel, text) => { const file = join(PUBLIC, rel); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
  for (const p of pages) write(`answers/${p.slug}/index.html`, renderPage(p));
  write('answers/index.html', renderHub());
  write('llms.txt', renderLlmsTxt());
  write('sitemap.xml', updateSitemap(readFileSync(join(PUBLIC, 'sitemap.xml'), 'utf8')));
  return pages.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Built ${build()} answer pages, the hub, llms.txt and sitemap.xml.`);
}
