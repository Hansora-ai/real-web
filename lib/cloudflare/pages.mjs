// Prepares the website's pages for Cloudflare, so they answer like on Netlify. Production is still Netlify.
// Netlify adds the phone menu and the link preview to every page on every visit. The result depends only on the page's
// address, so here it is done once, while building: Cloudflare then sends the finished page straight from its cache.
import { copyFile, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildInstantHeader } from '../../scripts/build-instant-header.mjs';

// Netlify's edge functions are modules in .js files, which Node only reads as modules this way.
const edgeFunction = async (name) => (await import(`data:text/javascript;base64,${await readFile(new URL(`../../netlify/edge-functions/${name}.js`, import.meta.url), 'base64')}`)).default;
const phoneMenu = await edgeFunction('inject-bottom-nav-inline');
const linkPreview = await edgeFunction('link-preview');

// netlify.toml: the [[redirects]] and [[headers]] blocks, which only use simple `name = value` lines.
export function readToml(toml) {
  const redirects = [], headers = [];
  for (const block of toml.replace(/^\s*#.*$/gm, '').split(/^(?=\[)/m)) {
    const kind = block.match(/^\[\[(\w+)\]\]/)?.[1];
    if (kind !== 'redirects' && kind !== 'headers') {
      if (headers.length && /^\[headers\.values\]/.test(block)) headers.at(-1).values = values(block);
      continue;
    }
    const main = values(block);
    if (kind === 'redirects') redirects.push({ from: main.from, to: main.to, status: Number(main.status || 301) });
    else headers.push({ for: main.for, values: values(block.split(/^\s*\[headers\.values\]/m)[1] || '') });
  }
  return { redirects, headers };
}
const values = (text) => Object.fromEntries([...text.matchAll(/^\s*([\w-]+)\s*=\s*(?:"([^"]*)"|(\d+))\s*$/gm)].map(([, name, string, number]) => [name, string ?? number]));

// /models.html is shown at /models too, /answers/index.html at /answers/, /index.html at /.
export const pageAddress = (file) => `/${file}`.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');

// The page as Netlify would send it at this address.
export async function finishedPage(html, address) {
  const request = new Request(`https://hansora.co${address}`);
  const page = async () => new Response(html, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
  return (await phoneMenu(request, { next: () => linkPreview(request, { next: page }) })).text();
}

export async function buildPages(directory, toml) {
  const { redirects, headers } = readToml(toml);
  buildInstantHeader(directory);

  // A page shown at a second address becomes a page of its own there: its menu language comes from the address.
  const media = {};
  for (const { from, to, status } of redirects) {
    if (status !== 200) throw new Error(`netlify.toml redirect not supported on Cloudflare yet: ${from}`);
    if (/^https:\/\//.test(to)) media[from.replace(/\*$/, '')] = to.replace(/:splat$/, '');
    else await copyFile(join(directory, to), join(directory, from.endsWith('.html') ? from : `${from}.html`));
  }

  // The retired video editor: its address goes to Henshin (lib/cloudflare/worker.mjs), so its old pages are not uploaded.
  await Promise.all(['', '_ru', '_arm'].map((language) => rm(join(directory, `video-edit${language}.html`), { force: true })));

  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(directory.length + 1).replaceAll('\\', '/')).sort();
  const pages = files.filter((file) => file.endsWith('.html'));
  await Promise.all(pages.map(async (file) => {
    const path = join(directory, file);
    await writeFile(path, await finishedPage(await readFile(path, 'utf8'), file === 'index.html' ? '/' : `/${file}`));
  }));

  const named = pages.filter((file) => !/\s/.test(file));
  const rules = named.map((file) => `${pageAddress(file)} /${file} 200`);
  await writeFile(join(directory, '_redirects'), `${rules.join('\n')}\n`);

  // Cloudflare joins the values when two rules set the same header, so a repeat of the "/*" rule is left out.
  const common = { ...headers.find((rule) => rule.for === '/*')?.values, 'X-Robots-Tag': 'noindex' }; // Trial: not in search engines.
  const text = [['/*', common], ...headers.filter((rule) => rule.for !== '/*').flatMap((rule) => {
    const own = Object.fromEntries(Object.entries(rule.values).filter(([name, value]) => common[name] !== value));
    return [[rule.for, own], ...(rule.for.endsWith('.html') ? [[rule.for.slice(0, -5), own]] : [])];
  })].map(([path, own]) => `${path}\n${Object.entries(own).map(([name, value]) => `  ${name}: ${value}\n`).join('')}`).join('');
  await writeFile(join(directory, '_headers'), text);
  return { pages: named.map(pageAddress), files: files.map((file) => `/${file}`), media };
}
