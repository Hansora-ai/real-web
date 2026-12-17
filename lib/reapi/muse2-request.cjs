'use strict';
// Muse Video 2 (Meta, reAPI, https://reapi.ai/docs/muse-video-2, checked 2026-12-17): model "muse-video-2" on
// /videos/generations. A prompt is always required. Text only, or 1–10 photos (PNG/JPEG/WebP, together at most
// 11 MiB): with photos the first one opens the clip and the others are references (the default mode, no
// generation_type). 720p only, 4–30 s, eight aspect ratios plus auto, sound always on. Billed per output second;
// photos are free. The provider's content filter stays on.
const pricing = require('../../public/muse2-pricing.js');
const {urls} = require('./request.cjs');
const ASPECTS = ['auto','16:9','9:16','1:1','4:3','3:4','3:2','2:3','21:9'];
function build(body) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt) throw Error('Enter a prompt for Muse Video 2.');
  if (prompt.length > 20000) throw Error('Use a Muse Video 2 prompt of up to 20,000 characters.');
  const images = urls(body, 'reference_image_urls', 'image_urls');
  if (images.length > 10) throw Error('Muse Video 2 accepts up to 10 photos.');
  if (urls(body, 'reference_video_urls', 'video_urls').length || urls(body, 'reference_audio_urls', 'audio_urls').length) throw Error('Muse Video 2 accepts photos only.');
  let aspect = String(body.aspect_ratio || body.size || 'auto');
  if (aspect === 'adaptive') aspect = 'auto';
  if (!ASPECTS.includes(aspect)) throw Error('Unsupported Muse Video 2 aspect ratio.');
  const quote = pricing.quote({duration: body.duration ?? 10, resolution: body.resolution || '720p'});
  const payload = {
    model: 'muse-video-2', prompt, aspect_ratio: aspect, duration: quote.duration, resolution: '720p',
    ...(images.length ? {image_urls: images} : {}), content_filter: true
  };
  return {payload, quote, edit: false, media: {image_urls: images, video_urls: [], audio_urls: []}};
}
module.exports = {build, ASPECTS};
