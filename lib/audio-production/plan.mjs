// Hansora Music & Sounds productions: what a finished piece is made of and what it costs.
// ChatGPT writes the words (script, lyrics) and describes the music and sounds; Hansora makes every part with its
// voice, music and sound-effect tools, then mixes them into one finished piece (finish.cjs / mix.cjs).
//   intro: a podcast, YouTube or show intro: voiceover over a music bed with an opening sound.
//   ad:    a 15-30 second radio-style ad: voiceover over a jingle, with a closing sound.
//   song:  a song for an occasion (birthday, wedding, anniversary...): the full song plus a short version.
//   kit:   a brand sound kit: 2 to 5 matching sounds (intro, outro, notification, background loop...) and a preview.
// The price is the sum of the parts; mixing is free.
import { buildAudioPayload, quote } from '../hansora-mcp/registry.mjs';

export const SOURCE = 'audio-production';
export const KINDS = ['intro', 'ad', 'song', 'kit'];
export const NAMES = { intro: 'Intro', ad: 'Audio ad', song: 'Song for an occasion', kit: 'Sound kit' };
export const VOICES = {
  Rachel: 'calm female', Sarah: 'soft female', Laura: 'upbeat female', Alice: 'confident British female', Matilda: 'friendly female', Lily: 'warm British female', Aria: 'expressive female',
  Roger: 'confident male', George: 'warm British male', Daniel: 'authoritative British male', Brian: 'deep male', Will: 'friendly young male', Eric: 'smooth male', Chris: 'casual male', Liam: 'clear male', Charlie: 'natural Australian male', Bill: 'trustworthy older male'
};
export const MAX_SCRIPT = { intro: 600, ad: 700 };
const LEAD = { intro: 1.5, ad: 1.0 };

const clean = (value, max) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

// input → { parts: [{ role, model_id, required, at?, loop?, name?, request }], recipe, credits }
export function plan(input) {
  const kind = input.kind;
  if (!KINDS.includes(kind)) throw Object.assign(new Error('unknown_production'), { code: 'unknown_production' });
  const parts = [];
  if (kind === 'intro' || kind === 'ad') {
    const script = String(input.script || '').trim().slice(0, MAX_SCRIPT[kind]);
    if (!script) throw Object.assign(new Error('script_required'), { code: 'script_required' });
    const voice = VOICES[input.voice] ? input.voice : (kind === 'ad' ? 'Roger' : 'Rachel');
    parts.push({ role: 'voice', model_id: 'voice', required: true, request: { text: script, voice_id: voice } });
    parts.push({ role: 'music', model_id: 'music', required: true, request: {
      prompt: clean(input.music || (kind === 'ad' ? 'short catchy jingle' : 'energetic intro theme'), 1000),
      style: clean(input.music_style || (kind === 'ad' ? 'upbeat commercial jingle' : 'modern podcast intro'), 1000),
      instrumental: true, title: clean(input.title || NAMES[kind], 80)
    } });
    const sounds = [
      ...(input.opening_sound ? [{ prompt: input.opening_sound, at: 'start' }] : []),
      ...(input.closing_sound ? [{ prompt: input.closing_sound, at: 'end' }] : [])
    ];
    sounds.forEach((sound, index) => parts.push({ role: `sound${index + 1}`, model_id: 'sound-effects', required: false, at: sound.at, request: { prompt: clean(sound.prompt, 300), duration: 2 } }));
    return { kind, parts, recipe: { type: 'spot', lead: LEAD[kind], file_name: clean(input.title || NAMES[kind], 60) }, credits: price(parts) };
  }
  if (kind === 'song') {
    const lyrics = String(input.lyrics || '').trim().slice(0, 5000);
    if (!lyrics) throw Object.assign(new Error('lyrics_required'), { code: 'lyrics_required' });
    parts.push({ role: 'music', model_id: 'music', required: true, request: {
      prompt: lyrics, style: clean(input.music_style || 'warm pop, joyful', 1000), instrumental: false,
      title: clean(input.title || 'A song for you', 80), ...(input.singer === 'male' ? { vocal_gender: 'm' } : input.singer === 'female' ? { vocal_gender: 'f' } : {})
    } });
    return { kind, parts, recipe: { type: 'song' }, credits: price(parts) };
  }
  const sounds = (Array.isArray(input.sounds) ? input.sounds : []).slice(0, 5);
  if (sounds.length < 2) throw Object.assign(new Error('sounds_required'), { code: 'sounds_required' });
  const look = clean(input.brand_style, 200);
  sounds.forEach((sound, index) => {
    const loop = Boolean(sound.loop);
    const words = [clean(sound.description, 300), look && `in the style of: ${look}`, loop && 'seamless loop'].filter(Boolean).join(', ');
    const duration = Math.max(0.5, Math.min(loop ? 30 : 10, Number(sound.seconds) || (loop ? 15 : 2)));
    parts.push({ role: `sound${index + 1}`, model_id: 'sound-effects', required: true, loop, name: clean(sound.name || `Sound ${index + 1}`, 40), request: { prompt: words, duration } });
  });
  return { kind, parts, recipe: { type: 'kit' }, credits: price(parts) };
}

function partCredits(part) {
  if (part.model_id === 'voice') return quote('voice', { character_count: part.request.text.length }).displayedCredits;
  if (part.model_id === 'sound-effects') return quote('sound-effects', { duration: part.request.duration }).displayedCredits;
  return quote(part.model_id, part.request).displayedCredits;
}
export function price(parts) { return Number(parts.reduce((sum, part) => sum + partCredits(part), 0).toFixed(2)); }

// The run-audio request of one part.
export function partPayload(part, userId, runId) {
  if (part.model_id === 'sound-effects') {
    const text = part.request.prompt;
    return { uid: userId, user_id: userId, run_id: runId, kind: 'sfx', text, prompt: text, duration_seconds: part.request.duration, loop: Boolean(part.loop), prompt_influence: 0.3 };
  }
  return buildAudioPayload(part.model_id, part.request, userId, runId);
}
