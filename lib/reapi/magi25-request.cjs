'use strict';
// MAGI-2.5 (reAPI, https://reapi.ai/docs/magi-2-5, checked 2027-01-01): one model for every mode on /videos/generations.
//   text              prompt only
//   frames            image_urls = [first] or [first, last]; without aspect_ratio it follows the first frame; no 21:9
//   references        omni_reference_task_type "reference" with images, videos or audio (videos and audio 2–30 s each,
//                     30 s together per kind). reAPI takes up to 50 images, we offer 30 like Seedance 2.6.
// 1080p only, 4–30 s, the prompt is always required, unknown fields are refused. Price: public/magi25-pricing.js.
const pricing = require('../../public/magi25-pricing.js');
const {urls} = require('./request.cjs');
const ASPECTS = ['16:9','9:16','1:1','4:3','3:4','21:9'];
function build(body, version, {inputSeconds = 0} = {}) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt || prompt.length > 15000) throw Error('Use a MAGI-2.5 prompt of 1–15,000 characters.');
  const images = urls(body, 'reference_image_urls', 'image_urls');
  const videos = urls(body, 'reference_video_urls', 'video_urls');
  const audio = urls(body, 'reference_audio_urls', 'audio_urls');
  if (images.length > 30 || videos.length > 10 || audio.length > 10) throw Error('MAGI-2.5 accepts up to 30 images, 10 videos and 10 audio references.');
  const first = body.first_frame_url || null, last = body.last_frame_url || null;
  if (last && !first) throw Error('A last frame requires a first frame.');
  const frames = [first, last].filter(Boolean);
  if (frames.some(url => typeof url !== 'string' || !/^https:\/\//.test(url))) throw Error('Invalid frame URL.');
  const references = images.length || videos.length || audio.length;
  if (frames.length && references) throw Error('MAGI-2.5 frames cannot be combined with reference images, videos or audio.');
  let aspect = String(body.aspect_ratio || body.size || 'auto');
  if (aspect === 'adaptive') aspect = 'auto';
  if (aspect !== 'auto' && !ASPECTS.includes(aspect)) throw Error('Unsupported MAGI-2.5 aspect ratio.');
  if (frames.length && aspect === '21:9') throw Error('MAGI-2.5 does not make 21:9 videos from a first frame. Choose another size.');
  const quote = pricing.quote({duration: body.duration ?? 5, resolution: body.resolution || '1080p', inputSeconds: videos.length ? inputSeconds : 0});
  const payload = {
    model: 'magi-2.5', prompt, duration: quote.duration, resolution: '1080p', ...(aspect === 'auto' ? {} : {aspect_ratio: aspect}),
    generate_audio: body.generate_audio !== false && body.audio !== false, content_filter: true,
    ...(references ? {omni_reference_task_type: 'reference'} : {}),
    ...(frames.length ? {image_urls: frames} : {}),
    ...(images.length ? {image_urls: images} : {}), ...(videos.length ? {video_urls: videos} : {}), ...(audio.length ? {audio_urls: audio} : {})
  };
  if (body.seed != null) {
    const seed = Number(body.seed);
    if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) throw Error('Invalid MAGI-2.5 seed.');
    payload.seed = seed;
  }
  return {payload, quote, edit: false, media: {image_urls: images, video_urls: videos, audio_urls: audio}};
}
module.exports = {build, ASPECTS};
