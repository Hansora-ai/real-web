// Netlify PR preview of THIS app branch only: publish the app's own pages (app/web) instead of the website,
// so the preview link shows the app on a phone. Runs inside Netlify's temporary build machine; the repository,
// hansora.co (production) and every other PR preview are unchanged.
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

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
cpSync(join(repo, 'app/web'), join(repo, 'public'), { recursive: true, force: true });
console.log('app preview: publishing app/web for this PR preview');
