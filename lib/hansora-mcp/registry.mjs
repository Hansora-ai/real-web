import catalog from '../hansora-catalog/catalog.cjs';
import seedancePricing from '../../public/seedance-pricing.js';
import wanPricing from '../../public/wan-pricing.js';
import kling4Pricing from '../../public/kling4-pricing.js';
import magiPricing from '../../public/magi-pricing.js';
import magi25Pricing from '../../public/magi25-pricing.js';
import musePricing from '../../public/muse2-pricing.js';
import happyWanPricing from '../../public/happywan-pricing.js';
import seedance26Pricing from '../../public/seedance26-pricing.js';
import videoUpscalePricing from '../../public/video-upscale-pricing.js';
import sfxPricing from '../../public/sfx-pricing.js';
import transcriptionPricing from '../../public/transcription-pricing.js';
import { motionCost } from '../../public/motion-studio/plan.mjs';

const { CATALOG_VERSION, CREDIT_DISPLAY_MULTIPLIER, MODELS, normalizeModelId, quoteModel } = catalog;

const AUDIO_MODELS = Object.freeze({
  voice: {
    id: 'voice',
    name: 'Text to speech',
    category: 'audio',
    provider: 'ElevenLabs',
    description: 'Generate natural spoken dialogue from one or more text lines.',
    input: {
      common: ['dialogue', 'text', 'voice_id', 'language_code', 'stability'],
      note: 'Use dialogue for multiple speakers, or text and voice_id for one speaker. Call list_audio_voices to discover voice IDs.',
      pricing: '10 displayed credits per started 1,000 characters.'
    }
  },
  isolation: {
    id: 'isolation',
    name: 'Voice isolator',
    category: 'audio',
    provider: 'ElevenLabs',
    description: 'Remove background sound and isolate the voice in an audio recording.',
    input: {
      common: ['audio_url', 'audio_duration_seconds'],
      note: 'audio_url must be a public HTTPS URL to an MP3, WAV, M4A, AAC, OGG, or FLAC file.',
      pricing: '10 displayed credits per minute, rounded up to the next 30 seconds.'
    }
  },
  // Shown in Hansora Audio (lib/hansora-mcp/apps.mjs); Hansora AI's published tools stay as they were.
  transcription: {
    id: 'transcription',
    name: 'Speech to text',
    category: 'audio',
    provider: 'ElevenLabs',
    description: 'Turn speech in an audio recording into text, with speakers labelled when there are several.',
    input: {
      common: ['audio_files', 'audio_url', 'audio_duration_seconds', 'language_code'],
      note: 'Attach an MP3, WAV, M4A, AAC, OGG or FLAC file in ChatGPT (audio_files), or give audio_url as a public HTTPS link. language_code is optional; the language is detected by itself.',
      pricing: `${(transcriptionPricing.PER_MINUTE * CREDIT_DISPLAY_MULTIPLIER).toFixed(1)} displayed credits per started minute of audio.`
    }
  },
  music: {
    id: 'music',
    name: 'Song creation',
    category: 'audio',
    provider: 'Suno',
    description: 'Create a song or instrumental track from a prompt, lyrics, and style controls.',
    input: {
      common: ['prompt', 'instrumental', 'style', 'title', 'vocal_gender', 'music_model'],
      note: 'Music uses custom mode. Provide a style and a prompt containing lyrics, a song idea, or an instrumental description.',
      pricing: '15 displayed credits per generation.'
    }
  }
});

const RUNNERS = Object.freeze({
  'wan-3': '/.netlify/functions/run-wan-3',
  'magi-2': '/.netlify/functions/run-magi-2',
  'magi-2-5': '/.netlify/functions/run-magi-2-5',
  'muse-video-2': '/.netlify/functions/run-muse-video-2',
  happywan: '/.netlify/functions/run-happywan',
  seedance26: '/.netlify/functions/run-seedance-26',
  'seedance26-flash': '/.netlify/functions/run-seedance-26-flash',
  'video-upscale': '/.netlify/functions/run-upscale',
  'sound-effects': '/.netlify/functions/run-audio',
  henshin: '/.netlify/functions/run-henshin',
  'henshin-lite': '/.netlify/functions/run-henshin',
  kling40: '/.netlify/functions/run-kling-40',
  'kling40-flash': '/.netlify/functions/run-kling-40-flash',
  'seedream-5-5': '/.netlify/functions/run-seedream-5-5',
  'flux-3-klein': '/.netlify/functions/run-flux-3-klein',
  'grok-video': '/.netlify/functions/run-grok-video',
  'gemini-omni-video': '/.netlify/functions/run-gemini-omni-video',
  'gemini-omni-flash-1-1': '/.netlify/functions/run-gemini-omni-flash-1-1',
  'gemini-omni-flash-1-2': '/.netlify/functions/run-gemini-omni-flash-1-2',
  'veo31-lite': '/.netlify/functions/run-veo31',
  'veo31-fast': '/.netlify/functions/run-veo31',
  veo31: '/.netlify/functions/run-veo31',
  seedance25: '/.netlify/functions/run-seedance-25',
  'seedance25-flash': '/.netlify/functions/run-seedance-25',
  kling25: '/.netlify/functions/run-kling',
  kling30: '/.netlify/functions/run-kling-30',
  'nano-banana-3': '/.netlify/functions/run-nano-banana-3',
  'nano-banana-2-1': '/.netlify/functions/run-nano-banana-2-1',
  'nano-banana-2-lite': '/.netlify/functions/run-nano-banana-2-lite',
  'nano-banana-2': '/.netlify/functions/run-nano-banana-2',
  'gpt-image-2-5': '/.netlify/functions/run-gpt-image-2-5',
  'gpt-image-2-6': '/.netlify/functions/run-gpt-image-2-6',
  'seedream-5-pro': '/.netlify/functions/run-seedream-5-pro',
  'nano-banana': '/.netlify/functions/run-nano-banana',
  'nano-banana-pro': '/.netlify/functions/run-nano-banana-pro',
  'seedream-4-5': '/.netlify/functions/run-seedream-4-5',
  'gpt-image-1.5': '/.netlify/functions/run-gpt-image-1-5',
  'gpt-image-2': '/.netlify/functions/run-gpt-image-2',
  'seedream-5-lite': '/.netlify/functions/run-seedream-5-lite',
  'grok-image': '/.netlify/functions/run-grok-image',
  'wan-2-7-image': '/.netlify/functions/run-wan-2-7-image',
  'qwen-2': '/.netlify/functions/run-qwen-2',
  'z-image': '/.netlify/functions/run-z-image',
  seedance20: '/.netlify/functions/run-seedance-2',
  'seedance20-mini': '/.netlify/functions/run-seedance-2-mini',
  'wan27-video': '/.netlify/functions/run-wan-27-video',
  happyhorse10: '/.netlify/functions/run-happyhorse-1',
  kling26: '/.netlify/functions/run-kling-26',
  'kling3-turbo': '/.netlify/functions/run-kling-3-turbo',
  kling45: '/.netlify/functions/run-kling-45',
  'kling-motion-control': '/.netlify/functions/run-kling-motion-control',
  aleph: '/.netlify/functions/run-aleph'
});

const MODEL_INPUTS = Object.freeze({
  image: {
    common: ['prompt', 'aspect_ratio', 'resolution', 'image_urls'],
    note: 'image_urls must be public HTTPS URLs. Models that do not support an option safely ignore it.'
  },
  video: {
    common: ['prompt', 'aspect_ratio', 'duration', 'resolution', 'first_frame_url', 'last_frame_url', 'image_urls', 'source_video_url', 'video_urls', 'audio_urls', 'sound', 'generate_audio'],
    note: 'All media inputs must be public HTTPS URLs. Use get_model before submitting to see model-specific controls.'
  }
});

const MODEL_LIMITS = Object.freeze({
  'nano-banana': { requires_image: true, max_images: 4, aspect_ratios: ['auto', '1:1', '3:4', '4:3', '9:16', '16:9'] },
  'nano-banana-pro': { max_images: 8, resolutions: ['1K', '2K', '4K'], aspect_ratios: ['1:1', '3:4', '4:3', '9:16', '16:9'] },
  'nano-banana-3': { max_images: 14, max_prompt_chars: 20000, resolutions: ['1K', '2K', '4K', '8K'], aspect_ratios: ['auto', '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'] },
  'nano-banana-2-1': { max_images: 10, max_prompt_chars: 20000, resolutions: ['1K', '2K', '4K'], aspect_ratios: ['auto', '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'] },
  'nano-banana-2': { max_images: 14, resolutions: ['1K', '2K', '4K'] },
  'nano-banana-2-lite': { max_images: 10, resolutions: ['1K'] },
  'gpt-image-1.5': { max_images: 3, aspect_ratios: ['1:1', '2:3', '3:2'] },
  'gpt-image-2-5': { max_images: 16, resolutions: ['1K', '2K', '4K'] },
  'gpt-image-2-6': { max_images: 16 },
  'gpt-image-2': { max_images: 4, resolutions: ['1K', '2K', '4K'] },
  'seedream-4-5': { max_images: 8 },
  'seedream-5-lite': { max_images: 8 },
  'seedream-5-5': { max_images: 10, max_prompt_chars: 5000, resolutions: ['1K', '1.5K', '2K'], aspect_ratios: ['auto', '1:1', '4:3', '3:4', '16:9', '9:16', '2:3', '3:2', '21:9'] },
  'flux-3-klein': { max_images: 10, max_prompt_chars: 5000, resolutions: ['1K', '2K', '4K'], aspect_ratios: ['auto', '1:1', '4:3', '3:4', '3:2', '2:3', '16:9', '9:16', '21:9', '9:21'] },
  'seedream-5-pro': { max_images: 10, resolutions: ['1K', '2K'] },
  'grok-image': { max_images: 4, resolutions: ['720p'] },
  'wan-2-7-image': { max_images: 4, qualities: ['normal', 'pro'] },
  'qwen-2': { max_images: 4 },
  'z-image': { max_images: 0 },
  'grok-video': { max_images: 1, durations: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], resolutions: ['720p', '1080p'], max_prompt_chars: 5000 },
  'gemini-omni-video': { max_images: 10, max_videos: 1, durations: [4, 6, 8, 10], resolutions: ['1080p', '4K'], max_video_seconds: 10 },
  'gemini-omni-flash-1-1': { max_images: 10, max_videos: 1, durations: [4, 6, 8, 10], resolutions: ['720p', '1080p', '4K'], max_video_seconds: 10 },
  'gemini-omni-flash-1-2': { max_images: 6, max_videos: 1, durations: { min: 3, max: 15 }, resolutions: ['360p', '720p', '1080p', '4K'], max_video_seconds: 15 },
  'veo31-lite': { durations: [8], resolutions: ['720p', '1080p'], first_last_frames: true },
  'veo31-fast': { durations: [8], resolutions: ['1080p', '4K'], first_last_frames: true },
  veo31: { durations: [8], resolutions: ['1080p', '4K'], first_last_frames: true },
  seedance25: { durations: { min: 4, max: 30 }, resolutions: ['480p', '720p', '1080p'], first_last_frames: true, image_video_audio_references: true, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 20000 },
  'seedance25-flash': { durations: { min: 4, max: 30 }, resolutions: ['480p', '720p'], aspect_ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], first_last_frames: true, image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 5, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 20000 },
  seedance20: { durations: { min: 4, max: 15 }, resolutions: ['480p', '720p', '1080p', '4K'], first_last_frames: true, image_video_audio_references: true, max_video_total_seconds: 15, max_audio_total_seconds: 15, max_prompt_chars: 20000 },
  'seedance20-mini': { durations: { min: 4, max: 15 }, resolutions: ['480p', '720p'], first_last_frames: true, image_video_audio_references: true, max_prompt_chars: 20000 },
  'wan27-video': { durations: [5, 10], resolutions: ['720p', '1080p'], first_last_frames: true, image_video_audio_references: true },
  henshin: { requires_video: true, max_images: 30, max_videos: 1, image_references: true, resolutions: ['480p', '720p', '1080p'], source_video_seconds: { min: 4, max: 30 } },
  kling40: { durations: { min: 3, max: 30 }, resolutions: ['720p', '1080p'], aspect_ratios: ['auto', '16:9', '9:16', '1:1', '21:9'], image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 3, max_prompt_chars: 10000, max_video_total_seconds: 30 },
  'kling40-flash': { durations: { min: 3, max: 20 }, resolutions: ['720p'], aspect_ratios: ['auto', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'], first_frame: true, image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 0, max_prompt_chars: 8000, max_video_total_seconds: 20 },
  'henshin-lite': { requires_video: true, max_images: 10, max_videos: 1, image_references: true, resolutions: ['1080p'], source_video_seconds: { min: 4, max: 30 } },
  'wan-3': { durations: { min: 2, max: 30 }, resolutions: ['480p', '720p', '1080p'], aspect_ratios: ['adaptive', '16:9', '4:3', '1:1', '3:4', '9:16'], first_last_frames: true, image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 5, max_prompt_chars: 20000, max_video_total_seconds: 15, max_audio_total_seconds: 15, max_input_plus_output_seconds: 30 },
  'magi-2': { durations: { min: 4, max: 30 }, resolutions: ['1080p'], aspect_ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], first_last_frames: true, image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 5, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 15000 },
  'magi-2-5': { durations: { min: 4, max: 30 }, resolutions: ['1080p'], aspect_ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], first_last_frames: true, image_video_audio_references: true, max_images: 30, max_videos: 10, max_audio: 10, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 15000 },
  'muse-video-2': { durations: { min: 4, max: 30 }, resolutions: ['720p'], aspect_ratios: ['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'], first_last_frames: true, image_video_audio_references: true, max_images: 20, max_videos: 5, max_audio: 5, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 20000, sound_always_on: true },
  happywan: { durations: { min: 2, max: 45 }, resolutions: ['480p', '720p', '1080p'], aspect_ratios: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], first_last_frames: true, image_video_audio_references: true, max_images: 10, max_videos: 1, max_audio: 5, max_video_total_seconds: 45, max_audio_total_seconds: 45, max_prompt_chars: 25000 },
  seedance26: { durations: { min: 4, max: 30 }, resolutions: ['720p', '1080p', '4K'], aspect_ratios: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], image_video_audio_references: true, max_images: 30, max_videos: 10, max_audio: 10, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 20000 },
  'seedance26-flash': { durations: { min: 4, max: 30 }, resolutions: ['720p', '1080p'], aspect_ratios: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], image_video_audio_references: true, max_images: 10, max_videos: 5, max_audio: 5, max_video_total_seconds: 30, max_audio_total_seconds: 30, max_prompt_chars: 20000 },
  happyhorse10: { durations: [5, 10], resolutions: ['720p', '1080p'], first_frame: true, image_references: true },
  kling25: { durations: [5, 10], resolutions: ['1080p'], first_last_frames: true },
  kling26: { durations: [5, 10], resolutions: ['1080p'], sound: true, max_images: 1 },
  kling30: { durations: { min: 3, max: 15 }, resolutions: ['720p', '1080p', '4K'], sound: true, first_last_frames: true },
  'kling3-turbo': { durations: { min: 3, max: 15 }, resolutions: ['720p', '1080p'], max_images: 1 },
  kling45: { durations: { min: 3, max: 45 }, resolutions: ['480p', '1080p'], aspect_ratios: ['auto', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], first_last_frames: true, max_images: 2, max_prompt_chars: 20000, sound_always_on: true },
  'kling-motion-control': { requires_video: true, requires_image: true, resolutions: ['720p', '1080p'] },
  aleph: { requires_video: true, max_images: 1, durations: [5] }
});

// Henshin transforms a source video with reference images (people, objects or style) while keeping
// its camera, motion and timing. Price follows the source video length, measured on the server.
// It runs on HappyWan (lib/reapi/launch.cjs).
const HENSHIN_RATES = happyWanPricing.rates;
const HENSHIN_MODEL = Object.freeze({
  id: 'henshin',
  name: 'Henshin',
  category: 'video',
  provider: 'Hansora',
  description: 'Transform an existing video: put the person or character from the reference images into it (motion transfer), swap an object or product, or restyle it, while keeping the original camera, movement and timing. Needs one source video of 4–30 seconds plus reference images.',
  bestFor: ['putting a person or character into an existing video', 'replacing a product or object in a video', 'restyling a video while keeping its motion'],
  pricing: `${henshinPer10('480p')}, ${henshinPer10('720p')} or ${henshinPer10('1080p')} Hansora credits per 10 seconds of source video at 480p, 720p or 1080p (rounded up to whole seconds and whole displayed credits).`,
  recommendation: 'The stronger version of Henshin Lite. Use it when the user asks for Henshin, needs 480p or more than 10 reference images, or was not satisfied with a Henshin Lite result. Pass the source video and the reference images. Describe what to replace or change in the prompt; mention whether it is a person, an object or a style change.'
});

// Henshin Lite does the same video edits on MAGI-2.5 at a lower price (1080p only).
const HENSHIN_LITE_MODEL = Object.freeze({
  id: 'henshin-lite',
  name: 'Henshin Lite',
  category: 'video',
  provider: 'Hansora',
  description: 'Transform an existing video, like Henshin: put a person or character from reference images into it, swap an object or product, or restyle it, keeping the original camera, movement, timing and sound. Strong for video edits at a lower price. Needs one source video of 4–30 seconds plus up to 10 reference images. Always 1080p.',
  bestFor: ['affordable video edits', 'putting a person or character into an existing video', 'replacing a product or object in a video', 'restyling a video while keeping its motion and sound'],
  notBestFor: ['480p or 720p output (use Henshin)', 'more than 10 reference images (use Henshin)'],
  pricing: `${henshinLitePer10()} Hansora credits per 10 seconds of source video, at 1080p (rounded up to whole seconds).`,
  recommendation: 'Default for video edits: use it directly (always 1080p), without asking which version (see video_selection_guide step 12). Pass the source video and the reference images, and describe the change in the prompt.'
});

function henshinLitePer10() {
  return magi25Pricing.quoteLite({ inputSeconds: 10 }).displayedCredits;
}

function henshinMode(prompt, imageCount) {
  const text = String(prompt || '').toLowerCase();
  if (!imageCount) return 'edit';
  if (/\b(person|people|character|man|woman|girl|boy|guy|face|me|myself|actor|dancer|avatar|influencer)\b/.test(text)) return 'motion';
  if (/\b(object|product|item|bottle|bag|logo|car|phone|can|cup|shoe|shoes|package|packaging|box|drink|watch)\b/.test(text)) return 'swap';
  if (/\b(style|restyle|color|colour|outfit|clothes|clothing|look)\b/.test(text)) return 'edit';
  return 'motion';
}

// Kling 4.0: a strong model for complex videos, close to Seedance 2.5 at a lower price.
const KLING4_MODEL = Object.freeze({
  id: 'kling40',
  name: 'Kling 4.0',
  category: 'video',
  provider: 'Kie AI',
  description: 'Strong video model for complex and cinematic videos from text, up to 10 reference images, 5 reference videos (30 seconds combined) and 3 voice references. 3–30 seconds, 720p or 1080p. In the prompt, refer to them as @image_1, @video_1 and @voice_1.',
  bestFor: ['complex and cinematic videos at a lower price than Seedance 2.5', 'videos with several reference images or videos', 'clips up to 30 seconds'],
  notBestFor: ['first or last frame control', 'very simple clips such as talking or a zoom'],
  pricing: `${kling4Pricing.quote({ resolution: '720p', duration: 10 }).displayedCredits} / ${kling4Pricing.quote({ resolution: '1080p', duration: 10 }).displayedCredits} Hansora credits per 10 seconds at 720p / 1080p. Reference video seconds are added to the price.`,
  recommendation: 'Very strong for complex videos, a little lower price than Seedance 2.5. Not in the step 4 question: use it when the user asks for Kling 4.0 or something only it does (voice references), or when it was their last model (see video_selection_guide).'
});

const WAN3_MODEL = Object.freeze({
  id: 'wan-3',
  name: 'Wan 3.0',
  category: 'video',
  provider: 'reAPI',
  description: 'Advanced video generation with first/last frames and image, video, or audio references.',
  pricing: '5 / 9.1 / 20 Hansora credits per billable second at 480p / 720p / 1080p (the total is rounded up to a whole credit). Billable seconds include all reference video seconds plus output seconds. Images, audio references and generated sound add no extra seconds. For video input, pass source_video_duration as the combined reference video duration; the server verifies it before charging.',
  bestFor: ['simple videos from 11 to 30 seconds at 720p', 'complex scenes at 1080p', 'image, video or audio references'],
  notBestFor: ['speech in languages other than English and Chinese', 'the very best quality for complex cinematic work (Seedance 2.5, then Seedance 2.0)'],
  recommendation: 'Default for simple videos from 11 to 30 seconds (720p) and an option for complex videos (1080p). See video_selection_guide.'
});

// MAGI-2.5 (Sand.ai, on reAPI): the newer MAGI at the same price, in the step 4 options (owner, 1 Jan 2027).
const MAGI25_MODEL = Object.freeze({
  id: 'magi-2-5',
  name: 'MAGI-2.5',
  category: 'video',
  provider: 'reAPI',
  description: 'Cinematic 1080p video with sound, 4–30 seconds. Text only, a first frame (and optional last frame), or references: up to 30 images, 10 videos and 10 audio clips (30 seconds of video and of audio in total). Frames cannot be combined with references.',
  pricing: `${magi25Pricing.quote({ duration: 5 }).displayedCredits} / ${magi25Pricing.quote({ duration: 10 }).displayedCredits} / ${magi25Pricing.quote({ duration: 30 }).displayedCredits} Hansora credits for 5 / 10 / 30 seconds at 1080p. Reference images and audio add nothing; reference videos add to the price by their length (10 seconds from a 10-second video: ${magi25Pricing.quote({ duration: 10, inputSeconds: 10 }).displayedCredits}).`,
  bestFor: ['cinematic and complex videos in 1080p at a low price', 'long clips up to 30 seconds', 'image, video or audio references'],
  notBestFor: ['speech in languages other than English and Chinese', '480p or 720p (it makes 1080p only)'],
  recommendation: 'Offer it for complex videos as the 1080p option at a low price (see video_selection_guide step 4).'
});

// MAGI-2 (Sand.ai, on reAPI): the older MAGI, used when the user names it.
const MAGI2_MODEL = Object.freeze({
  id: 'magi-2',
  name: 'MAGI-2',
  category: 'video',
  provider: 'reAPI',
  description: 'Cinematic 1080p video with sound, 4–30 seconds. Text only, a first frame (and optional last frame), or references: up to 10 images, 5 videos and 5 audio clips (30 seconds of video and of audio in total). Frames cannot be combined with references.',
  pricing: `${magiPricing.quote({ duration: 5 }).displayedCredits} / ${magiPricing.quote({ duration: 10 }).displayedCredits} / ${magiPricing.quote({ duration: 30 }).displayedCredits} Hansora credits for 5 / 10 / 30 seconds at 1080p. Reference images, videos and audio add nothing.`,
  bestFor: ['cinematic and complex videos in 1080p at a low price', 'long clips up to 30 seconds', 'image, video or audio references'],
  notBestFor: ['speech in languages other than English and Chinese', '480p or 720p (it makes 1080p only)'],
  recommendation: 'Offer it for complex videos as the 1080p option at a low price (see video_selection_guide step 4).'
});

// Muse Video 2 (Meta, on reAPI): good quality at a very low price, in the step 4 options.
const MUSE2_MODEL = Object.freeze({
  id: 'muse-video-2',
  name: 'Muse Video 2',
  category: 'video',
  provider: 'reAPI',
  description: 'Meta\'s video model: 720p video with sound (always on), 4–30 seconds. Text only, a first frame (and optional last frame), or references: up to 20 images (JPG, PNG or WebP), 5 videos and 5 audio clips (each clip 2–30 seconds, 30 seconds of video and of audio in total). Frames cannot be combined with references. In the prompt, refer to references as @Image1, @Video1 and @Audio1.',
  pricing: `${musePricing.quote({ duration: 5 }).displayedCredits} / ${musePricing.quote({ duration: 10 }).displayedCredits} / ${musePricing.quote({ duration: 30 }).displayedCredits} Hansora credits for 5 / 10 / 30 seconds at 720p. Frames and reference images, videos and audio add nothing.`,
  bestFor: ['videos at the lowest price', 'clips up to 30 seconds', 'image, video or audio references'],
  notBestFor: ['speech in languages other than English and Chinese', '480p or 1080p (it makes 720p only)', 'videos longer than 30 seconds'],
  recommendation: 'Offer it for complex videos as the great quality, low price option (see video_selection_guide step 4).'
});

// HappyWan (on reAPI): strong, low-priced video up to 45 seconds, the second option for complex videos and the
// only model for videos of 31 to 45 seconds.
const happyWanCredits = (resolution, duration, inputSeconds = 0) => happyWanPricing.quote({ resolution, duration, inputSeconds }).displayedCredits;
const HAPPYWAN_MODEL = Object.freeze({
  id: 'happywan',
  name: 'HappyWan',
  category: 'video',
  provider: 'reAPI',
  description: 'New cinematic video model with sound, 2–45 seconds (the longest single video Hansora makes), 480p, 720p or 1080p. Text only, a first and/or last frame, or references: up to 10 images and 5 audio clips (45 seconds of audio in total). With a video (one, 2–45 seconds) it edits that video: the prompt says what to change, and the result keeps the video\'s length and shape. Frames cannot be combined with references or a video. In the prompt, refer to references by their order as Image 1, Video 1 and Audio 1.',
  pricing: `${happyWanCredits('480p', 10)} / ${happyWanCredits('720p', 10)} / ${happyWanCredits('1080p', 10)} Hansora credits per 10 seconds at 480p / 720p / 1080p (45 seconds at 720p: ${happyWanCredits('720p', 45)}). Images, audio and sound add nothing. A video edit is billed as twice the video\'s length (its seconds in and the same length out): a 10-second video at 720p costs ${happyWanPricing.quote({ resolution: '720p', inputSeconds: 10, edit: true }).displayedCredits}.`,
  bestFor: ['complex and cinematic videos at a low price', 'videos of 31 to 45 seconds (no other model makes them)', 'image, video or audio references'],
  notBestFor: ['speech in languages other than English and Chinese'],
  recommendation: 'Second option for complex videos (720p), and the model for any video of 31 to 45 seconds. See video_selection_guide.'
});

// Seedance 2.6 (reAPI seedance-2-6): the newest Seedance and the first option for complex videos (step 4).
// Seedance 2.6 Flash (reAPI seedance-2-6-flash): the cheaper 2.6, only when the user asks for it.
// Same prices as the website (public/seedance26-pricing.js). References only, no first or last frame.
const s26Credits = (model, resolution, duration, inputSeconds = 0) => seedance26Pricing.quote({ model, resolution, duration, inputSeconds }).displayedCredits;
const SEEDANCE26_MODEL = Object.freeze({
  id: 'seedance26',
  name: 'Seedance 2.6',
  category: 'video',
  provider: 'reAPI',
  description: 'The newest Seedance: cinematic video with sound, 4–30 seconds, 720p, 1080p or 4K. Text only, or references: up to 30 images, 10 videos and 10 audio clips (each clip 2–30 seconds, 30 seconds of video and of audio in total). No first or last frame: every image is a reference. In the prompt, refer to references as @image1, @video1 and @audio1.',
  pricing: `${s26Credits('seedance26', '720p', 10)} / ${s26Credits('seedance26', '1080p', 10)} / ${s26Credits('seedance26', '4k', 10)} Hansora credits per 10 seconds at 720p / 1080p / 4K. Images and audio add nothing. With reference videos the billed seconds are the output plus the longer of the output and the videos (10 seconds at 720p with a 5-second video: ${s26Credits('seedance26', '720p', 10, 5)}).`,
  bestFor: ['the best quality for complex and cinematic videos', 'many references (up to 30 images, 10 videos, 10 audio clips)', 'clips up to 30 seconds, up to 4K'],
  notBestFor: ['speech in languages other than English and Chinese', 'starting from an exact first or last frame', 'simple clips such as talking, a zoom or a camera turn'],
  recommendation: 'First option for complex videos, "Our best, cinema quality", at 720p (see video_selection_guide step 4).'
});
const SEEDANCE26_FLASH_MODEL = Object.freeze({
  id: 'seedance26-flash',
  name: 'Seedance 2.6 Flash',
  category: 'video',
  provider: 'reAPI',
  description: 'The faster, cheaper Seedance 2.6: video with sound, 4–30 seconds, 720p or 1080p. Text only, or references: up to 10 images, 5 videos and 5 audio clips (each clip 2–30 seconds, 30 seconds of video and of audio in total). No first or last frame: every image is a reference. In the prompt, refer to references as @image1, @video1 and @audio1.',
  pricing: `${s26Credits('seedance26-flash', '720p', 10)} / ${s26Credits('seedance26-flash', '1080p', 10)} Hansora credits per 10 seconds at 720p / 1080p. Images and audio add nothing. With reference videos the billed seconds are the output plus the longer of the output and the videos (10 seconds at 720p with a 5-second video: ${s26Credits('seedance26-flash', '720p', 10, 5)}).`,
  bestFor: ['Seedance 2.6 at a lower price', 'image, video or audio references', 'clips up to 30 seconds'],
  notBestFor: ['speech in languages other than English and Chinese', '4K (use Seedance 2.6)', 'starting from an exact first or last frame'],
  recommendation: 'Only when the user asks for Seedance 2.6 Flash, or for Seedance 2.6 at a lower price. Not in the step 4 question.'
});

// Sound Effects (ElevenLabs text to sound v3): a sound from a description, through create_generation (model_id
// sound-effects, the description as prompt, duration in seconds or left out for auto). "loop" in the prompt makes
// a seamless loop.
const SOUND_EFFECTS_MODEL = Object.freeze({
  id: 'sound-effects',
  name: 'Sound Effects',
  category: 'audio',
  provider: 'ElevenLabs',
  description: 'Creates a sound effect from a short description: footsteps, rain, a door creak, a whoosh, an explosion, ambience, UI clicks, animal sounds and more. Use create_generation with model_id sound-effects, the description in English as prompt, and duration (0.5–30 seconds) or no duration to let the model choose. Say "seamless loop" in the prompt for looping background ambience. No speech or music (use the voice or music audio tools for those). When the user wants sound effects but has not described a specific sound, or wants to choose, call create_generation with model_id sound-effects and prompt "picker": the card shows a Sound Effects picker (ideas, length, loop) where the user chooses and creates the sound. Do not ask in the chat which sound they want.',
  pricing: `${sfxPricing.quote({ duration: 5 }).displayedCredits} Hansora credits for auto length or up to 10 seconds, ${sfxPricing.quote({ duration: 20 }).displayedCredits} for 10–30 seconds.`,
  bestFor: ['sound effects for videos and edits', 'ambience and seamless background loops', 'UI and game sounds'],
  notBestFor: ['speech (use the voice tool)', 'songs or music (use the music tool)'],
  recommendation: 'Use when the user asks for a sound effect or ambience.'
});

// Motion Studio: adds motion graphics to the user's own talking video (the same tool as hansora.co/motion-studio.html).
// The card shows the settings; the run happens in the background and ends as a new MP4.
const MOTION_STUDIO_MODEL = Object.freeze({
  id: 'motion-studio',
  name: 'Motion Studio',
  category: 'video',
  provider: 'Hansora',
  description: 'Adds premium motion graphics to the user\'s own talking video (a person speaking to camera, up to 3 minutes): animated titles, numbers, icons, the user\'s logo or product, word-by-word captions and full-screen scenes, timed to what is said. It is not text-to-video or image-to-video: the user\'s video stays and the animations are added on top. When the user wants animations, motion graphics or an edit added to a talking video, call create_generation with model_id motion-studio, prompt "picker" (or the user\'s own wishes for the animations), and the video as video_files or video_urls if they attached one. The card shows Motion Studio, where the user uploads or confirms the video, picks the style, speaker and caption settings, sees the price and presses Apply. Do not ask about these settings in the chat.',
  pricing: 'About 90 Hansora credits for a 10-second video, 140 for 1 minute and 260 for 3 minutes; the card shows the exact price for the video before anything is charged.',
  bestFor: ['talking-head videos for Reels, TikTok and Shorts', 'adding a logo or product to an explainer', 'captions with animated highlights'],
  notBestFor: ['making a new video from text or a photo (use a video model)', 'videos with no speech'],
  recommendation: 'Use when the user wants animations or motion graphics added to their own talking video.'
});

// Listed only once the render server is connected (MOTION_RENDER_URL and MOTION_RENDER_SECRET on Netlify).
const motionStudioReady = () => Boolean(process.env.MOTION_RENDER_URL && process.env.MOTION_RENDER_SECRET);

// Upscale to 1080p (KIE Video Upscale): makes one of the user's finished Hansora videos below 1080p sharper.
// The card's "Upscale to 1080p" button uses it; the assistant uses it only when the user asks to upscale.
const VIDEO_UPSCALE_MODEL = Object.freeze({
  id: 'video-upscale',
  name: 'Video Upscale · 1080p',
  category: 'video',
  provider: 'Kie AI',
  description: 'Upscales one of the user\'s finished Hansora videos below 1080p to 1080p, keeping its length, frame rate and sound. Pass the video\'s result_url as source_video_url and a short prompt such as "Upscale to 1080p". Only videos made with Hansora on this account.',
  pricing: 'About 1 Hansora credit per second of the video (10 seconds = 10 credits); the exact price is checked on the server from the real video before anything is charged.',
  bestFor: ['making a 480p or 720p Hansora video sharper at 1080p'],
  notBestFor: ['videos that are already 1080p or sharper', 'videos not made with Hansora'],
  recommendation: 'Use only when the user asks to upscale or sharpen a video they made with Hansora.'
});

// Kling 4.0 Flash: available when the user asks for it by name; never a default choice.
const KLING4_FLASH_MODEL = Object.freeze({
  id: 'kling40-flash',
  name: 'Kling 4.0 Flash',
  category: 'video',
  provider: 'Kie AI',
  description: 'Faster, lower-price Kling 4.0: 720p, 3–20 seconds. Either a first frame (the video starts from that image) or references: up to 10 images and 5 videos (20 seconds combined). No voice references and no last frame. In the prompt, refer to references as @image_1 and @video_1.',
  bestFor: ['Kling-style videos at a lower price', 'clips up to 20 seconds at 720p'],
  notBestFor: ['1080p', 'voice references', 'clips longer than 20 seconds'],
  pricing: `${kling4Pricing.quote({ resolution: '720p', duration: 10, flash: true }).displayedCredits} Hansora credits per 10 seconds at 720p. Reference video seconds are added to the price.`,
  recommendation: 'Use only when the user asks for Kling 4.0 Flash.'
});

// Seedance 2.5 Flash: the lower-price Seedance 2.5 (reAPI seedance-2-5-flash), 480p or 720p only. Runs on the
// Seedance 2.5 runner with variant 'flash'.
const flashPer10 = (resolution, inputSeconds = 0) => seedancePricing.quote({ model: 'seedance25', variant: 'flash', resolution, duration: 10, inputSeconds }).displayedCredits;
const SEEDANCE25_FLASH_MODEL = Object.freeze({
  id: 'seedance25-flash',
  name: 'Seedance 2.5 Flash',
  category: 'video',
  provider: 'reAPI',
  description: 'Seedance 2.5 quality at a lower price: 480p or 720p, 4–30 seconds, with a first/last frame or with references (up to 10 images, 5 videos and 5 audio clips, 30 seconds of video and of audio in total). Frames cannot be combined with references. In the prompt, refer to references as @image1, @video1 and @audio1.',
  pricing: `${flashPer10('480p')} / ${flashPer10('720p')} Hansora credits per 10 seconds at 480p / 720p. With a reference video: ${flashPer10('480p', 10)} / ${flashPer10('720p', 10)} for 10 seconds with a 10-second video (billed seconds are output + the longer of output and reference video seconds). Images, audio and sound add nothing.`,
  bestFor: ['complex and cinematic videos at a lower price than Seedance 2.5', 'long clips up to 30 seconds at 480p or 720p', 'image, video or audio references'],
  notBestFor: ['1080p (use Seedance 2.5)', 'speech in languages other than English and Chinese', 'simple clips such as talking, a zoom or a camera turn'],
  recommendation: 'The lower-price Seedance 2.5 option: same Seedance quality, 480p or 720p. Offer it when the user wants Seedance at a lower price.'
});

// Henshin's displayed credits for 10 seconds of source video, from the shared rate card.
function henshinPer10(resolution) {
  return happyWanPricing.quote({ resolution, inputSeconds: 10, edit: true }).displayedCredits;
}

// How ChatGPT should choose a video model. Returned with the model list and every video model.
export const VIDEO_SELECTION_GUIDE = [
  'Choosing a video model. Follow these steps in order.',
  'The account: list_models (for video) includes the user\'s balance and last_video as "account"; use it and call get_account only when it is missing. quote_generation for Seedance 2.6, Seedance 2.5, Seedance 2.0, HappyWan or Kling 4.0 also returns simple_video_option, the Grok Video price for step 3, so it needs no second quote.',
  '0. Spoken language. If people in the video must speak, check the language.',
  '   - English or Chinese: continue with the steps below.',
  '   - Any other language (Armenian, Russian, Italian and so on): only Veo 3.1 Lite (8 seconds), Gemini Omni Flash and Gemini Omni (up to 10 seconds) can speak it. Seedance, Wan 3.0, HappyWan, Kling, MAGI-2, Muse Video 2 and Grok cannot.',
  '     If the request fits in 10 seconds, use Veo 3.1 Lite or Gemini Omni Flash for simple videos and Gemini Omni for complex ones.',
  '     If the user wants it longer, do not generate yet. Tell the user that long videos cannot speak this language, and offer to split the speech into parts of up to 10 seconds, one video per part, with the price per part and the total. Start only after they agree.',
  '     Never remove the speech or singing to fit a cheaper model that cannot speak the language: do not write "no dialogue", "no singing" or "instrumental only" into the prompt unless the user asked for that. This also applies to the cheaper and simple-video options of later steps and to every video of a series. If you think a model without that language fits better, ask the user first and name what changes (no voice) and both prices.',
  '1. Length. Read how long the user wants the video. If they did not say, pick a fitting length.',
  '   - 31 to 45 seconds: only HappyWan makes this in one video. Simple requests: HappyWan, 720p, without asking. Complex requests: the step 4 question lists only HappyWan, 720p and 1080p (plus "Same quality as your last video" when the last model was HappyWan). Longer than 45 seconds: offer to split it into parts, with the price per part and the total.',
  '2. Meaning. Decide whether the request is simple or complex from what the user actually asked for, not from how long or detailed your own prompt is.',
  '   - Simple: one shot in one place with small motion, such as a person talking or reacting, a zoom, a pan or camera turn, animating a photo, or a product turning.',
  '   - Complex: a story or several shots, action or fights, dancing, several characters interacting, transformations or heavy effects, fast cinematic camera work, trailers or ads.',
  '   - Precise jobs also count as complex, even when short: exact text or numbers that must stay readable, before/after or side-by-side layouts, or changing or removing parts of the user\'s picture.',
  '   - If you are not sure, treat it as complex (step 4 is still just one question).',
  '3. Simple: generate directly, do not ask. If the user already has a video in this conversation, step 8 comes first: keep that model.',
  '   - A new user\'s first video (no video yet): use first_video from the account (Muse Video 2, 720p, 5 seconds, 9 credits), also without it. 5 seconds unless the user themselves asked for a length; then that length, at most 10 seconds (18 credits), so the free credits still cover another video. A length you picked yourself does not count. Muse Video 2 needs a very detailed prompt: always write 150 to 250 words following step 14, even when the user wrote only a few words. Use Veo 3.1 Lite (8 seconds, 720p) only if people in the video must speak a language other than English (Chinese included). If the user sent their own photo and wants it changed (a new outfit, place, atmosphere or style, or added people or things), use Wan 3.0, 5 seconds, 480p, with the photo as the reference and no picture step. If the user asked for a longer video than their free credits cover, say in one short line that you made a shorter version for that reason.',
  '   - A user who bought credits but has no video yet (the account shows more than 30 credits and no last_video): do not generate directly, even for a simple video. Ask the one question of step 4, so their first paid video is made with a strong model.',
  '   - Exception, a simple video after an expensive one: if the user\'s last video (from this conversation, otherwise last_video in the account) was made with Seedance 2.6, Seedance 2.5, Seedance 2.0, HappyWan or Kling 4.0, do not generate directly. Ask one short question with each price from quote_generation: 1) "Same quality as your last video": that model at the resolution of the last video (first, the default); 2) "More affordable, great for a simple video like this": Grok Video, 720p, at the requested length (when people must speak a language other than English, use the step 0 model instead). Say in a few friendly words that the request looks simple, so the cheaper model will do well. If the user answers vaguely ("ok", "go", "you choose"), use option 1. Whatever they pick is the model in use from then on (step 8): ask this only once per conversation, not again for the next simple videos. If the balance covers neither option, do not ask: call create_generation with option 1 and follow its next_step, which names both prices.',
  '   - Up to 8 seconds: Veo 3.1 Lite, 1080p.',
  '   - 9 to 10 seconds: Gemini Omni Flash, 1080p. If the exact person from the user\'s photo must stay identical, use Wan 3.0 with the photo as the first frame instead.',
  '   - 11 to 30 seconds: Wan 3.0, 720p.',
  '   - 31 to 45 seconds: HappyWan, 720p.',
  '   - If the user\'s photo is a person or character to place into new scenes (not the starting picture), use a model that takes reference images: Gemini Omni Flash, 1080p, up to 10 seconds; Wan 3.0, 720p, for longer. Veo 3.1 Lite only uses a photo as the first frame.',
  '4. Complex: first read the balance and last_video from the account (before quoting or showing any price). Then ask one short question before generating, at any length, with these options and each price from quote_generation. Most users do not know model names or resolutions, so lead with the plain label and keep the model name short:',
  '   - Same quality as your last video: the model of the user\'s last video (from this conversation, otherwise last_video), at the resolution of that video if you know it. Only when the user has one; it always comes first and is the default.',
  '   - Our best, cinema quality: Seedance 2.6, 720p',
  '   - Newest model, great quality, low price: HappyWan, 720p',
  '   - Sharp 1080p, low price: MAGI-2, 1080p',
  '   - Normal quality, lowest price: Muse Video 2, 720p (up to 30 seconds)',
  '   List them in this order. If the last model is Seedance 2.6, Seedance 2.6 Flash, Seedance 2.5, HappyWan, Muse Video 2, Kling 4.0, MAGI-2 or Wan 3.0, list it only once, first, as "Same quality as your last video". If the last model cannot do this request (its length, its spoken language, or more reference images than it takes), leave it out and say why in one short line.',
  '   Do not list other models or resolutions in this question. If the user asks for something else, these are also available: Seedance 2.6 1080p or 4K (sharper, only when the user asks for it; never pick it on your own), Seedance 2.6 Flash, 720p or 1080p (only when the user asks for it or for Seedance 2.6 at a lower price), Seedance 2.5 720p, Seedance 2.5 Flash, 480p or 720p (same Seedance quality at a lower price), Seedance 2.5 480p (lower price) or 1080p (sharpest, only when the user asks for 1080p or the best possible quality; never pick it on your own), HappyWan 480p or 1080p, Kling 4.0 720p or 1080p (high quality, smooth motion), Seedance 2.0 720p (up to 15 seconds), Wan 3.0 720p or 1080p (budget), Kling 4.5 480p or 1080p (newest Kling, 3 to 45 seconds, sound always on; only when the user asks for Kling 4.5).',
  '5. Only offer options the user\'s balance covers. If the user says it does not matter, asks you to choose, or answers vaguely ("ok", "go", "yes"), start the first option that fits without asking again (the last video\'s model when it is listed). If the balance covers none of the options, do not ask and do not show their prices: call create_generation with the first option and follow the next_step it returns (a new user\'s first video then starts right away with a model their free credits cover).',
  '6. If the user already named a model, quality or length, use it without asking. If the user wants themselves, or a person they know, in the video and no photo of that person is attached, first ask for the photo in one short line instead of making a stranger; always attach the user\'s photos to the request (image_files), never describe them in words instead.',
  '7. Not for a new user\'s first video (step 3 uses Wan 3.0 for that). Only when the user sent their own photo and wants it changed (a new outfit, place, atmosphere or style, or added people or things), not just animated as it is: Grok Video and Veo 3.1 Lite use a photo only as the first frame, so with them first make the changed picture with Nano Banana 3 (1K, 3 credits) from the user\'s photo, then animate that picture with the video model and its settings. Without a photo from the user, never make a picture first, neither with Hansora nor with your own image tool: send the text straight to the video model. Start the video as soon as the picture is ready (get_generation), without asking, and tell the user in one short line that the picture is made first. Models that take reference images (Seedance 2.6, Seedance 2.5, HappyWan, Kling 4.0, Wan 3.0, Gemini Omni Flash, Gemini Omni) get the photo as the character reference instead, with no picture step.',
  '   When a video starts from the user\'s photo, leave aspect_ratio empty unless the user asked for a shape: Hansora then matches the photo, so a tall photo is not cropped into a wide video. Always tell the user the resolution of the video you start. Videos have sound by default: "no dialogue" or "we will add voices later" still means keep music and effects (say "no speech" in the prompt); pass generate_audio false only when the user asks for a silent video.',
  '8. Stay with the model. The model of the user\'s last video in this conversation is the model in use, also when Hansora started their first video on a model their free credits cover. Keep using it and its resolution for the next simple videos without asking (except after Seedance 2.6, Seedance 2.5, Seedance 2.0, HappyWan or Kling 4.0: then ask the step 3 question, once per conversation); for complex videos ask step 4 with it listed first. Never move to a model that costs more on your own: the user must have seen the new price and chosen it. Switch only if the user asks, or if the model cannot do what the next video needs (its length, its spoken language, or placing a reference person into a new scene). In that case tell the user why, name the other model and its price, and start only after they agree. After a temporary issue, follow the next_step of that result instead. A video Hansora made on another model because of a temporary issue does not change the model in use: the next videos use the model the user had before.',
  '9. Limits: Grok Video prompts must be at most 5000 characters (shorten longer prompts and keep the key details). Reference videos the user gives you, all together, may be at most: Wan 3.0 15 seconds, Seedance 2.0 15 seconds, Seedance 2.5 30 seconds, Seedance 2.6 and Seedance 2.6 Flash 30 seconds, MAGI-2 30 seconds, Muse Video 2 30 seconds, HappyWan 45 seconds; the same totals apply to reference audio. Gemini Omni uses only the first 10 seconds of a video. If the user\'s video or audio is longer, tell them before generating and offer to trim it or split the work into parts.',
  '10. If a model has current_status temporarily_unavailable, do not use it; use the backup named in its status_note and tell the user why.',
  '11. Reference videos: when the user gives a video only as a reference (a person, object, style or motion to follow, not a video to edit) and it is longer than about 10 seconds, give one short, friendly tip before generating: a short clip of just the part that matters usually gives a better and more affordable result. Keep it a tip only: do not explain how video length affects the price, do not show price comparisons, and if the user wants to keep their video, go ahead with it.',
  `12. Quality: never ask about resolution. If the user did not say a quality, use the one named above (Seedance 2.6: 720p) and mention in one short line that a sharper or cheaper version is possible. Video edits (changing, restyling or putting someone into an existing video): use Henshin Lite directly, without asking which version (always 1080p; it costs ${henshinLitePer10()} credits per 10 seconds of their video). Use Henshin instead only if the user asks for it, needs 480p or uses more than 10 reference images. After a Henshin Lite result, only if the user is not satisfied, offer to redo it with Henshin, the stronger version (per 10 seconds of video: 480p ${henshinPer10('480p')}, 720p ${henshinPer10('720p')}, 1080p ${henshinPer10('1080p')} credits). For every other model, use the default quality without asking.`,
  '13. Sexual or NSFW requests: Hansora does not create them with any model. Do not submit them. Tell the user kindly that no model will make this, and offer a non-sexual version of their idea (romantic, playful or stylish) with a concrete suggestion.',
  '14. Writing the prompt (every model, every video). Turn the user\'s idea into one detailed, concrete prompt of about 60 to 150 words, in English unless people must speak another language. The user only gives the idea; the details are your job. Include, in this order:',
  '   - Who: age, look, clothing and expression of each person (or the exact product or animal).',
  '   - Where and when: the place, time of day, weather and the main objects in view.',
  '   - Action: one clear main action per 5 to 6 seconds, step by step in the order it happens. Never cram several actions into a short clip.',
  '   - Camera: shot size and one camera movement (for example medium shot, slow push-in, locked-off, handheld).',
  '   - Light and style: lighting, colors and look (for example soft golden light, realistic cinematic, 3D animation).',
  '   - Physical logic, said explicitly: what faces the camera (a laptop or phone screen faces the viewer, a person looks at the camera), hands holding objects naturally, correct number of people and limbs, objects keep their size and place.',
  '   - Sound: ambience, music and effects; any speech in quotes, with who says it and in which language. Say "no speech" when nobody should talk.',
  '   - Sound stays on. Make a video silent (sound false, or "silent", "no music" or "no sound" in the prompt) only when the user explicitly asked for no sound. Never decide it yourself, also not for logos, products or buildings: give those fitting ambience or soft music instead.',
  '   - With the user\'s photo: say exactly what must stay the same (face, hair, clothes, background) and what changes.',
  '   Avoid: small readable text or logos unless asked, many interacting characters in a short clip, vague words ("cool", "amazing", "epic"), and contradictions. Do not show the prompt to the user unless they ask.'
].join('\n');

function normalizedModelId(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'wan-3' || raw === 'wan-3.0' || raw === 'wan30') return 'wan-3';
  if (['magi-2-5', 'magi-2.5', 'magi 2.5', 'magi2.5'].includes(raw)) return 'magi-2-5';
  if (['magi-2', 'magi2', 'magi 2', 'magi'].includes(raw)) return 'magi-2';
  if (['muse-video-2', 'muse video 2', 'muse-2', 'muse 2', 'muse2', 'muse-video2', 'musevideo2', 'muse'].includes(raw)) return 'muse-video-2';
  if (['happywan', 'happy-wan', 'happy wan', 'happy_wan'].includes(raw)) return 'happywan';
  if (['sound-effects', 'sound-effect', 'sfx', 'sound effects', 'sound effect'].includes(raw)) return 'sound-effects';
  if (['motion-studio', 'motion studio', 'motionstudio', 'motion-graphics', 'motion graphics', 'animations'].includes(raw)) return 'motion-studio';
  if (['video-upscale', 'upscale', 'video upscale', 'upscale-1080p', 'video-upscale-1080p'].includes(raw)) return 'video-upscale';
  if (['seedance26-flash', 'seedance-2.6-flash', 'seedance-2-6-flash', 'seedance 2.6 flash', 'seedance2.6-flash', 'seedance 2.6flash'].includes(raw)) return 'seedance26-flash';
  if (['seedance26', 'seedance-2.6', 'seedance-2-6', 'seedance 2.6', 'seedance2.6', 'seedance 26'].includes(raw)) return 'seedance26';
  if (['seedance25-flash', 'seedance-2.5-flash', 'seedance-2-5-flash', 'seedance 2.5 flash', 'seedance-flash'].includes(raw)) return 'seedance25-flash';
  if (raw === 'henshin' || raw === 'hansora-henshin') return 'henshin';
  if (raw === 'henshin-lite' || raw === 'henshin lite' || raw === 'hansora-henshin-lite') return 'henshin-lite';
  // ChatGPT uses Gemini Omni 1.2 Flash in place of 1.1 (the website keeps both).
  if (['gemini-omni-flash-1-1', 'gemini-omni-flash-1-2', 'gemini-omni-flash', 'gemini omni flash', 'gemini omni 1.1 flash', 'gemini omni 1.2 flash', 'gemini-omni-1.2-flash', 'gemini-omni-1.1-flash'].includes(raw)) return 'gemini-omni-flash-1-2';
  if (['kling40-flash', 'kling-4.0-flash', 'kling 4.0 flash', 'kling4-flash', 'kling-4-flash', 'kling flash'].includes(raw)) return 'kling40-flash';
  if (raw === 'kling40' || raw === 'kling-4.0' || raw === 'kling 4.0' || raw === 'kling4' || raw === 'kling-40') return 'kling40';
  if (['text-to-speech', 'tts', 'elevenlabs-tts', 'elevenlabs', 'eleven_multilingual_v2', 'eleven_v3', 'eleven_v4'].includes(raw)) return 'voice';
  if (raw === 'voice-isolation' || raw === 'voice-isolator') return 'isolation';
  if (['speech-to-text', 'stt', 'transcribe', 'transcript', 'scribe', 'scribe_v1'].includes(raw)) return 'transcription';
  if (raw === 'voice-changer' || raw === 'voice_change') return 'voice-change';
  if (raw === 'song' || raw === 'song-creation' || raw === 'suno') return 'music';
  if (AUDIO_MODELS[raw]) return raw;
  return normalizeModelId(raw) || compactModelId(raw);
}

// ChatGPT sometimes writes a model name its own way ("kling-4", "seedance-2-5", "veo3.1lite",
// "elevenlabs_tts_multilingual_v2"). Compared without punctuation, such names still find the model.
const COMPACT_EXTRAS = Object.freeze({ kling4: 'kling40', veo3lite: 'veo31-lite', veo3fast: 'veo31-fast', wan3: 'wan-3', wan30: 'wan-3', grok: 'grok-video', seedance25flash: 'seedance25-flash', kling4flash: 'kling40-flash', kling40flash: 'kling40-flash', flux3: 'flux-3-klein', fluxklein: 'flux-3-klein', seedanceflash: 'seedance25-flash', seedance26: 'seedance26', seedance26flash: 'seedance26-flash' });
function compactModelId(raw) {
  const compact = raw.replace(/[^a-z0-9]/g, '');
  if (!compact) return '';
  if (/^eleven/.test(compact)) return /isolat/.test(compact) ? 'isolation' : /chang/.test(compact) ? 'voice-change' : 'voice';
  if (COMPACT_EXTRAS[compact]) return COMPACT_EXTRAS[compact];
  const ids = [...Object.keys(MODELS), ...Object.keys(AUDIO_MODELS), 'wan-3', 'magi-2-5', 'magi-2', 'muse-video-2', 'happywan', 'seedance25-flash', 'seedance26', 'seedance26-flash', 'henshin', 'henshin-lite', 'kling40', 'kling40-flash'];
  return ids.find((id) => id.replace(/[^a-z0-9]/g, '') === compact) || '';
}

// How each video model uses the images it is given. Frames-only models read images as first/last
// frame; models that also take references use them as references unless the assistant explicitly
// passes a frame (it does so only when the user asks for one); reference-only models never use
// frames; single-image models take one starting image.
const IMAGE_ROLES = Object.freeze({
  frames: ['kling25', 'kling30', 'kling45', 'veo31-lite', 'veo31-fast', 'veo31'],
  framesRefs: ['seedance25', 'seedance25-flash', 'kling40-flash', 'magi-2-5', 'magi-2', 'muse-video-2', 'happywan', 'seedance20', 'seedance20-mini', 'wan27-video', 'wan-3', 'happyhorse10'],
  refs: ['seedance26', 'seedance26-flash', 'gemini-omni-video', 'gemini-omni-flash-1-1', 'gemini-omni-flash-1-2', 'henshin', 'henshin-lite', 'kling40'],
  single: ['grok-video', 'kling26', 'kling3-turbo', 'kling-motion-control', 'aleph']
});
const IMAGE_HANDLING = Object.freeze({
  frames: 'Images become frames: one image is the first frame, two images are the first and last frame. This model has no reference images.',
  framesRefs: 'Images are reference images (@image1, @image2...) by default. Only when the user explicitly asks for an image to be the first or last frame of the video, pass that image as first_frame_url / last_frame_url instead.',
  refs: 'All images are reference images; this model has no first or last frame.',
  single: 'Uses one image as the starting image of the video; extra images are ignored.'
});

function imageRole(modelId) {
  return Object.keys(IMAGE_ROLES).find((role) => IMAGE_ROLES[role].includes(modelId)) || '';
}

function imageRoles(modelId, request, images) {
  const explicitFirst = first(request.first_frame_url);
  const explicitLast = first(request.last_frame_url);
  const role = imageRole(modelId);
  if (role === 'frames') {
    const start = explicitFirst || images[0] || '';
    return { firstFrame: start, lastFrame: explicitLast || images.find((url) => url !== start) || '', references: [] };
  }
  if (role === 'framesRefs') {
    if (explicitFirst || explicitLast) {
      return { firstFrame: explicitFirst, lastFrame: explicitLast, references: images.filter((url) => url !== explicitFirst && url !== explicitLast) };
    }
    return { firstFrame: '', lastFrame: '', references: images };
  }
  if (role === 'refs') {
    return { firstFrame: '', lastFrame: '', references: [...new Set([explicitFirst, ...images, explicitLast].filter(Boolean))] };
  }
  return { firstFrame: explicitFirst || images[0] || '', lastFrame: '', references: [] };
}

// Models that animate the user's photo as the first frame and otherwise default to 16:9.
export const PHOTO_SHAPED_MODELS = new Set(['veo31-lite', 'veo31-fast', 'veo31', 'grok-video', 'kling25', 'kling26', 'kling30', 'kling3-turbo', 'kling45', 'happyhorse10']);

// The photo a video model will start from, if any.
export function startingFrame(modelId, request) {
  const id = normalizedModelId(modelId);
  return imageRoles(id, request, cleanUrls(request.image_urls, 30)).firstFrame || '';
}

function publicModel(model) {
  const limits = MODEL_LIMITS[model.id] || {};
  return {
    ...model,
    ...(model.category === 'video' ? { video_selection_guide: VIDEO_SELECTION_GUIDE } : {}),
    ...(imageRole(model.id) ? { image_handling: IMAGE_HANDLING[imageRole(model.id)] } : {}),
    availability: RUNNERS[model.id] ? 'available' : 'unavailable',
    input: { ...(MODEL_INPUTS[model.category] || {}), ...limits }
  };
}

export function listModels({ category, includeUnavailable = true } = {}) {
  const normalizedCategory = String(category || '').trim().toLowerCase();
  const models = Object.values(MODELS)
    .filter((model) => model.id !== 'gemini-omni-flash-1-1')
    .map(publicModel)
    .filter((model) => !normalizedCategory || model.category === normalizedCategory);
  if (!normalizedCategory || normalizedCategory === 'audio') {
    models.push(...Object.values(AUDIO_MODELS).map((model) => ({ ...model, availability: 'available' })));
    models.push({ ...SOUND_EFFECTS_MODEL, availability: 'available' });
  }
  if (!normalizedCategory || normalizedCategory === 'video') {
    models.push(publicModel(SEEDANCE26_MODEL), publicModel(SEEDANCE26_FLASH_MODEL), publicModel(KLING4_MODEL), publicModel(HAPPYWAN_MODEL), publicModel(SEEDANCE25_FLASH_MODEL), publicModel(KLING4_FLASH_MODEL), publicModel(MAGI25_MODEL), publicModel(MAGI2_MODEL), publicModel(MUSE2_MODEL), publicModel(WAN3_MODEL), publicModel(VIDEO_UPSCALE_MODEL), ...(motionStudioReady() ? [{ ...MOTION_STUDIO_MODEL, availability: 'available' }] : []), publicModel(HENSHIN_MODEL), publicModel(HENSHIN_LITE_MODEL));
  }
  return models;
}

export function getModel(modelId) {
  const id = normalizedModelId(modelId);
  if (id === 'wan-3') return publicModel(WAN3_MODEL);
  if (id === 'magi-2-5') return publicModel(MAGI25_MODEL);
  if (id === 'magi-2') return publicModel(MAGI2_MODEL);
  if (id === 'muse-video-2') return publicModel(MUSE2_MODEL);
  if (id === 'happywan') return publicModel(HAPPYWAN_MODEL);
  if (id === 'seedance26') return publicModel(SEEDANCE26_MODEL);
  if (id === 'seedance26-flash') return publicModel(SEEDANCE26_FLASH_MODEL);
  if (id === 'video-upscale') return publicModel(VIDEO_UPSCALE_MODEL);
  if (id === 'motion-studio') return { ...MOTION_STUDIO_MODEL, availability: 'available' };
  if (id === 'sound-effects') return { ...SOUND_EFFECTS_MODEL, availability: 'available' };
  if (id === 'seedance25-flash') return publicModel(SEEDANCE25_FLASH_MODEL);
  if (id === 'henshin') return publicModel(HENSHIN_MODEL);
  if (id === 'henshin-lite') return publicModel(HENSHIN_LITE_MODEL);
  if (id === 'kling40') return publicModel(KLING4_MODEL);
  if (id === 'kling40-flash') return publicModel(KLING4_FLASH_MODEL);
  if (AUDIO_MODELS[id]) return { ...AUDIO_MODELS[id], availability: 'available' };
  if (!id || !MODELS[id]) return null;
  return publicModel(MODELS[id]);
}

export function getRunner(modelId) {
  const id = normalizedModelId(modelId);
  return id ? RUNNERS[id] || '' : '';
}

export function quote(modelId, options = {}) {
  const id = normalizedModelId(modelId);
  if (id === 'henshin') {
    // Without the source length the server measures the video and charges for its real duration.
    const seconds = Number(options.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('price_unavailable');
    const resolution = Object.hasOwn(HENSHIN_RATES, first(options.resolution).toLowerCase()) ? first(options.resolution).toLowerCase() : '720p';
    const internalCredits = happyWanPricing.quote({ resolution, inputSeconds: seconds, edit: true }).internalCredits;
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: Math.ceil(seconds), resolution },
      internalCredits,
      displayedCredits: Number((internalCredits * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)),
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'sound-effects') {
    const unit = sfxPricing.quote({ duration: options.duration });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration === null ? 'auto' : unit.duration },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'motion-studio') {
    // The price follows the video's length (the website's own formula); the server measures the real video before charging.
    const seconds = Number(options.duration || options.source_video_duration);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('price_unavailable');
    const internalCredits = motionCost(seconds);
    return { modelId: id, quantity: 1, settings: { duration: Math.ceil(seconds) }, internalCredits, displayedCredits: Number((internalCredits * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)), displayMultiplier: CREDIT_DISPLAY_MULTIPLIER };
  }
  if (id === 'video-upscale') {
    // The price follows the source video's length; without it, the server measures the video first.
    const seconds = Number(options.duration || options.source_video_duration);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('price_unavailable');
    const unit = videoUpscalePricing.quote({ resolution: '1080P', seconds: Math.min(60, seconds) });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: seconds, resolution: '1080p' },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'magi-2-5') {
    // Per output second at 1080p, plus the reference videos' seconds; without their measured length, assume one clip
    // as long as the output (the launcher measures and re-quotes).
    const seconds = Math.max(4, Math.min(30, Math.round(Number(options.duration) || 5)));
    const inputSeconds = options.has_video_input ? Math.min(30, Number(options.source_video_duration) || seconds) : 0;
    const unit = magi25Pricing.quote({ duration: seconds, inputSeconds });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution: '1080p' },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'magi-2') {
    // One price per output second at 1080p; references are free.
    const unit = magiPricing.quote({ duration: Math.max(4, Math.min(30, Math.round(Number(options.duration) || 5))) });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution: '1080p' },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'muse-video-2') {
    // One price per output second at 720p; photos are free.
    const unit = musePricing.quote({ duration: Math.max(4, Math.min(30, Math.round(Number(options.duration) || 10))) });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution: '720p' },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'happywan') {
    // Per second at the resolution; images and audio are free. With a video it is a video edit: the video's seconds
    // in plus the same length out (without the measured length, assume a video as long as the asked duration).
    const seconds = Math.max(2, Math.min(45, Math.round(Number(options.duration) || 5)));
    const asked = first(options.resolution).toLowerCase();
    const resolution = ['480p', '1080p'].includes(asked) ? asked : '720p';
    const edit = Boolean(options.has_video_input);
    const inputSeconds = edit ? Math.max(2, Math.min(45, Number(options.source_video_duration) || seconds)) : 0;
    const unit = happyWanPricing.quote({ resolution, duration: seconds, inputSeconds, edit });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'seedance26' || id === 'seedance26-flash') {
    // Per second at the resolution; images and audio are free. Reference videos bill output + max(output, videos);
    // without the measured length, assume one clip as long as the output (the launcher measures and re-quotes).
    const seconds = Math.max(4, Math.min(30, Math.round(Number(options.duration) || 5)));
    const asked = first(options.resolution).toLowerCase();
    const resolution = (id === 'seedance26' ? ['1080p', '4k'] : ['1080p']).includes(asked) ? asked : '720p';
    const inputSeconds = options.has_video_input ? Math.min(30, Number(options.source_video_duration) || seconds) : 0;
    const unit = seedance26Pricing.quote({ model: id, resolution, duration: seconds, inputSeconds });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution: resolution === '4k' ? '4K' : resolution },
      billedSeconds: unit.billedSeconds,
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'kling40-flash') {
    const seconds = Math.max(3, Math.min(20, Math.round(Number(options.duration) || 5)));
    const inputSeconds = options.has_video_input ? Math.min(20, Number(options.source_video_duration) || seconds) : 0;
    const unit = kling4Pricing.quote({ resolution: '720p', duration: seconds, inputSeconds, flash: true });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution: '720p' },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'kling40') {
    const seconds = Math.max(3, Math.min(30, Math.round(Number(options.duration) || 5)));
    const resolution = first(options.resolution).toLowerCase() === '1080p' ? '1080p' : '720p';
    // Reference video seconds count too; without the measured length assume one clip as long as the output.
    const inputSeconds = options.has_video_input ? Math.min(30, Number(options.source_video_duration) || seconds) : 0;
    const unit = kling4Pricing.quote({ resolution, duration: seconds, inputSeconds });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'henshin-lite') {
    // Priced by the source video's length, measured on the server; always 1080p.
    const seconds = Number(options.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('price_unavailable');
    const resolution = '1080p';
    const unit = magi25Pricing.quoteLite({ inputSeconds: Math.min(30, Math.max(4, seconds)) });
    return {
      modelId: id,
      quantity: 1,
      settings: { duration: unit.duration, resolution },
      internalCredits: unit.internalCredits,
      displayedCredits: unit.displayedCredits,
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'seedance25-flash') {
    const quantity = Math.max(1, Math.min(50, Math.round(Number(options.quantity) || 1)));
    const seconds = Math.max(4, Math.min(30, Math.ceil(Number(options.duration) || 5)));
    const resolution = flashResolution(options.resolution);
    const inputSeconds = Number(options.source_video_duration || (options.has_video_input ? seconds : 0)) || 0;
    const unit = seedancePricing.quote({ model: 'seedance25', variant: 'flash', resolution, duration: seconds, inputSeconds: Math.min(30, inputSeconds) });
    const internalCredits = Number((unit.internalCredits * quantity).toFixed(1));
    return {
      modelId: id,
      quantity,
      settings: { duration: seconds, resolution },
      billedSeconds: unit.billedSeconds,
      internalCredits,
      displayedCredits: Number((internalCredits * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)),
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'wan-3') {
    const quantity = Math.max(1, Math.min(50, Math.round(Number(options.quantity) || 1)));
    const duration = options.duration ?? 5;
    const resolution = first(options.resolution, '1080p').toLowerCase();
    if (options.has_video_input && options.source_video_duration == null) throw new Error('Wan 3.0 video quotes require source_video_duration (combined reference video seconds).');
    const unit = wanPricing.quote({resolution, duration, inputSeconds: options.has_video_input ? options.source_video_duration : 0});
    const internalCredits = Number((unit.internalCredits * quantity).toFixed(1));
    return {
      modelId: id,
      quantity,
      duration,
      resolution,
      inputSeconds: unit.inputSeconds,
      billedSeconds: unit.billedSeconds,
      internalCredits,
      displayedCredits: Number((internalCredits * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)),
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (AUDIO_MODELS[id]) {
    const quantity = Math.max(1, Math.min(50, Math.round(Number(options.quantity) || 1)));
    let internalCredits;
    if (id === 'music') internalCredits = 1.5;
    else if (id === 'voice') internalCredits = Math.max(1, Math.ceil(Math.max(Number(options.character_count) || 1, 1) / 1000));
    else if (id === 'transcription') internalCredits = transcriptionPricing.quote({ duration: options.duration || options.audio_duration_seconds }).internalCredits;
    else {
      const seconds = Math.max(0, Math.min(86400, Number(options.duration || options.audio_duration_seconds) || 0));
      internalCredits = seconds ? Math.max(0.5, Math.ceil((seconds / 60) * 2) / 2) : 1;
    }
    internalCredits *= quantity;
    return {
      modelId: id,
      quantity,
      internalCredits,
      displayedCredits: Number((internalCredits * CREDIT_DISPLAY_MULTIPLIER).toFixed(2)),
      displayMultiplier: CREDIT_DISPLAY_MULTIPLIER
    };
  }
  if (id === 'kling-motion-control') return quoteModel(id, { ...options, duration: Number(options.source_video_duration) || options.duration });
  return quoteModel(id, options);
}

function cleanUrls(values, max = 30) {
  if (!Array.isArray(values)) return [];
  return values.map((value) => String(value || '').trim()).filter((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:';
    } catch {
      return false;
    }
  }).slice(0, max);
}

function first(value, fallback = '') {
  return String(value || fallback).trim();
}

// Seedance 2.5 Flash makes 480p or 720p; anything else (1080p included) is made at 720p, in the quote and the run.
function flashResolution(value) {
  return first(value).toLowerCase() === '480p' ? '480p' : '720p';
}

export function buildGenerationPayload(modelId, request, userId, runId) {
  const model = getModel(modelId);
  if (!model) throw new Error('unsupported_model');
  if (model.availability !== 'available') throw new Error('model_not_available');

  const prompt = first(request.prompt);
  const aspect = first(request.aspect_ratio, model.category === 'image' ? '1:1' : '16:9');
  const resolution = first(request.resolution, model.category === 'image' ? '1K' : '720p');
  const duration = Number(request.duration) || (model.category === 'video' ? 5 : undefined);
  const images = cleanUrls(request.image_urls, 30);
  const videos = cleanUrls(request.video_urls, 10);
  const audios = cleanUrls(request.audio_urls, 5);
  const { firstFrame, lastFrame, references: referenceImages } = imageRoles(model.id, request, images);
  const explicitSourceVideo = first(request.source_video_url);
  const sourceVideo = explicitSourceVideo || videos[0] || '';
  const common = { uid: userId, user_id: userId, prompt, run_id: runId };

  if (!prompt && model.id !== 'kling-motion-control') throw new Error('prompt_required');
  if (model.input?.requires_image && !images.length && !firstFrame) throw new Error('image_required');
  if (model.input?.requires_video && !sourceVideo) throw new Error('video_required');

  if (model.category === 'image') {
    const body = {
      ...common,
      urls: images,
      input_urls: images,
      image_urls: images,
      format: 'png',
      output_format: 'png',
      aspect_ratio: aspect,
      size: aspect,
      resolution
    };
    if (model.id === 'wan-2-7-image') {
      body.quality = first(request.quality, 'normal');
      body.tier = body.quality;
      body.enable_sequential = true;
    }
    if (model.id === 'seedream-5-pro') body.quality = resolution.toUpperCase() === '2K' ? 'high' : 'basic';
    if (model.id === 'seedream-5-lite') body.quality = 'high';
    if (model.id === 'nano-banana-2') body.google_search = request.enable_web_search !== false;
    return body;
  }

  if (['veo31-lite', 'veo31-fast', 'veo31'].includes(model.id)) {
    return {
      ...common,
      aspectRatio: aspect,
      duration: 8,
      firstFrameUrl: firstFrame,
      lastFrameUrl: lastFrame,
      imageUrls: [firstFrame, lastFrame].filter(Boolean),
      referenceImageUrls: referenceImages,
      resolution,
      quality: resolution,
      imageUrl: '',
      model: model.id === 'veo31-lite' ? 'veo3_lite' : model.id === 'veo31-fast' ? 'veo3_fast' : 'veo3'
    };
  }

  if (model.id === 'seedance25-flash') {
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    if ((firstFrame || lastFrame) && (referenceImages.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    if (referenceImages.length > 10 || videoRefs.length > 5 || audios.length > 5) throw new Error('too_many_seedance_flash_references');
    return {
      ...common,
      variant: 'flash',
      aspect_ratio: firstFrame || lastFrame ? 'adaptive' : (aspect === 'adaptive' ? '16:9' : aspect),
      duration: Math.max(4, Math.min(30, Math.ceil(Number(duration) || 5))),
      resolution: flashResolution(request.resolution),
      generate_audio: request.generate_audio !== false && request.sound !== false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages,
      reference_video_urls: videoRefs,
      reference_audio_urls: audios
    };
  }

  if (['seedance25', 'seedance20', 'seedance20-mini'].includes(model.id)) {
    return {
      ...common,
      variant: model.id === 'seedance20-mini' ? 'mini' : 'standard',
      model: model.id === 'seedance20-mini' ? 'bytedance/seedance-2-mini' : undefined,
      aspect_ratio: model.id === 'seedance25' && (firstFrame || lastFrame || sourceVideo) ? 'adaptive' : aspect,
      duration,
      resolution,
      // Sound is on unless the user asked for a silent video (same default as the website).
      generate_audio: request.generate_audio !== false && request.sound !== false,
      enable_web_search: Boolean(request.enable_web_search),
      web_search: Boolean(request.enable_web_search),
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages,
      reference_video_urls: explicitSourceVideo ? [explicitSourceVideo,...videos.filter((url) => url !== explicitSourceVideo)] : videos,
      reference_audio_urls: audios
    };
  }

  if (model.id === 'gemini-omni-flash-1-2') {
    // One mode per request (Kie): text or reference images (up to 6), a first frame (and last frame), or a video edit.
    const frameMode = Boolean(firstFrame);
    return {
      ...common,
      // No shape asked with a photo: 'auto' keeps the photo's shape.
      aspect_ratio: ['16:9', '9:16'].includes(first(request.aspect_ratio)) ? first(request.aspect_ratio) : (referenceImages.length || firstFrame ? 'auto' : '16:9'),
      duration: Math.max(3, Math.min(frameMode && lastFrame ? 10 : 15, Math.round(Number(duration) || 4))),
      resolution: resolution.toLowerCase() === '4k' ? '4k' : resolution.toLowerCase(),
      ...(frameMode ? { first_frame_url: firstFrame, ...(lastFrame ? { last_frame_url: lastFrame } : {}) } : { image_urls: referenceImages.slice(0, sourceVideo ? 5 : 6) }),
      ...(sourceVideo && !frameMode ? { video_url: sourceVideo } : {})
    };
  }

  if (['gemini-omni-video', 'gemini-omni-flash-1-1'].includes(model.id)) {
    return {
      ...common,
      aspect_ratio: aspect,
      duration,
      resolution: resolution.toLowerCase() === '4k' ? '4k' : resolution,
      image_urls: referenceImages,
      video_url: sourceVideo || undefined,
      video_start: sourceVideo ? Math.max(0, Number(request.video_start) || 0) : undefined,
      video_end: sourceVideo ? Number(request.video_end) || duration : undefined,
      audio_ids: Array.isArray(request.audio_ids) ? request.audio_ids.map(String).slice(0, 10) : []
    };
  }

  if (model.id === 'kling40') {
    const kAspect = ['auto', '16:9', '9:16', '1:1', '21:9'].includes(first(request.aspect_ratio)) ? first(request.aspect_ratio) : 'auto';
    // Kling numbers references as @image_1, @video_1 and @voice_1; ChatGPT often writes @image1 or @audio1.
    const kPrompt = prompt.replace(/@(image|video|voice|audio)_?(\d+)/gi, (_, kind, n) => `@${/audio|voice/i.test(kind) ? 'voice' : kind.toLowerCase()}_${n}`);
    return {
      ...common,
      prompt: kPrompt,
      duration: Math.max(3, Math.min(30, Math.round(duration))),
      resolution: resolution.toLowerCase() === '1080p' ? '1080p' : '720p',
      aspect_ratio: kAspect,
      image_urls: referenceImages.slice(0, 10),
      video_urls: (explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos).slice(0, 5),
      audio_urls: audios.slice(0, 3),
      keep_original_sound: true
    };
  }
  if (model.id === 'magi-2-5') {
    // Like MAGI-2, with more references (lib/reapi/magi25-request.cjs). Without a shape a first frame keeps its own.
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    if ((firstFrame || lastFrame) && (referenceImages.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    const asked = first(request.aspect_ratio);
    const shapes = firstFrame ? ['16:9', '9:16', '1:1', '4:3', '3:4'] : ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
    return {
      ...common,
      duration: Math.max(4, Math.min(30, Math.round(duration))),
      resolution: '1080p',
      aspect_ratio: shapes.includes(asked) ? asked : (firstFrame ? 'auto' : '16:9'),
      generate_audio: request.generate_audio !== false && request.sound !== false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages.slice(0, 30),
      reference_video_urls: videoRefs.slice(0, 10),
      reference_audio_urls: audios.slice(0, 10)
    };
  }
  if (model.id === 'magi-2') {
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    if ((firstFrame || lastFrame) && (referenceImages.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    const magiAspect = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].includes(first(request.aspect_ratio)) ? first(request.aspect_ratio) : '16:9';
    return {
      ...common,
      duration: Math.max(4, Math.min(30, Math.round(duration))),
      resolution: '1080p',
      aspect_ratio: magiAspect,
      generate_audio: request.generate_audio !== false && request.sound !== false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages.slice(0, 10),
      reference_video_urls: videoRefs.slice(0, 5),
      reference_audio_urls: audios.slice(0, 5)
    };
  }
  if (model.id === 'muse-video-2') {
    // A first frame (and last frame) or references; frames are never mixed with references (lib/reapi/muse2-request.cjs).
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    if ((firstFrame || lastFrame) && (referenceImages.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    const museAspect = ['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'].includes(first(request.aspect_ratio)) ? first(request.aspect_ratio) : 'auto';
    return {
      ...common,
      duration: Math.max(4, Math.min(30, Math.round(duration))),
      resolution: '720p',
      aspect_ratio: museAspect,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages.slice(0, 20),
      reference_video_urls: videoRefs.slice(0, 5),
      reference_audio_urls: audios.slice(0, 5)
    };
  }
  if (model.id === 'happywan') {
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    if ((firstFrame || lastFrame) && (referenceImages.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    const asked = first(request.aspect_ratio);
    // With a frame, "adaptive" keeps the picture's shape; otherwise 16:9 unless the user asked for a shape.
    const hwAspect = ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].includes(asked) ? asked : (firstFrame || lastFrame ? 'adaptive' : '16:9');
    const hwResolution = ['480p', '1080p'].includes(resolution.toLowerCase()) ? resolution.toLowerCase() : '720p';
    return {
      ...common,
      duration: Math.max(2, Math.min(45, Math.round(duration))),
      resolution: hwResolution,
      aspect_ratio: hwAspect,
      generate_audio: request.generate_audio !== false && request.sound !== false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      reference_image_urls: referenceImages.slice(0, 10),
      // One video: HappyWan edits it (lib/reapi/happywan-request.cjs).
      reference_video_urls: videoRefs.slice(0, 1),
      reference_audio_urls: audios.slice(0, 5)
    };
  }
  if (model.id === 'seedance26' || model.id === 'seedance26-flash') {
    // References only (lib/reapi/seedance26-request.cjs): every image is a reference, no first or last frame.
    const flash = model.id === 'seedance26-flash';
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos;
    const asked = first(request.aspect_ratio);
    const res = resolution.toLowerCase();
    return {
      ...common,
      duration: Math.max(4, Math.min(30, Math.round(duration))),
      resolution: (flash ? ['1080p'] : ['1080p', '4k']).includes(res) ? res : '720p',
      aspect_ratio: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].includes(asked) ? asked : (referenceImages.length ? 'adaptive' : '16:9'),
      generate_audio: request.generate_audio !== false && request.sound !== false,
      reference_image_urls: referenceImages.slice(0, flash ? 10 : 30),
      reference_video_urls: videoRefs.slice(0, flash ? 5 : 10),
      reference_audio_urls: audios.slice(0, flash ? 5 : 10)
    };
  }
  if (model.id === 'kling40-flash') {
    // A first frame uses Kling's keyframe model and cannot be combined with references (the runner refuses it).
    const kAspect = ['auto', '16:9', '9:16', '1:1', '21:9', '4:3', '3:4'].includes(first(request.aspect_ratio)) ? first(request.aspect_ratio) : 'auto';
    const kPrompt = prompt.replace(/@(image|video)_?(\d+)/gi, (_, kind, n) => `@${kind.toLowerCase()}_${n}`);
    return {
      ...common,
      prompt: kPrompt,
      duration: Math.max(3, Math.min(20, Math.round(duration))),
      resolution: '720p',
      aspect_ratio: kAspect,
      ...(firstFrame ? { first_frame_url: firstFrame } : {}),
      image_urls: firstFrame ? [] : referenceImages.slice(0, 10),
      video_urls: firstFrame ? [] : (explicitSourceVideo ? [explicitSourceVideo, ...videos.filter((url) => url !== explicitSourceVideo)] : videos).slice(0, 5),
      keep_original_sound: true
    };
  }
  if (model.id === 'henshin-lite') {
    const sourceSeconds = Number(request.duration);
    return {
      run_id: runId,
      prompt,
      henshin_model: 'lite',
      mode: henshinMode(prompt, images.length),
      video_url: sourceVideo,
      image_urls: referenceImages.slice(0, 10),
      resolution: '1080p',
      // The server measures the real length and charges for it; this only has to pass the 4-30 s check.
      source_video_duration: sourceSeconds >= 4 && sourceSeconds <= 30 ? sourceSeconds : 10,
      keep_audio: request.generate_audio !== true && request.sound !== true
    };
  }
  if (model.id === 'henshin') {
    const henshinResolution = Object.hasOwn(HENSHIN_RATES, resolution.toLowerCase()) ? resolution.toLowerCase() : '720p';
    const sourceSeconds = Number(request.duration);
    return {
      run_id: runId,
      prompt,
      mode: henshinMode(prompt, images.length),
      video_url: sourceVideo,
      image_urls: referenceImages.slice(0, 30),
      resolution: henshinResolution,
      // The server measures the real length before charging; this only has to pass the 4-30 s check.
      source_video_duration: sourceSeconds >= 4 && sourceSeconds <= 30 ? sourceSeconds : 10,
      keep_audio: request.generate_audio !== true && request.sound !== true
    };
  }
  if (model.id === 'wan-3') {
    const explicitFirstFrame = first(request.first_frame_url);
    const explicitLastFrame = first(request.last_frame_url);
    if (explicitLastFrame && !explicitFirstFrame) throw new Error('last_frame_requires_first_frame');
    const videoRefs = explicitSourceVideo ? [explicitSourceVideo, ...videos.filter(url => url !== explicitSourceVideo)] : videos;
    if (explicitFirstFrame && (images.length || videoRefs.length || audios.length)) throw new Error('frames_cannot_mix_with_references');
    if (images.length > 10 || videoRefs.length > 5 || audios.length > 5) throw new Error('too_many_wan_references');
    const wanResolution = first(request.resolution, '1080p').toLowerCase();
    const price = !videoRefs.length || request.source_video_duration != null
      ? wanPricing.quote({resolution:wanResolution, duration, inputSeconds:videoRefs.length ? request.source_video_duration : 0}) : null;
    return {
      ...common,
      aspect_ratio: first(request.aspect_ratio, 'adaptive'),
      duration,
      resolution: wanResolution,
      audio: request.generate_audio !== false && request.sound !== false,
      prompt_extend: request.prompt_extend !== false,
      expected_credits: price?.displayedCredits,
      first_frame_url: explicitFirstFrame || undefined,
      last_frame_url: explicitLastFrame || undefined,
      reference_image_urls: images.slice(0, 10),
      reference_video_urls: videoRefs,
      reference_audio_urls: audios.slice(0, 5)
    };
  }

  if (model.id === 'wan27-video') {
    return {
      ...common,
      aspect_ratio: aspect,
      duration,
      resolution,
      prompt_extend: request.prompt_extend !== false,
      watermark: false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      video_url: sourceVideo || undefined,
      first_clip_url: sourceVideo || undefined,
      image_url: firstFrame || undefined,
      image_urls: [firstFrame, lastFrame].filter(Boolean),
      reference_image_urls: referenceImages,
      reference_video_urls: sourceVideo ? videos.filter((url) => url !== sourceVideo) : videos,
      reference_audio_urls: audios,
      audio_url: audios[0] || undefined
    };
  }

  if (model.id === 'happyhorse10') return { ...common, aspect_ratio: aspect, duration, resolution, image_url: firstFrame || undefined, image_urls: firstFrame ? [firstFrame] : [], reference_image_urls: referenceImages, video_url: sourceVideo || undefined };
  if (model.id === 'grok-video') return { ...common, aspect_ratio: aspect, duration, resolution, mode: 'normal', image_url: firstFrame || undefined, image_urls: firstFrame ? [firstFrame] : [] };
  if (model.id === 'kling25') return { ...common, aspect_ratio: aspect, duration, image_url: firstFrame || undefined, tail_image_url: lastFrame || undefined };
  if (model.id === 'kling26') return { ...common, aspect_ratio: aspect, duration, sound: Boolean(request.sound), image_url: firstFrame || undefined };
  if (model.id === 'kling45') return { ...common, aspect_ratio: aspect, duration, resolution, first_frame_url: firstFrame || undefined, last_frame_url: lastFrame || undefined };
  if (model.id === 'kling3-turbo') return { ...common, aspect_ratio: aspect, duration, resolution, image_url: firstFrame || undefined, image_urls: firstFrame ? [firstFrame] : [] };
  if (model.id === 'kling30') {
    return {
      ...common,
      aspect_ratio: aspect,
      duration,
      resolution,
      mode: resolution.toUpperCase() === '4K' ? '4K' : resolution === '1080p' ? 'pro' : 'std',
      sound: Boolean(request.sound),
      multi_shots: false,
      first_frame_url: firstFrame || undefined,
      last_frame_url: lastFrame || undefined,
      image_urls: [firstFrame, lastFrame].filter(Boolean)
    };
  }
  if (model.id === 'kling-motion-control') {
    // Priced by the video's real length, which the runner measures. expected_credits is only what the user was quoted.
    const seconds = Math.max(1, Math.ceil(Number(request.source_video_duration) || duration));
    return { ...common, videoUrl: sourceVideo, imageUrl: firstFrame, resolution, mode: resolution, motionModel: first(request.motion_model, 'kling26'), duration_seconds: seconds, expected_credits: quoteModel(model.id, { duration: seconds, resolution }).displayedCredits };
  }
  if (model.id === 'aleph') return { ...common, videoUrl: sourceVideo, imageUrl: firstFrame, aspectRatio: aspect };

  throw new Error('payload_adapter_unavailable');
}

function requiredHttpsUrl(value, field) {
  const raw = first(value);
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') throw new Error();
    return url.href;
  } catch {
    throw new Error(`${field}_must_be_public_https_url`);
  }
}

function audioFileDetails(url) {
  const pathname = new URL(url).pathname;
  const rawName = decodeURIComponent(pathname.split('/').pop() || 'audio.mp3');
  const fileName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 90) || 'audio.mp3';
  const extension = (fileName.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const mime = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac' }[extension];
  if (!mime) throw new Error('unsupported_audio_file_type');
  return { fileName, fileType: mime };
}

export function buildAudioPayload(audioModelId, request, userId, runId) {
  const id = normalizedModelId(audioModelId);
  if (!AUDIO_MODELS[id]) throw new Error('unsupported_audio_tool');
  const common = { uid: userId, user_id: userId, run_id: runId, kind: id };

  if (id === 'voice') {
    const supplied = Array.isArray(request.dialogue) ? request.dialogue : [];
    const fallbackText = first(request.text || request.prompt);
    const fallbackVoice = first(request.voice_id, 'Rachel');
    const dialogue = (supplied.length ? supplied : fallbackText ? [{ text: fallbackText, voice: fallbackVoice }] : [])
      .map((item) => ({ text: first(item?.text).slice(0, 4200), voice: first(item?.voice || item?.voice_id, fallbackVoice) }))
      .filter((item) => item.text);
    if (!dialogue.length) throw new Error('text_required');
    return {
      ...common,
      dialogue,
      prompt: dialogue.map((item) => item.text).join('\n'),
      stability: Math.max(0, Math.min(1, Number(request.stability) || 0.5)),
      language_code: first(request.language_code)
    };
  }

  if (id === 'transcription') {
    const audioUrl = requiredHttpsUrl(request.audio_url, 'audio_url');
    const details = audioFileDetails(audioUrl);
    return {
      ...common,
      audio_url: audioUrl,
      durationSeconds: Math.max(0, Math.min(86400, Number(request.audio_duration_seconds) || 0)),
      ...details,
      language_code: first(request.language_code),
      prompt: `Speech to text: ${details.fileName}`
    };
  }

  if (id === 'isolation' || id === 'voice-change') {
    const audioUrl = requiredHttpsUrl(request.audio_url, 'audio_url');
    const details = audioFileDetails(audioUrl);
    const payload = {
      ...common,
      audio_url: audioUrl,
      durationSeconds: Math.max(0, Math.min(86400, Number(request.audio_duration_seconds) || 0)),
      ...details,
      prompt: id === 'isolation' ? `Voice isolation: ${details.fileName}` : `Voice changer: ${details.fileName}`
    };
    if (id === 'voice-change') {
      payload.voice = first(request.voice_id);
      if (!payload.voice) throw new Error('voice_id_required');
      payload.remove_background_noise = request.remove_background_noise !== false;
    }
    return payload;
  }

  const prompt = first(request.prompt);
  const style = first(request.style);
  if (!prompt) throw new Error('prompt_required');
  if (!style) throw new Error('style_required');
  return {
    ...common,
    customMode: true,
    instrumental: Boolean(request.instrumental),
    model: first(request.music_model, 'V5_5'),
    title: first(request.title, 'SONG').slice(0, 80),
    style: style.slice(0, 1000),
    prompt: prompt.slice(0, 5000),
    vocalGender: first(request.vocal_gender).toLowerCase(),
    styleWeight: request.style_weight,
    weirdnessConstraint: request.weirdness_constraint,
    audioWeight: request.audio_weight
  };
}

export { CATALOG_VERSION, CREDIT_DISPLAY_MULTIPLIER };
