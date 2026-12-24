// Hansora Background Changer: replaces the background of the user's video and keeps the people, their movements,
// their lips and their own sound.
//
//   analyze (MCP)  → the video is saved, measured and 4 frames are taken (lib/henshin/server-media.cjs); Claude looks
//                    at the frames and describes what must stay, the camera, the light and the depth, and suggests
//                    backgrounds that fit. The result is saved as scene.json next to the run's files (never charged).
//   prompt         → the layered prompt: the foreground locked frame by frame, the camera kept, the new background
//                    built in depth layers with parallax, and its light matched to the light already on the person.
//   start (MCP)    → the chosen model's run-* function (Creem moderation, one charge, refund on failure); the launcher
//                    gives the model a silent copy and the Henshin completion worker puts the original sound back.
//
// Models (owner, Dec 2026): cheap MAGI-2 (1080p), middle HappyWan, top Seedance 2.6; 720p by default where there is a
// choice. Prices are the models' own website prices for the measured length (lib/reapi/*-request.cjs).
import crypto from 'node:crypto';
import common from '../henshin/common.cjs';
import media from '../henshin/server-media.cjs';
import magiRequest from '../reapi/magi-request.cjs';
import happywanRequest from '../reapi/happywan-request.cjs';
import seedance26Request from '../reapi/seedance26-request.cjs';
import { post } from '../motion-studio/claude.mjs';

export const MIN_SECONDS = 4;
export const MAX_SECONDS = 30;
export const SOURCE = 'background-change';

export const TIERS = Object.freeze({
  lite: Object.freeze({ id: 'lite', label: 'Lite', version: 'magi-2', modelId: 'magi-2', name: 'MAGI-2', runner: '/.netlify/functions/run-magi-2', resolutions: ['1080p'], defaultResolution: '1080p', build: magiRequest.build, note: 'the lowest price; good for simple scenes' }),
  standard: Object.freeze({ id: 'standard', label: 'Standard', version: 'happywan', modelId: 'happywan', name: 'HappyWan', runner: '/.netlify/functions/run-happywan', resolutions: ['480p', '720p', '1080p'], defaultResolution: '720p', build: happywanRequest.build, note: 'a true video edit; keeps the person and movement very close to the original' }),
  cinema: Object.freeze({ id: 'cinema', label: 'Cinema', version: 'seedance-2-6', modelId: 'seedance26', name: 'Seedance 2.6', runner: '/.netlify/functions/run-seedance-26', resolutions: ['720p', '1080p', '4k'], defaultResolution: '720p', build: seedance26Request.build, note: 'the best quality for detailed, cinematic backgrounds' })
});
export const TIER_IDS = Object.keys(TIERS);

// The video length each model makes: the source rounded up (4–30 s); the finished video is cut back to the source.
export const outputSeconds = (seconds) => Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, Math.ceil(Number(seconds) - 1e-6)));

// MAGI-2 has no "same as the video" shape: the nearest of its shapes. The others follow the video itself.
const MAGI_SHAPES = [['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['21:9', 21 / 9]];
export function aspectFor(tier, width, height) {
  if (tier !== 'lite') return 'adaptive';
  const ratio = Number(width) / Number(height);
  if (!Number.isFinite(ratio) || ratio <= 0) return '16:9';
  return MAGI_SHAPES.reduce((best, shape) => (Math.abs(Math.log(shape[1] / ratio)) < Math.abs(Math.log(best[1] / ratio)) ? shape : best))[0];
}

// What the launcher will be sent, without the links (also used to price it the same way the launcher does).
export function requestBody(tier, { resolution, seconds, width, height, prompt = 'background change', videoUrl = 'https://example.invalid/v.mp4', imageUrls = [] }) {
  return {
    prompt, resolution, duration: outputSeconds(seconds), aspect_ratio: aspectFor(tier, width, height),
    reference_video_urls: [videoUrl], reference_image_urls: imageUrls, reference_audio_urls: [], generate_audio: false
  };
}

export function cleanChoice(tier, resolution) {
  const t = TIERS[String(tier || 'standard').toLowerCase()];
  if (!t) return { ok: false, error: 'unknown_tier' };
  const res = String(resolution || t.defaultResolution).toLowerCase();
  if (!t.resolutions.includes(res)) return { ok: false, error: 'unknown_resolution', tier: t.id, resolutions: t.resolutions };
  return { ok: true, tier: t.id, resolution: res };
}

// Shown credits for one choice: exactly what the model's launcher will ask for this length.
export function priceFor(tier, resolution, video) {
  const t = TIERS[tier];
  const body = requestBody(tier, { resolution, seconds: video.seconds, width: video.width, height: video.height });
  return t.build(body, t.version, { inputSeconds: Number(video.seconds) }).quote.displayedCredits;
}
export function priceTable(video) {
  return TIER_IDS.map((id) => ({
    tier: id, label: TIERS[id].label, about: TIERS[id].note, default_resolution: TIERS[id].defaultResolution,
    prices: Object.fromEntries(TIERS[id].resolutions.map((res) => [res, priceFor(id, res, video)]))
  }));
}

// ---------- understanding the video ----------

const ANALYSIS_MODEL = 'claude-opus-5-5';
const ANALYSIS_TIMEOUT_MS = 32000;
const PROVIDERS = [
  { name: 'reapi', key: () => process.env.REAPI_API_KEY || process.env.REAPI_KEY || '', url: () => process.env.MOTION_STUDIO_REAPI_URL || 'https://api.reapi.ai/v1/messages', headers: (k) => ({ 'x-api-key': k }), extra: { stream: true, output_config: { effort: 'low' } } },
  { name: 'kie', key: () => process.env.KIE_API_KEY || process.env.KIEAI_API_KEY || '', url: () => process.env.MOTION_STUDIO_KIE_URL || 'https://api.kie.ai/claude/v1/messages', headers: (k) => ({ Authorization: `Bearer ${k}` }), extra: { stream: false } }
];

export const ANALYSIS_SYSTEM = `You are a senior VFX compositor. You get frames from one short video (in time order) and plan how to replace its background with a new one while everything in front stays exactly as filmed.
Answer with ONE JSON object only, no other text, with these keys (short, concrete English; describe, never identify or name real people):
"suitable": true unless the background cannot be changed (no real filmed scene, e.g. a screen recording, slides, a still image or pure animation).
"problem": null, or one short sentence why it is not suitable.
"summary": one sentence: what the video shows.
"keep": everything that must stay exactly as filmed: each person (clothes, hair, accessories) and each object they hold, touch, sit on or stand behind (desk, microphone, chair, product).
"background_now": what is behind them now.
"camera": how the camera is placed and moves (tripod / handheld / selfie; static, pan, tilt, walk, zoom).
"framing": shot size, camera height and angle, lens feel (wide / normal / tele).
"light": the light falling on the people: direction, hardness, colour temperature, brightness, any coloured light.
"depth": how far behind the people the new background should start and how sharp it should be (e.g. "shallow focus, background 2-4 m, softly blurred").
"contact": where the people or objects touch a floor, table or seat and which shadows the new background needs; or "none visible".
"edges": hard parts for a clean cut (loose hair, fast hands, glasses, transparent or moving objects); or "none".
"suggestions": exactly 3 objects {"title": 2-4 words, "description": one vivid sentence of a background that fits THIS camera angle, light direction and mood, with near, middle and far details for depth}. Make them different from each other and from the current background; nothing with readable text, logos or other people in focus.`;

function analysisRequest(frames, note) {
  const content = [];
  frames.forEach((frame, i) => {
    content.push({ type: 'text', text: `Frame ${i + 1} at ${frame.at.toFixed(1)} s` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(frame.bytes).toString('base64') } });
  });
  content.push({ type: 'text', text: `${note ? `What the user said they want: ${note.slice(0, 600)}\n` : ''}Return the JSON object now.` });
  return [{ role: 'user', content }];
}

const text = (value, max = 400) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export function parseAnalysis(raw) {
  const source = String(raw || '');
  const start = source.indexOf('{'), end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let data;
  try { data = JSON.parse(source.slice(start, end + 1)); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  const suggestions = (Array.isArray(data.suggestions) ? data.suggestions : [])
    .map((s) => ({ title: text(s?.title, 60), description: text(s?.description, 400) }))
    .filter((s) => s.title && s.description).slice(0, 3);
  const scene = {
    suitable: data.suitable !== false, problem: data.suitable === false ? text(data.problem, 300) || 'This video has no filmed background to change.' : null,
    summary: text(data.summary, 300), keep: text(data.keep, 600), background_now: text(data.background_now, 300),
    camera: text(data.camera, 300), framing: text(data.framing, 300), light: text(data.light, 400), depth: text(data.depth, 300),
    contact: text(data.contact, 300), edges: text(data.edges, 300), suggestions
  };
  if (!scene.keep && !scene.summary) return null;
  return scene;
}

async function askClaude(frames, note, { postImpl = post, deadline = Date.now() + ANALYSIS_TIMEOUT_MS } = {}) {
  let lastError = null;
  for (const provider of PROVIDERS) {
    const key = provider.key();
    if (!key) continue;
    const left = deadline - Date.now();
    if (left < 6000) break;
    try {
      const { stream, output_config: config, ...rest } = provider.extra;
      const answer = await postImpl(provider.url(), provider.headers(key), { model: ANALYSIS_MODEL, max_tokens: 2500, system: ANALYSIS_SYSTEM, messages: analysisRequest(frames, note), stream, ...(config ? { output_config: config } : {}), ...rest }, left);
      const raw = (answer?.content || []).filter((part) => part?.type === 'text').map((part) => part.text).join('');
      const scene = parseAnalysis(raw);
      if (scene) return scene;
      lastError = new Error(`${provider.name}: unreadable analysis`);
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error('analysis_unavailable');
}

// When Claude cannot be reached in time, the change still works with general instructions (the prompt says to keep
// whatever is in front as filmed and to match the existing light), just without the video-specific details.
export const GENERAL_SCENE = Object.freeze({
  suitable: true, problem: null, summary: '', keep: 'every person and every object in front of the background, as filmed',
  background_now: '', camera: 'as filmed', framing: 'as filmed', light: '', depth: 'a natural distance behind the people',
  contact: '', edges: 'hair and moving hands', suggestions: [], general: true
});

const sceneId = () => crypto.randomBytes(12).toString('hex');
export const SCENE_REF = /^bgc1_[a-f0-9]{24}$/;
const sceneUrl = (userId, id) => `${common.BASE}/storage/v1/object/${encodeURIComponent(process.env.KIE_HISTORY_BUCKET || 'generation-history')}/${[userId, `bgc-${id}`, 'scene.json'].map(encodeURIComponent).join('/')}`;

const DEFAULT_DEPS = { frames: (url) => media.videoFrames(url, { count: 4, min: MIN_SECONDS, max: MAX_SECONDS }), ask: askClaude, store: media.store, fetchImpl: (...a) => fetch(...a) };

// The saved video → { ok, video_ref, video: {seconds,width,height,has_sound}, scene, prices } or { ok:false, error }.
export async function analyze({ userId, videoUrl, note = '', deadline = Date.now() + 45000 }, given = {}) {
  const d = { ...DEFAULT_DEPS, ...given };
  if (!common.mediaURL(videoUrl)) return { ok: false, error: 'video_missing' };
  let probe;
  try { probe = await d.frames(videoUrl); } catch (error) {
    if (error?.code === 'video_length') return { ok: false, error: 'video_length', seconds: error.seconds };
    if (error?.code === 'no_video') return { ok: false, error: 'video_missing' };
    if (/exceeds/i.test(String(error?.message))) return { ok: false, error: 'video_too_large' };
    throw error;
  }
  const video = { seconds: Number(probe.seconds.toFixed(3)), width: probe.width, height: probe.height, has_sound: !!probe.hasAudio };
  let scene;
  try { scene = await d.ask(probe.frames, text(note, 600), { deadline: Math.min(deadline, Date.now() + ANALYSIS_TIMEOUT_MS) }); } catch (error) {
    console.warn('background_changer_analysis_failed', String(error?.message || error).slice(0, 200));
    scene = { ...GENERAL_SCENE };
  }
  const id = sceneId();
  const saved = { version: 1, user_id: userId, video_url: videoUrl, video, scene, created_at: new Date().toISOString() };
  await d.store(userId, `bgc-${id}`, 'scene.json', Buffer.from(JSON.stringify(saved)), 'application/json');
  return { ok: true, video_ref: `bgc1_${id}`, video, scene, prices: priceTable(video) };
}

export async function readScene(userId, ref, { fetchImpl = fetch } = {}) {
  if (!SCENE_REF.test(String(ref || ''))) return null;
  const response = await fetchImpl(sceneUrl(userId, ref.slice(5)), { headers: { apikey: common.KEY, Authorization: `Bearer ${common.KEY}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!response?.ok) return null;
  const saved = await response.json().catch(() => null);
  if (!saved || saved.version !== 1 || saved.user_id !== userId || !common.mediaURL(saved.video_url)) return null;
  return saved;
}

// ---------- the layered prompt ----------

const sentence = (value) => { const v = text(value, 600).replace(/[.\s]+$/, ''); return v ? `${v}.` : ''; };
export function buildPrompt(scene, { background = '', hasImage = false } = {}) {
  const s = scene || GENERAL_SCENE;
  const wanted = text(background, 1500);
  const lock = 'Most important: @Video 1 is the source. Follow it frame by frame. Every person and everything in front of the background stays exactly as filmed: same face and identity, hair, skin, clothes, body, pose, gestures, lip and mouth movements, eye direction, position and size in the frame, and timing. Only the background behind them changes.';
  return [
    lock,
    `Keep exactly: ${sentence(s.keep)}`,
    `Camera: keep the camera of @Video 1 unchanged${s.camera && s.camera !== 'as filmed' ? ` (${text(s.camera, 300)})` : ''}${s.framing && s.framing !== 'as filmed' ? `; ${text(s.framing, 300)}` : ''}. No new cuts, zooms, angles or reframing.`,
    [
      'New background:',
      hasImage ? 'use @Image 1 as the new environment: its place, colours, materials and mood. Do not copy any person or text from @Image 1.' : '',
      wanted ? sentence(wanted) : '',
      s.background_now ? `It fully replaces the old background (${text(s.background_now, 200)}).` : ''
    ].filter(Boolean).join(' '),
    `Depth: build the new background in layers, near, middle and far, so it has real depth; ${text(s.depth, 300) || 'a natural distance behind the people'}. When the camera moves, the background moves with matching parallax: near parts shift more than far ones. Focus and blur of the background match the lens of @Video 1.`,
    `Light: keep the light on the people as filmed${s.light ? ` (${text(s.light, 400)})` : ''}. Light the new background from the same direction, with the same colour temperature, brightness and contrast, so the people sit naturally in it, with a subtle matching rim light on their edges.${s.contact && !/^none/i.test(s.contact) ? ` Ground them with soft contact shadows: ${text(s.contact, 300)}` : ' Add soft contact shadows wherever they touch a surface.'}`,
    `Edges: clean, natural edges on ${text(s.edges, 300) && !/^none/i.test(s.edges) ? text(s.edges, 300) : 'hair, hands and moving parts'}, with no halo, outline, colour spill or flicker.`,
    'The new background stays stable and consistent in every frame: no flicker, warping, morphing or extra people. No added text, logos or watermarks.',
    lock
  ].filter(Boolean).join('\n\n');
}

// ---------- start ----------

const uploadsOk = (url) => common.mediaURL(url);
// The prepared run, ready for the launcher: tier, resolution, price and the request body.
export function plan(saved, { tier, resolution, background = '', imageUrl = '' }) {
  const choice = cleanChoice(tier, resolution);
  if (!choice.ok) return choice;
  if (!saved?.scene?.suitable) return { ok: false, error: 'not_suitable', problem: saved?.scene?.problem || '' };
  const wanted = text(background, 1500);
  if (!wanted && !imageUrl) return { ok: false, error: 'background_missing' };
  if (imageUrl && !uploadsOk(imageUrl)) return { ok: false, error: 'background_image_invalid' };
  const prompt = buildPrompt(saved.scene, { background: wanted, hasImage: !!imageUrl });
  const body = requestBody(choice.tier, { resolution: choice.resolution, seconds: saved.video.seconds, width: saved.video.width, height: saved.video.height, prompt, videoUrl: saved.video_url, imageUrls: imageUrl ? [imageUrl] : [] });
  const credits = priceFor(choice.tier, choice.resolution, saved.video);
  const t = TIERS[choice.tier];
  return { ok: true, tier: choice.tier, resolution: choice.resolution, credits, model: t, prompt, body: { ...body, background_change: true, background_tier: choice.tier, source_video_duration: saved.video.seconds } };
}

// ---------- a background picture made for this video (Nano Banana 3) ----------

export const BACKGROUND_IMAGE_MODEL = 'nano-banana-3';
export const BACKGROUND_IMAGE_RESOLUTION = '2K';
const IMAGE_SHAPES = [['1:1', 1], ['2:3', 2 / 3], ['3:2', 3 / 2], ['3:4', 3 / 4], ['4:3', 4 / 3], ['4:5', 4 / 5], ['5:4', 5 / 4], ['9:16', 9 / 16], ['16:9', 16 / 9], ['21:9', 21 / 9]];
export function imageAspect(width, height) {
  const ratio = Number(width) / Number(height);
  if (!Number.isFinite(ratio) || ratio <= 0) return '16:9';
  return IMAGE_SHAPES.reduce((best, shape) => (Math.abs(Math.log(shape[1] / ratio)) < Math.abs(Math.log(best[1] / ratio)) ? shape : best))[0];
}
// An empty background plate seen from the video's camera, lit like the person in it, so it fits when composited.
export function backgroundImagePrompt(scene, description) {
  const s = scene || GENERAL_SCENE;
  return [
    `Photorealistic empty background plate for a video composite: ${sentence(description)}`,
    `Seen from the same camera as the video${s.framing && s.framing !== 'as filmed' ? `: ${text(s.framing, 300)}` : ''}, so a person can stand in front of it naturally.`,
    s.light ? `Light comes from the same direction with the same colour and softness as on the person: ${sentence(s.light)}` : 'Natural, soft, believable light.',
    `Clear depth with near, middle and far layers; ${text(s.depth, 300) || 'a natural distance behind where the person stands'}.`,
    'No people, no animals in the foreground, no readable text, no logos, no watermark. Leave the centre where the person will be free of large objects.'
  ].join(' ');
}
