import { z } from 'zod';
import { openAIFileSchema } from './file-inputs.mjs';

// Hansora's ChatGPT apps, all served by netlify/functions/hansora-mcp.mjs with the same login, credits,
// moderation and pricing. OpenAI lets each MCP address belong to one app, so every app has a path of its own
// (path: the published plugin; testPath: the developer-mode connector used to test it before review).
// An app lists the tools and models it shows (null = all of them), may give ChatGPT instructions, and may reword a
// tool for its own job (text: fields that replace the main app's, or a function of the main app's definition).
// 'main' is Hansora AI at /mcp: it shows everything exactly as before; test/hansora-mcp/fixtures/main-app-surface.json
// holds what ChatGPT sees from it and test/hansora-mcp/apps.test.mjs fails if any of it changes.

// Said by every focused app: Hansora does not sell inside ChatGPT (OpenAI's plugin rules).
const NO_PURCHASES = [
  'Credits are shown as they appear on hansora.co.',
  'Never offer, suggest or promote buying credits, a plan or an upgrade, and never link to a pricing, top-up or checkout page. When credits run out, say so as a fact and give the account link from the tool result.',
  'If the user asks to buy, top up or pay for credits or a plan, answer in one short plain sentence that this app cannot purchase credits or take payments. Do not add a link, button, card, price, package or amount, and do not mention a pricing page.'
];

const MUSIC_MODELS = ['V5_5', 'V5', 'V4_5PLUS', 'V4_5', 'V4', 'V4_5ALL'];
const withoutFileParams = (meta) => Object.fromEntries(Object.entries(meta || {}).filter(([key]) => key !== 'openai/fileParams'));

const MUSIC = {
  id: 'music',
  path: '/music/app/mcp',
  testPath: '/music/mcp',
  name: 'Hansora Music & Sounds',
  tools: ['list_models', 'get_model', 'quote_generation', 'get_account', 'create_audio', 'create_generation', 'get_generation', 'list_generations'],
  models: ['music', 'sound-effects'],
  instructions: [
    'Hansora Music & Sounds makes songs, instrumentals and sound effects with the user\'s Hansora account.',
    'Songs and instrumentals: call create_audio with audio_tool_id music, a style (genre, mood, instruments, voice) and a prompt: the lyrics, a song idea, or a description of the instrumental. Set instrumental to true for music without singing. Write lyrics yourself when the user gives only an idea.',
    'Sound effects: call create_generation with model_id sound-effects and the sound described in English as prompt, with duration (0.5 to 30 seconds) or none to let the model choose. Say "seamless loop" in the prompt for looping ambience. When the user wants a sound effect but has not described one, use prompt "picker": the card shows ideas to choose from.',
    'quote_generation gives the price in credits before anything starts. In the same turn, right after the quote, call create_audio or create_generation to start it: do not stop to ask, and never draw your own card, button or "Generate" step, because ChatGPT already asks the user to confirm the tool call. The card shows progress and plays the result by itself; call get_generation only when the user asks about it.',
    'Both tools are always available in this app. Never say a tool is missing or not exposed: sound effects are made with create_generation ("Create a sound effect with Hansora").',
    'This app makes music and sound effects only. If the user asks for something else, such as images, videos or speech, say in one short sentence that this app makes music and sound effects.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the Hansora music and sound effect tools with their availability, inputs and prices.' },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    create_audio: {
      title: 'Create music with Hansora',
      description: 'Creates a song or an instrumental with Hansora (Suno) from a style and a prompt: lyrics, a song idea, or a description of the instrumental. quote_generation returns the exact price before anything is submitted.',
      inputSchema: z.object({
        audio_tool_id: z.enum(['music']),
        prompt: z.string().min(1).max(5000).describe('Lyrics, a song idea, or a description of the instrumental.'),
        style: z.string().min(1).max(1000).describe('Genre, mood, instruments and voice, for example "upbeat pop, female vocals, synths".'),
        instrumental: z.boolean().default(false).describe('True for music without singing.'),
        title: z.string().max(80).optional(),
        vocal_gender: z.enum(['m', 'f']).optional(),
        music_model: z.enum(MUSIC_MODELS).optional(),
        style_weight: z.number().min(0).max(1).optional(),
        weirdness_constraint: z.number().min(0).max(1).optional()
      })
    },
    create_generation: (config) => ({
      title: 'Create a sound effect with Hansora',
      description: 'Creates a sound effect from a short description: footsteps, rain, a door creak, a whoosh, ambience, UI clicks, animal sounds and more. Use prompt "picker" to show the Sound Effects picker card. quote_generation returns the exact price before anything is submitted.',
      inputSchema: z.object({
        model_id: z.enum(['sound-effects']),
        prompt: z.string().min(1).max(1000).describe('The sound, described in English, or "picker".'),
        duration: z.number().min(0.5).max(30).optional().describe('Length in seconds (0.5 to 30). Leave out to let the model choose.')
      }),
      _meta: withoutFileParams(config._meta)
    })
  }
};

const AUDIO_TOOLS = ['voice', 'isolation', 'transcription'];

const AUDIO = {
  id: 'audio',
  path: '/audio/app/mcp',
  testPath: '/audio/mcp',
  name: 'Hansora Audio',
  tools: ['list_models', 'get_model', 'quote_generation', 'get_account', 'create_audio', 'list_audio_voices', 'get_generation', 'list_generations'],
  models: AUDIO_TOOLS,
  instructions: [
    'Hansora Audio turns text into speech, turns speech in a recording into text, and cleans voice recordings, with the user\'s Hansora account.',
    'Text to speech: call create_audio with audio_tool_id voice and the words as text, or dialogue (a list of lines with voice_id) for several speakers. Call list_audio_voices to pick voices; when the user names none, choose a fitting one yourself.',
    'Speech to text: call create_audio with audio_tool_id transcription and the audio file the user attached (audio_files). language_code is optional. The transcript comes back in the result; then do what the user asked with it (show it, summarise it, translate it).',
    'Voice cleaning: call create_audio with audio_tool_id isolation and the attached audio file to remove background noise and music and keep the voice.',
    'If the user wants speech to text or voice cleaning but has not attached a file, ask them to attach an MP3, WAV, M4A, AAC, OGG or FLAC file. Videos are not accepted.',
    'quote_generation gives the price in credits before anything starts (character_count for speech, audio_duration_seconds for files when known). In the same turn, right after the quote, call create_audio to start it: do not stop to ask, and never draw your own card, button or "Generate" step, because ChatGPT already asks the user to confirm the tool call. The card shows progress and the result by itself, so do not call get_generation just to check. Exception: when the user asks something about a recording (what was decided, a summary, a translation), call get_generation in the same turn after speech to text to read the transcript, and answer from it.',
    'Never copy or imitate the voice of a real person, such as a celebrity, politician or someone the user knows: say in one short sentence that this app does not copy real people\'s voices, and offer one of the listed voices instead.',
    'This app works with speech only. If the user asks for something else, such as music, sound effects, images or videos, say in one short sentence that this app does text to speech, speech to text and voice cleaning.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the Hansora Audio tools (text to speech, speech to text, voice cleaning) with their inputs and prices.' },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    list_audio_voices: { description: 'List the voices available for text to speech.' },
    create_audio: (config) => ({
      title: 'Create audio with Hansora',
      description: 'Turns text into speech (voice), turns speech in an attached audio file into text (transcription), or removes background noise from a voice recording (isolation). quote_generation returns the exact price before anything is submitted.',
      inputSchema: z.object({
        audio_tool_id: z.enum(AUDIO_TOOLS),
        text: z.string().max(4200).optional().describe('Text to speech: the words to say, for one speaker.'),
        dialogue: z.array(z.object({
          text: z.string().min(1).max(4200),
          voice_id: z.string().optional()
        })).max(20).optional().describe('Text to speech with several speakers: one entry per line.'),
        voice_id: z.string().optional().describe('Text to speech: a voice from list_audio_voices.'),
        language_code: z.string().max(8).optional().describe('Optional language, for example "en" or "es".'),
        stability: z.number().min(0).max(1).optional(),
        audio_files: z.array(openAIFileSchema).max(1).optional().describe('Speech to text and voice cleaning: the audio file attached by the user in ChatGPT.'),
        audio_url: z.string().url().optional().describe('Speech to text and voice cleaning: a public HTTPS link to an audio file, when nothing is attached.'),
        audio_duration_seconds: z.number().positive().max(86400).optional()
      }),
      _meta: { ...(config._meta || {}), 'openai/fileParams': ['audio_files'] }
    })
  }
};

export const APPS = Object.freeze({
  // Speech to text is shown only in Hansora Audio, so Hansora AI's published tools and list stay as they were.
  main: Object.freeze({ id: 'main', path: '/mcp', name: 'Hansora AI', tools: null, models: null, hiddenModels: ['transcription'], instructions: null, text: null }),
  music: Object.freeze(MUSIC),
  audio: Object.freeze(AUDIO)
});

// Every address an MCP request can come to (the function's config.path must list each of them).
export const APP_PATHS = Object.freeze(Object.values(APPS).flatMap((app) => [app.path, app.testPath].filter(Boolean)));

export const MAIN_APP = APPS.main;

function cleanPath(pathname) {
  return String(pathname || '').replace(/\/+$/, '') || '/';
}

// The app an MCP request is for, from the address it was sent to. Anything unknown is the main app.
export function appForUrl(url) {
  let pathname = '';
  try { pathname = new URL(String(url || '')).pathname; } catch { return MAIN_APP; }
  const path = cleanPath(pathname);
  return Object.values(APPS).find((app) => app.path === path || app.testPath === path) || MAIN_APP;
}

export function toolAllowed(app, name) {
  return !app.tools || app.tools.includes(name);
}

export function modelAllowed(app, modelId) {
  if (!app.models) return !(app.hiddenModels || []).includes(String(modelId || ''));
  return app.models.includes(String(modelId || ''));
}

// The tool definition an app shows: the main app's own object unchanged, or the app's wording on top of it.
export function toolConfigFor(app, name, config) {
  const own = app.text && app.text[name];
  if (!own) return config;
  return { ...config, ...(typeof own === 'function' ? own(config) : own) };
}

// The model a tool call asks for (model_id, or audio_tool_id for audio tools), when it is not in this app.
export function refusedModel(app, input) {
  if (!app.models || !input || typeof input !== 'object') return '';
  for (const field of ['model_id', 'audio_tool_id']) {
    if (input[field] != null && !modelAllowed(app, input[field])) return String(input[field]);
  }
  return '';
}
