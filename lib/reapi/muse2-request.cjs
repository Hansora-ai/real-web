'use strict';
// Muse Video 2 (Meta, reAPI, https://reapi.ai/docs/muse-video-2.md, checked 2026-12-22): model "muse-video-2" on
// /videos/generations. A prompt is always required. 720p only, 4–30 s, eight aspect ratios plus auto, sound always
// on. Billed per output second whatever the mode or references (public/muse2-pricing.js). Modes used here:
//   text only; a first frame; a first and last frame; or references: up to 20 images (frames included), 5 videos and
//   5 audio clips (generation_type "reference"). Frames cannot be combined with references. The provider's content
//   filter stays on. Edit and extend are not offered yet.
const pricing = require('../../public/muse2-pricing.js');
const {urls} = require('./request.cjs');
const ASPECTS = ['auto','16:9','9:16','1:1','4:3','3:4','3:2','2:3','21:9'];
function build(body) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt) throw Error('Enter a prompt for Muse Video 2.');
  if (prompt.length > 20000) throw Error('Use a Muse Video 2 prompt of up to 20,000 characters.');
  const first = String(body.first_frame_url || '').trim(), last = String(body.last_frame_url || '').trim();
  const images = urls(body, 'reference_image_urls', 'image_urls');
  const videos = urls(body, 'reference_video_urls', 'video_urls');
  const audio = urls(body, 'reference_audio_urls', 'audio_urls');
  if (last && !first) throw Error('Muse Video 2 needs a first frame to use a last frame.');
  if (first && (images.length || videos.length || audio.length)) throw Error('Muse Video 2 frames cannot be combined with references.');
  if (images.length > 20 || videos.length > 5 || audio.length > 5) throw Error('Muse Video 2 accepts up to 20 images, 5 videos and 5 audio references.');
  let aspect = String(body.aspect_ratio || body.size || 'auto');
  if (aspect === 'adaptive') aspect = 'auto';
  if (!ASPECTS.includes(aspect)) throw Error('Unsupported Muse Video 2 aspect ratio.');
  const quote = pricing.quote({duration: body.duration ?? 10, resolution: body.resolution || '720p'});
  const mode = first ? {generation_type: last ? 'first_last' : 'first_frame', first_frame: first, ...(last ? {last_frame: last} : {})}
    : images.length || videos.length || audio.length ? {generation_type: 'reference', ...(images.length ? {image_urls: images} : {}), ...(videos.length ? {reference_videos: videos} : {}), ...(audio.length ? {reference_audios: audio} : {})}
    : {};
  const payload = {model: 'muse-video-2', prompt, aspect_ratio: aspect, duration: quote.duration, resolution: '720p', ...mode, content_filter: true};
  return {payload, quote, edit: false, media: {image_urls: [first, last, ...images].filter(Boolean), video_urls: videos, audio_urls: audio}};
}
module.exports = {build, ASPECTS};
