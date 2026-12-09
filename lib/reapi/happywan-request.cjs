'use strict';
// HappyWan (reAPI, https://reapi.ai/docs/happywan, checked 2026-12-08): one model on /videos/generations.
//   text-to-video       prompt only, reference_task_type "auto"
//   first/last frame    first_frame and/or last_frame, "auto"; never mixed with references
//   reference-to-video  up to 50 images and 10 audio clips (each 2–45 s, combined ≤ 45 s), "reference"
//   video edit          one uploaded video (2–45 s) + optional images/audio, "edit": ratio "adaptive", duration -1
// A user who uploads a video wants that video changed, so any request with a video is an edit (owner, 9 Dec).
// 480P / 720P / 1080P, 2–45 s, seven ratios including "adaptive", generated audio by default. Billed per second at the
// chosen resolution, plus the reference videos' seconds; images and audio are free. Unknown fields can fail a reAPI
// task, so only documented fields are sent.
const pricing = require('../../public/happywan-pricing.js');
const {urls} = require('./request.cjs');
const RATIOS = ['adaptive','21:9','16:9','4:3','1:1','3:4','9:16'];
function build(body, _version, {inputSeconds = 0} = {}) {
  const prompt = String(body.prompt || '').trim();
  if (prompt.length > 25000) throw Error('Use a HappyWan prompt of up to 25,000 characters.');
  const images = urls(body, 'reference_image_urls', 'image_urls');
  const videos = urls(body, 'reference_video_urls', 'video_urls');
  const audio = urls(body, 'reference_audio_urls', 'audio_urls');
  if (images.length > 50 || audio.length > 10) throw Error('HappyWan accepts up to 50 images and 10 audio references.');
  if (videos.length > 1) throw Error('HappyWan edits one video at a time. Upload a single video.');
  const edit = videos.length === 1;
  const first = body.first_frame_url || null, last = body.last_frame_url || null;
  if ([first, last].some(url => url && (typeof url !== 'string' || !/^https:\/\//.test(url)))) throw Error('Invalid frame URL.');
  const frames = [first && {type:'first_frame', url:first}, last && {type:'last_frame', url:last}].filter(Boolean);
  if (frames.length && (images.length || videos.length || audio.length)) throw Error('HappyWan frames cannot be combined with reference images, videos or audio.');
  const references = images.length || videos.length || audio.length;
  if (!frames.length && !references && !prompt) throw Error('Enter a prompt for HappyWan.');
  if (edit && !prompt) throw Error('Describe what HappyWan should change in your video.');
  let ratio = String(body.aspect_ratio || body.ratio || body.size || 'adaptive');
  if (ratio === 'auto') ratio = 'adaptive';
  if (!RATIOS.includes(ratio)) throw Error('Unsupported HappyWan aspect ratio.');
  // An edit keeps the video's shape and length (HappyWan requires "adaptive" and -1 for edits).
  if (edit) ratio = 'adaptive';
  const quote = pricing.quote({duration: body.duration ?? 5, resolution: body.resolution || '720p', inputSeconds, edit});
  const media = [...frames,
    ...images.map(url => ({type:'reference_image', url})), ...videos.map(url => ({type:'reference_video', url})), ...audio.map(url => ({type:'reference_audio', url}))];
  const payload = {
    model: 'happywan', ...(prompt ? {prompt} : {}), ...(media.length ? {media} : {}),
    reference_task_type: edit ? 'edit' : references ? 'reference' : 'auto',
    resolution: quote.resolution.toUpperCase(), ratio, duration: edit ? -1 : quote.duration,
    audio: body.generate_audio !== false && body.audio !== false, watermark: false
  };
  return {payload, quote, edit, media: {image_urls: images, video_urls: videos, audio_urls: audio}};
}
module.exports = {build, RATIOS};
