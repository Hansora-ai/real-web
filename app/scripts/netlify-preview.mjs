// Netlify PR preview of THIS app branch only: publish the app's own pages (app/web) instead of the website,
// so the preview link shows the app on a phone. Runs inside Netlify's temporary build machine; the repository,
// hansora.co (production) and every other PR preview are unchanged.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const APP_BRANCHES = ['claude/great-franklin-3m5ffv'];
const branch = process.env.HEAD || process.env.BRANCH || '';
if (process.env.CONTEXT !== 'deploy-preview' || !APP_BRANCHES.includes(branch)) {
  console.log(`app preview: skipped (context=${process.env.CONTEXT || '-'}, branch=${branch || '-'})`);
  process.exit(0);
}
const repo = join(fileURLToPath(new URL('.', import.meta.url)), '../..');
// Copy the app's pages over public/ instead of deleting it: the server functions import files from public/
// (pricing tables, ffmpeg, caption-studio...), and the function build fails when they are missing.
// App pages replace the website pages that have the same name, so the preview link still opens the app.
// This step must never fail the preview: a file that cannot be copied is logged and skipped, and the
// script always exits 0, so the build goes on (in the worst case the preview shows the website).
const from = join(repo, 'app/web');
const to = join(repo, 'public');
let copied = 0;
const skipped = [];
function copyDir(src, dest) {
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dest, entry.name);
    try {
      if (entry.isDirectory()) {
        if (existsSync(d) && !statSync(d).isDirectory()) rmSync(d, { force: true });
        mkdirSync(d, { recursive: true });
        copyDir(s, d);
      } else {
        if (existsSync(d) && statSync(d).isDirectory()) rmSync(d, { recursive: true, force: true });
        copyFileSync(s, d);
        copied += 1;
      }
    } catch (error) {
      skipped.push(`${relative(from, s)}: ${error?.message || error}`);
    }
  }
}
try {
  copyDir(from, to);
  console.log(`app preview: publishing app/web for this PR preview (${copied} files copied)`);
} catch (error) {
  console.log(`app preview: could not copy app/web (${error?.message || error}); the preview shows the website`);
}
if (skipped.length) console.log(`app preview: ${skipped.length} file(s) skipped:\n  ${skipped.join('\n  ')}`);
process.exit(0);
