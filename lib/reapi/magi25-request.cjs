'use strict';
// MAGI-2.5 (reAPI, https://reapi.ai/docs/magi-2-5, checked 2027-01-01): one model id, "magi-2.5", on /videos/generations.
//   text-to-video       prompt only
//   image-to-video      image_urls = [first] or [first, last] (21:9 is not allowed here)
//   reference-to-video  omni_reference_task_type "reference" with reference images and/or audio
// 1080p only, 4–30 s, generated audio by default, $0.08 per output second like MAGI-2 (public/magi-pricing.js).
// Reference videos cost extra on MAGI-2.5 ($0.05 per second), so Hansora does not send them to MAGI-2.5: it is used
// in the ChatGPT plugins for photos (Hansora AI, Ads, Photo Animator). The website keeps MAGI-2 (magi-request.cjs).
const pricing = require('../../public/magi-pricing.js');
const {urls} = require('./request.cjs');
const ASPECTS = ['16:9','9:16','1:1','4:3','3:4','21:9'];
function build(body) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt) throw Error('Enter a prompt for MAGI-2.5.');
  if (prompt.length > 15000) throw Error('Use a MAGI-2.5 prompt of up to 15,000 characters.');
  const images = urls(body, 'reference_image_urls', 'image_urls');
  const videos = urls(body, 'reference_video_urls', 'video_urls');
  const audio = urls(body, 'reference_audio_urls', 'audio_urls');
  if (videos.length) throw Error('MAGI-2.5 here takes photos and audio, not reference videos. Use another model for a video reference.');
  if (images.length > 10 || audio.length > 5) throw Error('MAGI-2.5 accepts up to 10 images and 5 audio references.');
  const first = body.first_frame_url || null, last = body.last_frame_url || null;
  if (last && !first) throw Error('A last frame requires a first frame.');
  const frames = [first, last].filter(Boolean);
  if (frames.some(url => typeof url !== 'string' || !/^https:\/\//.test(url))) throw Error('Invalid frame URL.');
  if (frames.length && (images.length || audio.length)) throw Error('MAGI-2.5 frames cannot be combined with reference images or audio.');
  let aspect = String(body.aspect_ratio || body.size || '16:9');
  if (aspect === 'adaptive' || aspect === 'auto') aspect = '16:9';
  if (!ASPECTS.includes(aspect)) throw Error('Unsupported MAGI-2.5 aspect ratio.');
  // From a first frame, 21:9 is refused; the nearest allowed shape is 16:9.
  if (frames.length && aspect === '21:9') aspect = '16:9';
  const quote = pricing.quote({duration: body.duration ?? 5, resolution: body.resolution || '1080p'});
  const payload = {
    model: 'magi-2.5', prompt, duration: quote.duration, resolution: '1080p', aspect_ratio: aspect,
    generate_audio: body.generate_audio !== false && body.audio !== false,
    ...(frames.length ? {image_urls: frames} : {}),
    ...(images.length || audio.length ? {omni_reference_task_type: 'reference'} : {}),
    ...(images.length ? {image_urls: images} : {}), ...(audio.length ? {audio_urls: audio} : {})
  };
  if (body.seed != null) {
    const seed = Number(body.seed);
    if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) throw Error('Invalid MAGI-2.5 seed.');
    payload.seed = seed;
  }
  return {payload, quote, edit: false, media: {image_urls: images, video_urls: [], audio_urls: audio}};
}
module.exports = {build, ASPECTS};
