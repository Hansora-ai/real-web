'use strict';
// Background Change and Video Relight on MAGI-2.5 (reAPI), 1080p only, 30% margin on the new video's and the uploaded
// video's seconds (public/magi25-pricing.js quoteEdit). MAGI-2.5 has no edit mode: it makes a new video from the
// reference video, so the prompt says explicitly what to keep and what to change. The uploaded video goes to the model
// as it is, with its sound. The same sound is also saved, and the Henshin completion worker puts it on the finished
// video (finish_video). Results are checked by henshin-check → reapi check.
const crypto = require('node:crypto');
const { BASE, KEY, auth, db, json, validate } = require('../henshin/common.cjs');
const { transition, callbackToken } = require('./billing.cjs');
const client = require('./client.cjs');
const { generationId } = require('./launch.cjs');
const { build, ASPECTS } = require('./magi25-request.cjs');
const pricing = require('../../public/magi25-pricing.js');

// reAPI takes reference videos up to 50 MB.
const MAX_VIDEO_MB = 48;

// "Keep the character" is said first and again last: video models follow the start and the end of a prompt most.
function backgroundPrompt({ prompt, image_urls: urls = [] }) {
  const imageCount = urls.length;
  const images = Array.from({ length: imageCount }, (_, i) => `reference image ${i + 1}`).join(', ');
  return [
    'Keep every person and character from the reference video exactly the same. Only change the background.',
    `New background: ${prompt.trim()}`,
    images ? `Use ${images} only to see what the new background looks like. Never copy people or characters from ${imageCount > 1 ? 'these images' : 'this image'}.` : '',
    'Keep exactly as in the reference video, frame by frame: identity, face, hair, skin, body, clothing, accessories and the objects they hold or touch; every movement, gesture and facial expression; lip and mouth movements on the same frames; position and size in the frame; camera angle, camera movement, framing, cuts and timing.',
    'Do not add, remove, replace or restyle any person. The new background follows the original camera movement and perspective, with natural light, shadows and clean edges around the people.',
    'Most important: the characters, their faces and their lip movements stay unchanged. Only the background is new.'
  ].filter(Boolean).join('\n\n');
}

// The page sends its chosen preset (name and text) and the user's own note next to the prompt.
function relightPrompt(body) {
  const imageCount = body.image_urls?.length || 0, images = Array.from({ length: imageCount }, (_, i) => `reference image ${i + 1}`).join(', ');
  const light = [...new Set([body.lighting_preset, body.lighting_prompt, body.user_lighting_note, body.prompt].map(text => String(text || '').trim()).filter(Boolean))].join('. ');
  return [
    'Keep everything from the reference video exactly the same: people, objects and background. Only change the lighting.',
    `New lighting: ${light}`,
    images ? `Use ${images} only as lighting examples: light direction, color temperature, exposure, contrast, shadows and reflections. Never copy their people, objects, backgrounds or composition.` : '',
    'Keep exactly as in the reference video, frame by frame: identity, face, hair, skin texture, body, clothing, objects and the place; every movement, gesture and facial expression; lip and mouth movements on the same frames; position and size in the frame; camera angle, camera movement, framing, cuts and timing.',
    'Do not add, remove, replace or restyle any person, object or part of the background. The light is realistic and stays the same through the whole video, without flicker.',
    'Most important: the people, their faces, their lip movements and the scene stay unchanged. Only light, color mood, shadows and highlights are new.'
  ].filter(Boolean).join('\n\n');
}

const TOOLS = {
  'background-change': { name: 'Background Change', prompt: backgroundPrompt },
  'video-relight': { name: 'Video Relight', prompt: relightPrompt }
};

// MAGI-2.5 has no automatic shape: the closest supported one to the source video.
function closestAspect(width, height) {
  const ratio = Math.log(width / height);
  if (!Number.isFinite(ratio)) return '16:9';
  const distance = aspect => { const [w, h] = aspect.split(':').map(Number); return Math.abs(ratio - Math.log(w / h)); };
  return ASPECTS.reduce((best, aspect) => distance(aspect) < distance(best) ? aspect : best);
}

function responseFor(row, extra = {}) {
  const m = row.meta;
  return { ok: m.status !== 'failed', submitted: true, already_submitted: true, taskId: m.task_id, checker: m.checker, run_id: m.run_id, row_id: row.id, status: m.status, result_url: row.result_url, debited: m.charged_cost, refunded: !!m.refunded, ...extra };
}

function handler(feature, deps = {}) {
  const tool = TOOLS[feature];
  if (!tool) throw Error('Unknown video tool.');
  const d = { auth, db, transition, submit: payload => client.submit(payload), prepareSource: (...args) => require('../henshin/server-media.cjs').prepareSource(...args), ...deps };
  return async event => {
    if (event.httpMethod === 'OPTIONS') return json(204, {});
    if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'Use POST.' });
    let id, user, reserved, acceptedTask, submissionStarted = false;
    try {
      if (!BASE || !KEY || !process.env.REAPI_API_KEY) throw Object.assign(Error('reAPI service is not configured.'), { status: 503 });
      user = await d.auth(event);
      const body = JSON.parse(event.body || '{}');
      if ((body.uid && body.uid !== user.id) || (body.user_id && body.user_id !== user.id)) throw Object.assign(Error('Account mismatch.'), { status: 403 });
      if (typeof body.run_id !== 'string' || body.run_id.length < 8 || body.run_id.length > 160) throw Error('Invalid run identifier.');
      id = generationId(user.id, body.run_id);
      const existing = (await d.db(`user_generations?user_id=eq.${user.id}&meta->>run_id=eq.${encodeURIComponent(body.run_id)}&select=id,meta,result_url`))?.[0];
      if (existing) return json(200, responseFor(existing));
      const claimed = Number(body.source_video_duration);
      if (!Number.isFinite(claimed) || claimed < 4 || claimed > 30.0001) throw Error('Upload a video 4–30 seconds long.');
      if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 1200) throw Error('Enter a valid editing instruction.');
      // Pages and apps opened before the change still offer 720p: they get 1080p.
      if (body.resolution != null && !['720p', '1080p'].includes(body.resolution)) throw Error(`${tool.name} makes 1080p videos.`);
      validate({ ...body, resolution: '1080p', mode: 'edit', source_video_duration: Math.min(30, claimed) });
      if (body.image_urls.length > 10) throw Error(`${tool.name} accepts up to 10 reference images.`);
      const prepared = await d.prepareSource(body.video_url, { uid: user.id, id: id + '-' + crypto.randomUUID(), keepAudio: true, maxMB: 100, maxVideoMB: MAX_VIDEO_MB, withSound: true });
      const seconds = prepared.seconds;
      const quote = pricing.quoteEdit({ inputSeconds: seconds });
      // An older page with a higher price gets today's lower one; a lower price is never raised without asking.
      if (!(Number(body.expected_credits) >= quote.displayedCredits)) return json(409, { ok: false, error: 'The price changed. Refresh the page, review the new price and generate again.', input_seconds: seconds, displayed_credits: quote.displayedCredits });
      const { payload } = build({
        prompt: tool.prompt(body), duration: quote.duration, resolution: '1080p',
        aspect_ratio: closestAspect(prepared.width, prepared.height), generate_audio: false,
        reference_video_urls: [prepared.videoURL], reference_image_urls: body.image_urls
      }, 'magi-2-5', { inputSeconds: seconds });
      const meta = {
        source: 'reapi', engine: `${feature}-magi`, model: payload.model, model_id: 'magi-2-5', run_id: body.run_id, status: 'pending', checker: 'henshin-check',
        resolution: quote.resolution, duration: payload.duration, aspect_ratio: payload.aspect_ratio, source_video_duration: seconds, charged_duration: quote.duration,
        billed_seconds: quote.billedSeconds, refund_amount: quote.internalCredits, reference_video_urls: payload.video_urls, reference_image_urls: payload.image_urls || [], reference_audio_urls: [],
        // The Henshin marker is what its protected audio worker accepts; tool_feature keeps the job in this feature's history.
        source_feature: 'henshin', tool_feature: feature, audio_strategy: 'original', mode: 'edit', user_prompt: body.prompt.trim(), keep_audio: true,
        video_url: body.video_url, source_audio_url: prepared.audioURL, generate_audio: false, finish_video: true, source_width: prepared.width, source_height: prepared.height
      };
      reserved = await d.transition('reserve', id, user.id, { provider: tool.name, prompt: body.prompt.trim(), meta });
      if (!reserved.created) return json(200, responseFor(reserved.row));
      const site = (process.env.DEPLOY_PRIME_URL || process.env.SITE_BASE || process.env.URL || 'https://hansora.co').replace(/\/+$/, '');
      payload.webhook_url = `${site}/.netlify/functions/henshin-check?uid=${encodeURIComponent(user.id)}&run_id=${encodeURIComponent(body.run_id)}&token=${callbackToken(user.id, id)}`;
      submissionStarted = true;
      acceptedTask = (await d.submit(payload)).id;
      const saved = await d.transition('attach', id, user.id, { task_id: acceptedTask });
      return json(201, responseFor(saved.row, { already_submitted: false, credits: reserved.credits }));
    } catch (error) {
      if (reserved?.created) {
        if (submissionStarted && !error.rejected) {
          const latest = await d.transition(acceptedTask ? 'attach' : 'uncertain', id, user.id, acceptedTask ? { task_id: acceptedTask } : {}).catch(() => null);
          return json(202, responseFor(latest?.row || reserved.row, { ...(acceptedTask ? { taskId: acceptedTask } : {}), already_submitted: false, submission_uncertain: !latest?.row?.meta?.task_id, message: 'Submission is being confirmed. Check this generation before submitting another request.' }));
        }
        await d.transition('fail', id, user.id, { error: error.message }).catch(() => {});
      }
      return json(error.status || 400, { ok: false, error: error.message });
    }
  };
}

module.exports = { handler, backgroundPrompt, relightPrompt, closestAspect, TOOLS };
