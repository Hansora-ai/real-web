// Fills the texts of public/photo-to-3d.html and writes its Russian and Armenian pages, so every page has its own
// language from the first moment. Run after editing the page or public/photo-to-3d/i18n.mjs:
//   node scripts/build-photo-to-3d-locales.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../public/photo-to-3d/i18n.mjs';

const page = (suffix) => new URL(`../public/photo-to-3d${suffix}.html`, import.meta.url);
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const PAGES = { en: '', ru: '_ru', hy: '_arm' };
export function localizedPage(source, lang) {
  return source
    .replace(/<html lang="[a-z]+">/, `<html lang="${lang}">`)
    .replace(/(<[a-z0-9]+\b[^>]*\bdata-i18n="([a-zA-Z0-9]+)"[^>]*>)[^<]*/g, (all, tag, key) => { if (!TEXT[lang][key]) throw new Error(`missing ${lang}.${key}`); return tag + escape(TEXT[lang][key]); })
    .replace(/(data-i18n-content="([a-zA-Z0-9]+)" content=")[^"]*/g, (all, start, key) => start + escape(TEXT[lang][key]));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = readFileSync(page(''), 'utf8');
  for (const [lang, suffix] of Object.entries(PAGES)) writeFileSync(page(suffix), localizedPage(source, lang));
}
