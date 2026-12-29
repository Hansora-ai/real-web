// Netlify build step (netlify.toml): puts a ready-made copy of the top bar inside every page, so the bar is there from
// the first moment instead of popping in when /header.js has loaded. /header.js still builds the real bar with its
// menus and replaces the copy, so the copy never has to be edited by hand: it is made here from public/header.js.
// It also stamps the shared files in ASSETS with a hash of their content, so browsers can keep them between pages
// (Cache-Control in netlify.toml) and still get a changed file right after a deploy.
//
// The copy has no element ids: some pages look for #btnLoginSignup, #navCredits... and must only find the real ones.
// If anything goes wrong the pages are left as they are, which is how the site worked before. The build never fails here.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MOUNT = /<div id="sharedHeader"><\/div>/;
const SUFFIX = { en: '', ru: '_ru', hy: '_arm' };

// Shared files whose address gets a content hash. Payment scripts are left out on purpose.
export const ASSETS = /^(?:header\.(?:js|css)|(?!automation-)[a-z0-9-]+-pricing\.js|video-upscale-ui\.js|search-models-tailwind\.css|home-epic\.(?:js|css)|models-(?:epic|tailwind)\.css|pricing-polish\.css|henshin\.css)$/;

function between(source, start, end, from = 0) {
  const a = source.indexOf(start, from);
  const b = a < 0 ? -1 : source.indexOf(end, a + start.length);
  if (b < 0) throw new Error(`public/header.js: cannot find ${JSON.stringify(start)}`);
  return source.slice(a + start.length, b);
}

export function pageLanguage(file, html) {
  if (/_arm(?:\.html)?$/i.test(file)) return 'hy';
  if (/_ru(?:\.html)?$/i.test(file)) return 'ru';
  const declared = (html.match(/<html\b[^>]*\blang="([a-z]+)/i)?.[1] || '').toLowerCase();
  return SUFFIX[declared] == null ? 'en' : declared;
}

const localized = (href, language) => {
  const [, path, tail] = href.match(/^([^?#]*)(.*)$/);
  const page = path === '/' ? '/index.html' : path;
  return page.replace(/\.html$/, `${SUFFIX[language]}.html`) + tail;
};

// The bar's own template from injectHeader(), filled in without the drop-down menus.
export function barMarkup(headerJs, language) {
  const template = '<header class="site-header auth-checking">' + between(headerJs, 'id="siteHeader">', '<div class="user-menu"') + '</header>';
  const copyTable = new Function(`return {${between(headerJs, 'const HEADER_COPY = {', '\n  };')}\n}`)();
  const scope = {
    copy: key => copyTable[language][key] || copyTable.en[key] || key,
    siteHref: href => localized(href, language),
    withAffiliateRef: href => href,
    videoLandingHref: () => '/search-models.html?model=muse-video-2',
    renderNavMenu: (label, href) => `<span class="hansora-nav-item"><a class="hansora-nav-trigger" href="${localized(href, language)}">${label}</a></span>`,
    formatCredits: () => '',
    LOGO_URL: between(headerJs, "const LOGO_URL = '", "'"),
    FEEDBACK_LABEL: new Function(`return {${between(headerJs, 'const FEEDBACK_LABEL = {', '}')}}`)(),
    CURRENT_LANGUAGE: language,
    IMAGE_MENU_MODELS: [], IMAGE_MENU_TOOLS: [], VIDEO_MENU_ITEMS: [], FEATURE_MENU_ITEMS: [], AUDIO_MENU_ITEMS: [], PROMPT_BUILDER_TOOL: null, PHOTO_TO_3D_TOOL: null,
    cachedLoggedIn: false, cachedCredits: '0', cachedAvatar: '',
  };
  const html = new Function(...Object.keys(scope), `return \`${template}\``)(...Object.values(scope));
  return html
    .replace(/ src=""/g, '')
    .replace(/ data-hansora-feedback\b/g, '')
    .replace(/\sid="([^"]+)"/g, ' data-bar="$1"')
    .replace(/\s*\n\s*/g, '');
}

function splitRules(css) {
  const rules = [];
  let depth = 0, start = 0, open = 0;
  for (let i = 0; i < css.length; i += 1) {
    if (css[i] === '{') { if (depth === 0) open = i; depth += 1; }
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) { rules.push({ head: css.slice(start, open).trim(), body: css.slice(open + 1, i).trim() }); start = i + 1; }
    }
  }
  return rules;
}

const BAR_PART = /\.site-header|\.nav-links|\.hansora-(?:nav-|automation-|top-badge|mobile-pricing|brand-)/;
const OTHER_PART = /mega|user-menu|course|:hover|:focus/;
// An id keeps its weight in the cascade inside :is(), so the copy looks exactly like the real bar.
const withoutIds = selector => selector.replace(/#(btn[A-Za-z]+|nav[A-Z][A-Za-z]+)/g, ':is([data-bar="$1"],#hansora-none)');

function keepBarRules(css) {
  return splitRules(css).map(({ head, body }) => {
    if (/^@media/.test(head)) { const inner = keepBarRules(body); return inner && `${head}{${inner}}`; }
    if (/^@keyframes/.test(head)) return /auto-spin|CreditsPulse/.test(head) ? `${head}{${body}}` : '';
    const selectors = head.split(/,(?![^(]*\))/).map(s => s.trim()).filter(s => BAR_PART.test(s) && !OTHER_PART.test(s));
    return selectors.length ? `${withoutIds(selectors.join(','))}{${body}}` : '';
  }).join('');
}

export function barStyles(headerJs, headerCss) {
  const injected = between(headerJs, 'style.textContent = `', '`;', headerJs.indexOf('function injectHeaderStyles'));
  const clean = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
  // header.css is already on the page; only its rules that use ids need a copy.
  const byId = splitRules(clean(headerCss)).flatMap(rule => /^@media/.test(rule.head)
    ? splitRules(rule.body).filter(r => /#(?:btn|nav)/.test(r.head)).map(r => `${rule.head}{${r.head}{${r.body}}}`)
    : /#(?:btn|nav)/.test(rule.head) ? [`${rule.head}{${rule.body}}`] : []).join('');
  return (keepBarRules(byId) + keepBarRules(clean(injected))).replace(/\s*\n\s*/g, ' ');
}

// Runs right after the copy, before the first paint: same remembered login state, balance and photo that /header.js shows.
function barState(getCredits, multiplier, videoCredits) {
  const mount = document.getElementById('sharedHeader');
  try {
    if (/[?&]offer_popup=1(?:&|$)/.test(location.search)) { mount.innerHTML = ''; return; }
    const part = name => mount.querySelector(`[data-bar="${name}"]`);
    const params = new URLSearchParams(location.search);
    const ref = (params.get('ref') || params.get('affiliate') || params.get('affiliate_ref') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64).toUpperCase();
    if (ref) mount.querySelectorAll('a[href^="/"]').forEach(a => { a.search += `${a.search ? '&' : '?'}ref=${ref}`; });
    const read = key => localStorage.getItem(`hansora.header.${key}`);
    if (read('loggedIn') !== '1') return;
    const credits = Number(((Number(read('credits')) || 0) * multiplier).toFixed(2));
    const text = `${Number.isInteger(credits) ? credits : credits.toFixed(2)}⚡`;
    // Same rule as videoLandingHref() in header.js.
    if (!((Number(read('credits')) || 0) < videoCredits)) mount.querySelectorAll('a[href*="model=muse-video-2"]').forEach(a => { a.href = a.getAttribute('href').replace('muse-video-2', 'gemini-omni-flash-1-1'); });
    const pill = part('navCredits');
    mount.querySelector('.site-header').classList.remove('auth-checking');
    part('btnLoginSignup').style.display = 'none';
    pill.style.display = part('navAvatar').style.display = 'inline-flex';
    pill.textContent = text;
    if (credits < 1) {
      document.documentElement.classList.add('hansora-credits-empty');
      pill.classList.add('is-empty');
      pill.innerHTML = `<span class="credits-pill-balance">${text}</span><span class="credits-pill-cta">${getCredits}</span>`;
    }
    const avatar = read('avatar');
    if (avatar) part('navAvatarImg').src = avatar;
  } catch (_) {}
}

export function buildBar(headerJs, headerCss, language) {
  const copyTable = new Function(`return {${between(headerJs, 'const HEADER_COPY = {', '\n  };')}\n}`)();
  const multiplier = Number(headerJs.match(/const CREDIT_DISPLAY_MULTIPLIER = (\d+)/)?.[1]);
  const videoCredits = Number(headerJs.match(/const GROK_VIDEO_CREDIT_THRESHOLD = ([\d.]+)/)?.[1]);
  if (!multiplier || !videoCredits) throw new Error('public/header.js: cannot find the credit constants');
  const script = `(${barState})(${JSON.stringify(copyTable[language].getCredits)},${multiplier},${videoCredits})`.replace(/\n\s*/g, '\n');
  // Some translated pages still say lang="en" until header.js corrects it, so the language rules must not depend on it.
  const css = barStyles(headerJs, headerCss).split(`html[lang="${language}"]`).join('html[lang]');
  return `<style style="display:none!important">${css}</style>${barMarkup(headerJs, language)}`
    + `</div><script>${script}</script>`;
}

export function buildInstantHeader(publicDir) {
  const read = name => readFileSync(join(publicDir, name), 'utf8');
  const headerJs = read('header.js');
  const headerCss = read('header.css');
  const bars = Object.fromEntries(Object.keys(SUFFIX).map(language => [language, buildBar(headerJs, headerCss, language)]));
  const versions = Object.fromEntries(readdirSync(publicDir).filter(name => ASSETS.test(name))
    .map(name => [name, createHash('sha256').update(readFileSync(join(publicDir, name))).digest('hex').slice(0, 10)]));
  const result = { bars: 0, stamped: 0 };
  for (const file of readdirSync(publicDir).filter(name => name.endsWith('.html'))) {
    const source = read(file);
    let html = source.replace(/(<(?:script|link)\b[^>]*\b(?:src|href)=")((?:https:\/\/hansora\.co\/|\.?\/)?)([a-z0-9-]+\.(?:js|css))(?:\?[^"#]*)?(")/g, (all, before, base, name, after) => {
      if (!versions[name]) return all;
      result.stamped += 1;
      return `${before}${base}${name}?v=${versions[name]}${after}`;
    });
    // Only pages that load the real header; the full-screen caption editor hides it.
    if (/["/]header\.js\?v=/.test(html) && /["/]header\.css\?v=/.test(html) && !/^caption-studio/.test(file) && MOUNT.test(html)) {
      html = html.replace(MOUNT, () => `<div id="sharedHeader">${bars[pageLanguage(file, html)]}`);
      result.bars += 1;
    }
    if (html !== source) writeFileSync(join(publicDir, file), html);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] || fileURLToPath(new URL('../public', import.meta.url));
  // This rewrites the pages in place. Without a folder argument it only runs on Netlify's temporary build machine.
  if (!process.argv[2] && process.env.NETLIFY !== 'true') console.log('instant header: skipped (not a Netlify build)');
  else {
    try {
      const { bars, stamped } = buildInstantHeader(dir);
      console.log(`instant header: ${bars} pages have the bar, ${stamped} shared files stamped`);
    } catch (error) {
      console.warn(`instant header: skipped, pages stay as they are (${error?.message || error})`);
    }
  }
}
