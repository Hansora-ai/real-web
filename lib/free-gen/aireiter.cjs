'use strict';
// AIReiter "Muse Video Ext" (muse_video_ext): 10-second video with sound, from text or up to 9 reference images.
// Docs: https://docs.aireiter.com/en/api-reference/videos/muse-video-ext/generation and .../tasks/status
//   POST https://aireiter.com/api/openapi/submit  { model, params: { prompt, image_url?, aspect_ratio? }, out_task_id }
//   POST https://aireiter.com/api/openapi/query   { out_task_id }  ->  status pending | processing | completed | failed
// The docs disagree on where the finished video is (output[].video or output[].url), so both are accepted. Anything
// unclear stays "pending": nothing is ever treated as finished without an https video link.
// Env: AIREITER_API_KEY. Free videos stay off (free_gen_settings.video_enabled) until a real video was checked.
const BASE = () => (process.env.AIREITER_BASE_URL || 'https://aireiter.com').replace(/\/+$/, '');
const MODEL = 'muse_video_ext';
const RATIOS = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3']);
const headers = () => ({ Authorization: `Bearer ${process.env.AIREITER_API_KEY || ''}`, 'Content-Type': 'application/json' });

function outTaskId(runId) {
  const id = String(runId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return id.length ? id : null;
}

async function submit({ runId, prompt, imageUrls = [], aspectRatio }, fetchImpl = fetch) {
  if (!process.env.AIREITER_API_KEY) throw Object.assign(Error('Free video is not configured.'), { rejected: true });
  const id = outTaskId(runId);
  if (!id) throw Object.assign(Error('invalid_run_id'), { rejected: true });
  const params = { prompt: String(prompt) };
  const images = imageUrls.filter((u) => /^https:\/\//.test(u)).slice(0, 9);
  if (images.length) params.image_url = images;
  if (RATIOS.has(aspectRatio)) params.aspect_ratio = aspectRatio;
  // No automatic retry: a repeated submit could create (and bill) a second video.
  const res = await fetchImpl(`${BASE()}/api/openapi/submit`, { method: 'POST', headers: headers(), body: JSON.stringify({ model: MODEL, params, out_task_id: id }), signal: AbortSignal.timeout(25000) });
  const data = await res.json().catch(() => null);
  if (res.ok && data && data.data && data.data.out_task_id === id) return { id };
  const error = Error((data && (data.message || (data.error && data.error.message))) || 'Free video could not be started.');
  error.rejected = [400, 401, 402, 403, 422, 429].includes(res.status);
  throw error;
}

function videoUrls(output) {
  const list = Array.isArray(output) ? output : (output ? [output] : []);
  const urls = [];
  for (const item of list) {
    const value = typeof item === 'string' ? item : (item && (item.video || item.video_url || item.url));
    if (typeof value === 'string' && /^https:\/\//.test(value)) urls.push(value);
  }
  return urls;
}

async function state(id, fetchImpl = fetch) {
  if (!process.env.AIREITER_API_KEY || !id) return { pending: true };
  try {
    const res = await fetchImpl(`${BASE()}/api/openapi/query`, { method: 'POST', headers: headers(), body: JSON.stringify({ out_task_id: id }), signal: AbortSignal.timeout(20000) });
    if (!res.ok) return { pending: true };
    const body = await res.json();
    const data = body && (body.data || body);
    if (!data || (data.out_task_id && data.out_task_id !== id)) return { pending: true };
    const status = String(data.status || '').toLowerCase();
    if (status === 'failed') return { failed: true, error: (data.error && data.error.message) || 'Free video failed. Nothing was used.', code: (data.error && data.error.code) || null };
    const urls = videoUrls(data.output);
    if (status === 'completed' && urls.length) return { done: true, urls: urls.slice(0, 1) };
    return { pending: true };
  } catch {
    return { pending: true };
  }
}

module.exports = { MODEL, submit, state, videoUrls, outTaskId };
