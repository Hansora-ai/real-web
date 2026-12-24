// Hansora Background Changer: replaces the background of the user's video and keeps the people, their movements,
// their lips and their own sound.
//
//   analyze (MCP)  → the video is saved; the MAGI-2 launcher measures its length (a price check, nothing charged)
//                    and every level is priced from it. Saved as scene.json next to the run's files.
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
  if (!width || !height) return '16:9'; // the launcher replaces it with the video's own shape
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

// The scene the prompt is built from: keep whatever is in front as filmed and match the light already on the people.
// (No AI look at the video first: ChatGPT gives up on a tool after about 30 seconds, and that look took 30-40 s.)
export const GENERAL_SCENE = Object.freeze({
  suitable: true, problem: null, summary: '', keep: 'every person and every object in front of the background, as filmed',
  background_now: '', camera: 'as filmed', framing: 'as filmed', light: '', depth: 'a natural distance behind the people',
  contact: '', edges: 'hair and moving hands', suggestions: [], general: true
});

const text = (value, max = 400) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const sceneId = () => crypto.randomBytes(12).toString('hex');
export const SCENE_REF = /^bgc1_[a-f0-9]{24}$/;
const sceneUrl = (userId, id) => `${common.BASE}/storage/v1/object/${encodeURIComponent(process.env.KIE_HISTORY_BUCKET || 'generation-history')}/${[userId, `bgc-${id}`, 'scene.json'].map(encodeURIComponent).join('/')}`;

const DEFAULT_DEPS = { store: media.store };

// The saved video and its length as measured by the model's own launcher → { ok, video_ref, video, prices }.
// Nothing is charged; the price of every level follows from the length.
export async function analyze({ userId, videoUrl, seconds, width = null, height = null }, given = {}) {
  const d = { ...DEFAULT_DEPS, ...given };
  if (!common.mediaURL(videoUrl)) return { ok: false, error: 'video_missing' };
  const length = Number(seconds);
  if (!Number.isFinite(length) || length < MIN_SECONDS - 0.05 || length > MAX_SECONDS + 0.05) return { ok: false, error: 'video_length', seconds: length };
  const video = { seconds: Number(length.toFixed(3)), width, height };
  const id = sceneId();
  const scene = { ...GENERAL_SCENE };
  await d.store(userId, `bgc-${id}`, 'scene.json', Buffer.from(JSON.stringify({ version: 1, user_id: userId, video_url: videoUrl, video, scene, created_at: new Date().toISOString() })), 'application/json');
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
