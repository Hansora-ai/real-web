// The PR preview step (app/scripts/netlify-preview.mjs) must never fail the Netlify build, and must keep the
// website's public/ files that the server functions import.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/netlify-preview.mjs', import.meta.url));

function fakeRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'preview-'));
  mkdirSync(join(repo, 'app/scripts'), { recursive: true });
  copyFileSync(script, join(repo, 'app/scripts/netlify-preview.mjs'));
  mkdirSync(join(repo, 'app/web/app'), { recursive: true });
  writeFileSync(join(repo, 'app/web/index.html'), 'app home');
  writeFileSync(join(repo, 'app/web/app/templates.html'), 'templates');
  writeFileSync(join(repo, 'app/web/clash'), 'app file where the website has a folder');
  mkdirSync(join(repo, 'public/clash'), { recursive: true });
  writeFileSync(join(repo, 'public/index.html'), 'website home');
  writeFileSync(join(repo, 'public/transcription-pricing.js'), 'pricing');
  writeFileSync(join(repo, 'public/app'), 'website file where the app has a folder');
  return repo;
}
const run = (repo, env) => spawnSync(process.execPath, [join(repo, 'app/scripts/netlify-preview.mjs')], { env: { ...process.env, ...env }, encoding: 'utf8' });

test('app branch preview: app pages win, website files the functions need stay, exit 0 even with clashes', () => {
  const repo = fakeRepo();
  const result = run(repo, { CONTEXT: 'deploy-preview', HEAD: 'claude/great-franklin-3m5ffv' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(repo, 'public/index.html'), 'utf8'), 'app home');
  assert.equal(readFileSync(join(repo, 'public/app/templates.html'), 'utf8'), 'templates');
  assert.equal(readFileSync(join(repo, 'public/clash'), 'utf8'), 'app file where the website has a folder');
  assert.equal(readFileSync(join(repo, 'public/transcription-pricing.js'), 'utf8'), 'pricing');
});

test('other branches and production are left alone', () => {
  for (const env of [{ CONTEXT: 'production', HEAD: 'main' }, { CONTEXT: 'deploy-preview', HEAD: 'other-branch' }]) {
    const repo = fakeRepo();
    const result = run(repo, env);
    assert.equal(result.status, 0);
    assert.equal(readFileSync(join(repo, 'public/index.html'), 'utf8'), 'website home');
  }
});

test('a missing app/web never fails the build', () => {
  const repo = mkdtempSync(join(tmpdir(), 'preview-'));
  mkdirSync(join(repo, 'app/scripts'), { recursive: true });
  copyFileSync(script, join(repo, 'app/scripts/netlify-preview.mjs'));
  const result = run(repo, { CONTEXT: 'deploy-preview', HEAD: 'claude/great-franklin-3m5ffv' });
  assert.equal(result.status, 0);
  assert.equal(existsSync(join(repo, 'public')), false);
});
