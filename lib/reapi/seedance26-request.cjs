'use strict';
// Seedance 2.6 and Seedance 2.6 Flash (reAPI, https://reapi.ai/models/seedance-2-6 and /seedance-2-6-flash,
// checked 2026-12-21) on /videos/generations with flat fields: prompt, image_urls, video_urls, audio_urls.
//   2.6:       720p / 1080p / 4k, up to 30 images, 10 videos, 10 audio clips
//   2.6 Flash: 720p / 1080p,      up to 10 images,  5 videos,  5 audio clips
// 4–30 s, seven sizes, generated audio by default. Frames are not documented for 2.6, so only references are sent;
// the prompt can say how to use them. Reference videos and audio are measured on the server (2–30 s each, 30 s per
// kind) before the price is fixed.
const pricing = require('../../public/seedance26-pricing.js');
const {urls} = require('./request.cjs');
const SIZES = ['16:9','9:16','1:1','4:3','3:4','21:9','adaptive'];
const MODELS = {
  'seedance-2-6': {id: 'seedance26', wire: 'seedance-2-6', name: 'Seedance 2.6', images: 30, videos: 10, audio: 10},
  'seedance-2-6-flash': {id: 'seedance26-flash', wire: 'seedance-2-6-flash', name: 'Seedance 2.6 Flash', images: 10, videos: 5, audio: 5}
};
function build(body, version, {inputSeconds = 0} = {}) {
  const model = MODELS[version];
  if (!model) throw Error('Unknown Seedance 2.6 model.');
  const prompt = String(body.prompt || '').trim();
  if (!prompt || prompt.length > 20000) throw Error(`Use a ${model.name} prompt of 1–20,000 characters.`);
  if (body.first_frame_url || body.last_frame_url) throw Error(`${model.name} uses reference images, not first or last frames.`);
  const images = urls(body, 'reference_image_urls', 'image_urls');
  const videos = urls(body, 'reference_video_urls', 'video_urls');
  const audio = urls(body, 'reference_audio_urls', 'audio_urls');
  if (images.length > model.images || videos.length > model.videos || audio.length > model.audio) throw Error(`${model.name} accepts up to ${model.images} images, ${model.videos} videos and ${model.audio} audio references.`);
  let size = String(body.aspect_ratio || body.size || 'adaptive');
  if (size === 'auto') size = 'adaptive';
  if (!SIZES.includes(size)) throw Error(`Unsupported ${model.name} aspect ratio.`);
  const quote = pricing.quote({model: model.id, duration: body.duration ?? 5, resolution: body.resolution || '720p', inputSeconds: videos.length ? inputSeconds : 0});
  const references = images.length || videos.length || audio.length;
  const payload = {
    model: model.wire, prompt, size, resolution: quote.resolution, duration: quote.duration,
    generate_audio: body.generate_audio !== false && body.audio !== false,
    watermark: false, content_filter: true,
    ...(references ? {omni_reference_task_type: 'reference'} : {}),
    ...(images.length ? {image_urls: images} : {}), ...(videos.length ? {video_urls: videos} : {}), ...(audio.length ? {audio_urls: audio} : {})
  };
  return {payload, quote, edit: false, media: {image_urls: images, video_urls: videos, audio_urls: audio}};
}
module.exports = {build, MODELS, SIZES};
