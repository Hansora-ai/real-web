// Hansora Music & Sounds productions: one row (meta.source 'audio-production') stands for the finished piece; its
// parts are ordinary voice, music and sound-effect runs, each charged and refunded by run-audio / audio-check as
// usual. Mixing is free. When every needed part is ready the background worker mixes them (mix.cjs) and the row
// gets the result. If a needed part fails, or the parts take too long, the finished parts are refunded too, so the
// user never pays for a piece they do not get. An optional sound that fails is left out.
const crypto = require('node:crypto');
const { db, KEY } = require('../henshin/common.cjs');
const media = require('../henshin/server-media.cjs');
const mix = require('./mix.cjs');

const SOURCE = 'audio-production';
const WAIT_MS = 25 * 60 * 1000;
const LEASE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

function internalToken() { return KEY ? crypto.createHmac('sha256', KEY).update('audio-production-v1').digest('hex') : ''; }
function internal(event) {
  const token = Buffer.from(String(event.headers?.['x-production-internal'] || ''));
  const expected = Buffer.from(internalToken());
  return expected.length > 0 && token.length === expected.length && crypto.timingSafeEqual(token, expected);
}

const isReady = (row) => Boolean(row?.result_url) && ['ready', 'done', 'completed', 'success'].includes(String(row.meta?.status || 'ready').toLowerCase());
const isFailed = (row) => Boolean(row?.meta?.failed) || ['failed', 'error', 'refunded'].includes(String(row?.meta?.status || '').toLowerCase());

async function partRows(row) {
  const parts = Array.isArray(row.meta?.parts) ? row.meta.parts : [];
  if (!parts.length) return [];
  const ids = parts.map((part) => `"${String(part.run_id).replace(/"/g, '')}"`).join(',');
  const rows = await db(`user_generations?user_id=eq.${encodeURIComponent(row.user_id)}&meta->>run_id=in.(${encodeURIComponent(ids)})&select=id,user_id,result_url,created_at,meta&order=created_at.asc`) || [];
  return parts.map((part) => ({ ...part, row: rows.find((found) => found.meta?.run_id === part.run_id) || null }));
}

// → { state: 'waiting' | 'ready' | 'failed', parts, reason }
async function check(row) {
  const parts = await partRows(row);
  const required = parts.filter((part) => part.required !== false);
  if (required.some((part) => isFailed(part.row))) return { state: 'failed', parts, reason: 'part_failed' };
  const settled = parts.every((part) => isReady(part.row) || (part.required === false && isFailed(part.row)));
  if (settled && required.length) return { state: 'ready', parts };
  if (Date.now() - Date.parse(row.created_at || row.meta?.started_at || '') > WAIT_MS) return { state: 'failed', parts, reason: 'parts_timeout' };
  return { state: 'waiting', parts };
}

async function refundParts(parts, reason) {
  const { failAndRefundOnce } = require('../../netlify/functions/audio-check.js');
  for (const part of parts) {
    if (!part.row || part.row.meta?.refunded) continue;
    await failAndRefundOnce({ row: part.row, ids: { run_id: part.run_id, taskId: part.row.meta?.task_id || '' }, reason: `production_${reason}` }).catch(() => null);
  }
}

async function failProduction(row, parts, reason) {
  const claimed = await db(`user_generations?id=eq.${row.id}&meta->>status=in.(processing,mixing,mix_retry)`, { method: 'PATCH', body: JSON.stringify({ meta: { ...row.meta, status: 'failed', failed: true, error: reason, failed_at: new Date().toISOString() } }) });
  if (!claimed?.length) return false;
  await refundParts(parts, reason);
  return true;
}

// The finished part's file (music: the first of the two songs).
const partUrl = (part) => part?.row?.result_url || (Array.isArray(part?.row?.meta?.audio_urls) ? part.row.meta.audio_urls[0] : '');

async function build(row, parts) {
  const recipe = row.meta.recipe || {};
  const read = async (role) => { const part = parts.find((p) => p.role === role && isReady(p.row)); return part ? mix.readPart(partUrl(part)) : null; };
  const uid = row.user_id, folder = `production-${row.id}`;
  if (recipe.type === 'spot') {
    const sounds = [];
    for (const part of parts.filter((p) => p.role.startsWith('sound') && isReady(p.row))) sounds.push({ bytes: await mix.readPart(partUrl(part)), at: part.at === 'end' ? 'end' : 'start' });
    const spot = await mix.mixSpot({ voice: await read('voice'), music: await read('music'), sounds, lead: Number(recipe.lead) || 1.5 });
    const url = await media.store(uid, folder, 'finished.mp3', spot.bytes, 'audio/mpeg', 30000);
    return { url, files: [{ name: recipe.file_name || 'Finished audio', url, seconds: spot.seconds }] };
  }
  if (recipe.type === 'song') {
    const song = await mix.finishSong(await read('music'));
    const [full, short] = await Promise.all([
      media.store(uid, folder, 'song.mp3', song.full.bytes, 'audio/mpeg', 30000),
      media.store(uid, folder, 'song-short.mp3', song.short.bytes, 'audio/mpeg', 30000)
    ]);
    return { url: full, files: [{ name: 'Full song', url: full, seconds: song.full.seconds }, { name: `Short version (${Math.round(song.short.seconds)} s)`, url: short, seconds: song.short.seconds }] };
  }
  if (recipe.type === 'kit') {
    const ready = parts.filter((p) => p.role.startsWith('sound') && isReady(p.row));
    const inputs = [];
    for (const part of ready) inputs.push({ bytes: await mix.readPart(partUrl(part)), loop: Boolean(part.loop) });
    const kit = await mix.finishKit(inputs);
    const files = [];
    for (const [index, part] of ready.entries()) {
      const name = String(part.name || `Sound ${index + 1}`).slice(0, 40);
      const safe = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `sound-${index + 1}`;
      files.push({ name, url: await media.store(uid, folder, `${index + 1}-${safe}.mp3`, kit.sounds[index].bytes, 'audio/mpeg', 30000), seconds: kit.sounds[index].seconds });
    }
    const preview = await media.store(uid, folder, 'preview.mp3', kit.preview.bytes, 'audio/mpeg', 30000);
    return { url: preview, files: [{ name: 'Preview of the whole kit', url: preview, seconds: kit.preview.seconds }, ...files] };
  }
  throw Object.assign(Error('Unknown production.'), { permanent: true });
}

// The background worker's job for one production row.
async function finish(id) {
  let row = (await db(`user_generations?id=eq.${encodeURIComponent(id)}&select=id,user_id,result_url,created_at,meta`))?.[0];
  if (!row || row.meta?.source !== SOURCE || !['processing', 'mix_retry'].includes(row.meta.status)) return { ok: true, skipped: true };
  if (Number(row.meta.mix_lease_until) > Date.now() || Date.parse(row.meta.mix_retry_at) > Date.now()) return { ok: true, busy: true };
  const looked = await check(row);
  if (looked.state === 'failed') { await failProduction(row, looked.parts, looked.reason); return { ok: false, status: 'failed' }; }
  if (looked.state !== 'ready') return { ok: true, waiting: true };
  const lease = crypto.randomUUID(), attempts = Number(row.meta.mix_attempts || 0) + 1;
  const meta = { ...row.meta, status: 'mixing', mix_lease: lease, mix_lease_until: Date.now() + LEASE_MS, mix_attempts: attempts };
  const claimed = await db(`user_generations?id=eq.${row.id}&meta->>status=eq.${row.meta.status}`, { method: 'PATCH', body: JSON.stringify({ meta }) });
  if (!claimed?.length) return { ok: true, already_claimed: true };
  row = { ...row, meta };
  try {
    const result = await build(row, looked.parts);
    await db(`user_generations?id=eq.${row.id}&meta->>mix_lease=eq.${lease}`, { method: 'PATCH', body: JSON.stringify({ result_url: result.url, meta: { ...meta, status: 'ready', result_files: result.files, mix_lease_until: 0, completed_at: new Date().toISOString() } }) });
    return { ok: true, status: 'ready' };
  } catch (error) {
    const last = error.permanent || attempts >= MAX_ATTEMPTS;
    if (last) {
      await db(`user_generations?id=eq.${row.id}&meta->>mix_lease=eq.${lease}`, { method: 'PATCH', body: JSON.stringify({ meta: { ...meta, status: 'failed', failed: true, error: 'mix_failed', mix_error: String(error.message).slice(0, 300), mix_lease_until: 0 } }) });
      await refundParts(looked.parts, 'mix_failed');
      return { ok: false, status: 'failed' };
    }
    await db(`user_generations?id=eq.${row.id}&meta->>mix_lease=eq.${lease}`, { method: 'PATCH', body: JSON.stringify({ meta: { ...meta, status: 'mix_retry', mix_error: String(error.message).slice(0, 300), mix_lease_until: 0, mix_retry_at: new Date(Date.now() + 60000 * attempts).toISOString() } }) });
    return { ok: false, status: 'mix_retry' };
  }
}

// Starts the background worker for a production whose parts may be ready (from the sweep and from the card).
async function nudge(row) {
  if (!row || row.meta?.source !== SOURCE || !['processing', 'mix_retry'].includes(row.meta?.status)) return false;
  const looked = await check(row);
  if (looked.state === 'failed') return failProduction(row, looked.parts, looked.reason);
  if (looked.state !== 'ready' || Number(row.meta.mix_lease_until) > Date.now() || Date.parse(row.meta.mix_retry_at) > Date.now()) return false;
  const site = (process.env.URL || process.env.SITE_BASE || 'https://hansora.co').replace(/\/$/, '');
  const response = await fetch(`${site}/.netlify/functions/audio-production-background`, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', 'x-production-internal': internalToken() },
    body: JSON.stringify({ id: row.id })
  }).catch(() => null);
  return Boolean(response && response.status < 300);
}

// The row that stands for the finished piece, made before its parts are started.
async function create({ userId, runId, kind, title, parts, recipe, credits }) {
  const meta = { run_id: runId, source: SOURCE, kind: 'production', media_type: 'audio', production_kind: kind, status: 'processing', credits, recipe, title,
    parts: parts.map(({ role, run_id, model_id, required, at, loop, name }) => ({ role, run_id, model_id, required, ...(at ? { at } : {}), ...(loop ? { loop } : {}), ...(name ? { name } : {}) })), started_at: new Date().toISOString() };
  const rows = await db('user_generations', { method: 'POST', body: JSON.stringify({ user_id: userId, provider: 'Hansora Music & Sounds', kind: 'audio', prompt: title, meta }) });
  return rows?.[0] || null;
}

module.exports = { create, SOURCE, WAIT_MS, internal, internalToken, check, finish, nudge, build, failProduction, isReady, isFailed };
