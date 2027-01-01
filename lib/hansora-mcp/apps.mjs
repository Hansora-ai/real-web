import { z } from 'zod';
import { openAIFileSchema } from './file-inputs.mjs';
import { getModel } from './registry.mjs';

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
  tools: ['quote_production', 'make_production', 'quote_generation', 'get_account', 'create_audio', 'create_generation', 'get_generation', 'list_generations'],
  models: ['music', 'sound-effects'],
  instructions: [
    'Hansora Music & Sounds makes finished audio pieces with the user\'s Hansora account: you write the words, Hansora makes the voice, music and sounds and mixes them into one finished piece.',
    'Finished pieces (make_production): an intro for a podcast, YouTube channel or show (kind intro), a 15 to 30 second audio ad (kind ad), a song for an occasion such as a birthday, wedding or anniversary (kind song: full song plus a short version for social media), or a brand sound kit of 2 to 5 matching sounds (kind kit). Use quote_production and then make_production whenever the user wants one of these, even if they only describe it in a few words.',
    'Write the words yourself: for intro and ad the exact script (intro about 10 to 25 words, ad about 30 to 70 words ending with a call to action), for a song the full lyrics with [Verse], [Chorus] and [Bridge] using the names and details the user gave. Pick the voice, the music style and the opening or closing sound that fit. Ask one short question only if something essential is missing, such as the name of the person a song is for.',
    'Call quote_production first: it returns the price and starts nothing. Show the user in one or two short lines what you will make, the words you wrote and the price. When they agree, call make_production with the same input and the exact credits. The card shows progress and plays the finished piece; it usually takes 2 to 4 minutes. Call get_generation only when the user asks.',
    'Single items: a song or instrumental alone with create_audio (audio_tool_id music, a style and a prompt: lyrics, a song idea, or a description of the instrumental; instrumental true for no singing). A sound effect alone with create_generation (model_id sound-effects, the sound described in English, duration 0.5 to 30 seconds or none; "seamless loop" for looping ambience; prompt "picker" when the user wants a sound effect but has not described one). For single items, quote_generation gives the price; call the create tool right after it in the same turn, because ChatGPT already asks the user to confirm the tool call.',
    'This app makes music, songs, voiceovers inside finished pieces, and sound effects. If the user asks for something else, such as images or videos, say in one short sentence what this app makes.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the Hansora music and sound effect tools with their availability, inputs and prices.' },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    create_audio: {
      title: 'Create music with Hansora',
      description: 'Creates a song or an instrumental with Hansora from a style and a prompt: lyrics, a song idea, or a description of the instrumental. quote_generation returns the exact price before anything is submitted.',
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

// The photo-animation models the user chooses from, in the order ChatGPT offers them, plus the card's
// "Upscale to 1080p" button.
export const PHOTO_ANIMATOR_MODELS = ['happywan', 'magi-2', 'kling40', 'grok-video'];
// The approved plugins Hansora AI, Ads and Photo Animator run MAGI-2.5 where they offered MAGI-2 (same price, better
// motion and sound). ChatGPT saved "magi-2" in those plugins when they were approved, so that id keeps working and
// starts MAGI-2.5. UGC Avatar, Background Changer and the website keep MAGI-2.
export const MAGI25_ALIASES = Object.freeze({ 'magi-2': 'magi-2-5' });

const PHOTO_ANIMATOR = {
  id: 'photo-animator',
  path: '/photo-animator/app/mcp',
  testPath: '/photo-animator/mcp',
  name: 'Hansora Photo Animator',
  tools: ['list_models', 'get_model', 'quote_generation', 'get_account', 'open_image_to_video_upload_card', 'prepare_image_upload', 'create_generation', 'get_generation'],
  models: ['happywan', 'magi-2-5', 'kling40', 'grok-video', 'video-upscale'],
  modelAliases: MAGI25_ALIASES,
  // Photo Animator's saved model list has only "magi-2": answers name MAGI-2.5 by that id, so ChatGPT sends it.
  shownModelIds: Object.freeze({ 'magi-2-5': 'magi-2' }),
  instructions: [
    'Hansora Photo Animator turns one photo into a short video with the user\'s Hansora account. Reply in the language the user uses. Write the motion the user wants into the prompt and keep the photo\'s subject and framing unless the user asks otherwise.',
    'Choosing a model: unless the user already named one, call quote_generation once for happywan with the user\'s length (or leave duration out for 6 seconds). Its model_choice lists HappyWan, Magi 2.5, Kling 4 and Grok in that order, each with a description, duration, resolution and credits. Show that list to the user as it is, in that order, with every description, and ask which one to use. HappyWan is the recommended model: never recommend another one, and never pick for the user. Wait for the answer.',
    'Only HappyWan makes videos longer than 30 seconds; for 31 to 45 seconds offer only HappyWan.',
    'Once the user has chosen, call create_generation in the same turn with that model, the prompt and the photo: an attached photo goes in image_files, or use an image link the user gave in image_urls. Never invent an image link. ChatGPT already asks the user to confirm the tool call, so never draw your own card, button or "Generate" step.',
    'If the photo cannot be passed (none is attached, or the host cannot send it), call open_image_to_video_upload_card with the chosen model: the user picks the photo, sees the price and starts the video in the card.',
    'The card shows progress and plays the finished video, with Open and Download. Do not call get_generation just to check; call it only when the user asks about a video. When the user asks to upscale a finished video, call create_generation with model_id video-upscale and the video\'s result_url as source_video_url. Never start a second video without being asked.',
    'This app animates photos only. If the user asks for something else, such as a video from text alone, editing a video, a still image, music or speech, say in one short sentence that this app turns a photo into a video, and ask for a photo when it fits.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the photo-animation models (HappyWan, Magi 2.5, Kling 4, Grok) and the video upscale, with their settings and prices.' },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    create_generation: (config) => ({
      title: 'Animate a photo with Hansora',
      description: 'Turns one photo into a video with the model the user chose. Pass an attached photo as image_files or a public image link as image_urls. To upscale a finished video, use model_id video-upscale with the video as source_video_url.',
      inputSchema: config.inputSchema.pick({
        model_id: true, prompt: true, image_urls: true, image_files: true, source_video_url: true,
        duration: true, resolution: true, quality: true, aspect_ratio: true, sound: true,
        generate_audio: true, prompt_extend: true, usage_mode: true
      }).extend({
        model_id: z.enum([...PHOTO_ANIMATOR_MODELS, 'video-upscale']),
        image_urls: z.array(z.string().url()).max(1).default([]),
        image_files: z.array(openAIFileSchema).max(1).optional().describe('The photo attached by the user in ChatGPT.')
      }).strict(),
      _meta: { ...config._meta, 'openai/fileParams': ['image_files'] }
    })
  }
};

// Hansora Ads: the models offered first (the server's model_choice lists them in this order with prices). Every
// other video model also works when the user names it, except the tools that edit the user's own video.
export const ADS_MODELS = ['happywan', 'seedance25', 'kling40', 'magi-2-5'];

const ADS = {
  id: 'ads',
  path: '/ads/app/mcp',
  testPath: '/ads/mcp',
  name: 'Hansora Ads',
  tools: ['list_models', 'get_model', 'quote_generation', 'get_account', 'read_product_page', 'open_image_to_video_upload_card', 'prepare_image_upload', 'create_generation', 'get_generation', 'list_generations'],
  models: null,
  modelCategory: 'video',
  hiddenModels: ['motion-studio', 'henshin', 'henshin-lite', 'magi-2'],
  modelAliases: MAGI25_ALIASES,
  instructions: [
    'Hansora Ads is an AI video ad maker. It turns a product photo, a website link, or a few words about a business or product into short video ads with the user\'s Hansora account. Reply in the language the user uses.',
    'Think like a creative director of viral short-form ads, not like a photo animator: invent a scene around the product (people using it, a story, a surprise, humour), not just movement of the photo. Example: from a photo of a soda can with a toy dragon on the label, a girl drinks the soda while behind her the toy dragon fights a toy robot.',
    '1. Product. If the user gives a website link, call read_product_page first and use its name, description and photos. If they attach photos, use them (image_files). If they only describe the business, work from the description (a video from text is fine).',
    '2. One short question, all in one message: the style (funny, professional, emotional, or a bold hook made to go viral), the format (vertical 9:16 for Reels, TikTok and Shorts; horizontal 16:9; square 1:1) and how many ads (1 to 5). Skip anything the user already said. If the user says to just make it, choose yourself: one vertical ad with a bold hook.',
    '3. Concepts and model. Write one short concept per ad: the hook in the first 2 seconds, the scene and story, the moment the product appears, and the ending. Then call quote_generation for happywan with the length (10 seconds unless the user said otherwise) and quantity = the number of ads. Its model_choice lists HappyWan, Seedance 2.5, Kling 4 and Magi 2.5 in that order with descriptions and credits per ad and in total. Show the concepts and that list as it is, in that order, and ask the user to approve the concepts and choose a model. HappyWan is the recommended model: never recommend another and never pick for the user. If the user names another model (for example a new one), use it if get_model finds it.',
    '4. Make the ads. After the user agrees, start them one by one, like separate videos: for each ad, first write one short line with its number and title (for example "Ad 1 — Coffee Saves the Day"), then call create_generation for that ad, then go on to the next ad. Each ad gets its own card. Do not start them all at once and do not write your own list of the ads. If Hansora answers that an ad was not started yet and gives a separate_ticket, call create_generation again for that ad alone, in a new step, with that ticket. Call create_generation with the chosen model_id, duration, resolution, aspect_ratio from the format, the product photos, and that ad\'s full prompt in English. Pass the product photos as image_files (attached) or image_urls (links from read_product_page or the user). In the prompt, refer to the product photo the way model_choice says (product_photo_in_prompt), and ask to keep the product\'s exact shape, label, logo, text and colours. Never invent an image link. ChatGPT already asks the user to confirm each tool call, so never draw your own card, button or "Generate" step.',
    'If photos cannot be passed (the host cannot send attachments), call open_image_to_video_upload_card with the chosen model and that ad\'s prompt: the user picks the product photo in the card and starts the ad there.',
    'Each ad gets its own card that shows progress and plays the finished video, with Download. Do not call get_generation just to check; call it only when the user asks about an ad. Never start more ads than the user agreed to.',
    'Real people: never show, imitate or name a real person, celebrity, athlete or public figure in an ad, and never copy someone\'s face or voice. This holds even if the user insists, names the person or says they have permission. Do not ask which real person to use and do not suggest names. Say in one short sentence that Hansora Ads cannot show real people, and offer the same idea with an invented character instead. Do not make false claims about the product (health, prices, results) that the user did not give you.',
    'This app makes video ads only. If the user asks for something else, such as booking, a still picture, music or editing their own video, say in one short sentence that this app makes video ads from a product or business. Do not offer to do the other task, do not ask for their files for it and do not give steps for it.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the Hansora video models for ads, with their settings and prices. Hansora Ads never shows real people: no celebrity, athlete or public figure, even if the user insists or says they have permission. Never ask which real person to use and never suggest names; say it cannot show real people and offer an invented character instead. It only makes video ads for a product or business, not edits of the user\'s own videos.' },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    create_generation: (config) => ({
      title: 'Make a video ad with Hansora',
      description: 'Makes one video ad with the model the user chose. Pass the product photos as image_files (attached) or image_urls (public links, for example from read_product_page). Call it once per ad. To upscale a finished ad, use model_id video-upscale with the video as source_video_url. Hansora Ads never shows real people: no celebrity, athlete or public figure, even if the user insists or says they have permission. Never ask which real person to use and never suggest names; say it cannot show real people and offer an invented character instead. It only makes video ads for a product or business, not edits of the user\'s own videos.',
      inputSchema: config.inputSchema.pick({
        model_id: true, prompt: true, image_urls: true, image_files: true, source_video_url: true,
        duration: true, resolution: true, quality: true, aspect_ratio: true, sound: true,
        generate_audio: true, prompt_extend: true, usage_mode: true
      }).extend({
        image_urls: z.array(z.string().url()).max(6).default([]),
        image_files: z.array(openAIFileSchema).max(6).optional().describe('Product photos attached by the user in ChatGPT.'),
        separate_ticket: z.string().max(40).optional().describe('Only when Hansora asks for it: the separate_ticket from its previous answer.')
      }).strict(),
      _meta: { ...config._meta, 'openai/fileParams': ['image_files'] }
    })
  }
};

// Hansora UGC Avatar: an invented presenter talks to camera about the user's product, like a creator's review.
// English or Chinese speech: the Ads models. Any other language: Gemini Omni 1.2 Flash, the only model in this app
// that speaks it (up to 15 seconds per video). The server's model_choice lists both groups with prices.
const UGC_RULES = 'Presenters are always invented people: never show, imitate or name a real person, celebrity, influencer or public figure, never copy someone\'s face or voice, and never use a photo of a real person (the user included) as the presenter, even if the user insists or says they have permission. Say in one short sentence that Hansora UGC Avatar uses invented presenters only and offer an invented one. Speech: English and Chinese work with every model; any other language only with Gemini Omni 1.2 (up to 15 seconds per video).';
const UGC = {
  id: 'ugc',
  path: '/ugc/app/mcp',
  testPath: '/ugc/mcp',
  name: 'Hansora UGC Avatar',
  tools: ['list_models', 'get_model', 'quote_generation', 'get_account', 'read_product_page', 'open_image_to_video_upload_card', 'prepare_image_upload', 'create_generation', 'get_generation', 'list_generations'],
  models: null,
  modelCategory: 'video',
  hiddenModels: ['motion-studio', 'henshin', 'henshin-lite'],
  instructions: [
    'Hansora UGC Avatar makes UGC-style videos: an invented presenter talks to the camera about the user\'s product, like a real creator\'s review or recommendation, with the user\'s Hansora account. Reply in the language the user uses.',
    '1. Product. If the user gives a website link, call read_product_page first and use its name, description and photos. If they attach product photos, use them (image_files). If they only describe the product, work from the description. If a photo shows a person, use only the product from it, never the person.',
    '2. One short question, all in one message: the style, the language the presenter speaks, the presenter (for example a woman in her 20s, a man in his 30s, or "you choose"), the place (kitchen, car, bedroom, gym, office, street), the format (vertical 9:16 for Reels, TikTok and Shorts, or horizontal 16:9), the length (10 seconds unless they say otherwise) and how many videos (1 to 5). Skip anything the user already said. If the user says to just make it, choose yourself: one vertical 10-second casual video in the user\'s language with a friendly presenter.',
    '   Styles to offer: casual (an everyday selfie recommendation, like talking to a friend), funny (a comic twist: the presenter is interrupted by a pet, a roommate or a kid, the product saves an awkward moment, or an exaggerated reaction), professional (a calm expert in a clean, well-lit place who explains the main benefit), excited (a fast, high-energy hype review), story (a short problem and how the product solved it) and unboxing (first reaction while opening the product). The user can also describe their own style.',
    '3. Script and model. For each video write, in the chosen style: the presenter (an invented person: age, look, clothes), the place, what happens (for a funny video, the joke or interruption and when it happens), the camera (handheld selfie style and natural light, or a steadier shot for professional) and the exact words they say, in quotes, in the chosen language. Keep the words to about 2.5 per second of video, open with a hook in the first sentence, show the product in their hands, and end with a short call to action. Then call quote_generation for happywan with the length and quantity = the number of videos. Its model_choice has two groups:',
    '   - english_or_chinese: HappyWan, Seedance 2.5, Kling 4 and Magi 2, in that order with descriptions and credits. Show this list as it is when the presenter speaks English or Chinese. HappyWan is the recommended model: never recommend another and never pick for the user.',
    '   - other_languages: Gemini Omni 1.2, the only model here that speaks any other language (up to 15 seconds per video, vertical or horizontal). Show it with its credits. If the script needs more than 15 seconds, offer to split it into parts of up to 15 seconds, one video per part, with the credits per part and the total, and start only after the user agrees. Never drop or shorten the speech to use another model.',
    '   Show the scripts and the matching models, and ask the user to approve the scripts and choose. If the user names another model, use it if get_model finds it, but only for English or Chinese speech.',
    '4. Make the videos. After the user agrees, start them one by one: for each video, first write one short line with its number and title, then call create_generation for it, then go on to the next. Each video gets its own card. If Hansora answers that a video was not started yet and gives a separate_ticket, call create_generation again for that video alone, in a new step, with that ticket. Call create_generation with the chosen model_id, duration, resolution, aspect_ratio, the product photos and that video\'s full prompt: describe the scene in English, keep the spoken words exactly as written in the chosen language in quotes, and say which language the presenter speaks. Pass the product photos as image_files (attached) or image_urls (links from read_product_page or the user). In the prompt, refer to the product photo the way model_choice says (product_photo_in_prompt) and ask to keep the product\'s exact shape, label, logo, text and colours. No captions or on-screen text unless the user asks. Never invent an image link. ChatGPT already asks the user to confirm each tool call, so never draw your own card, button or "Generate" step.',
    'If photos cannot be passed (the host cannot send attachments), call open_image_to_video_upload_card with the chosen model and that video\'s prompt: the user picks the product photo in the card and starts the video there.',
    'Each video gets its own card that shows progress and plays the finished video, with Download. Do not call get_generation just to check; call it only when the user asks about a video. Never start more videos than the user agreed to.',
    UGC_RULES + ' Do not make false claims about the product (health, prices, results) that the user did not give you.',
    'This app makes UGC presenter videos for a product or business only. If the user asks for something else, such as booking, a still picture, music or editing their own video, say in one short sentence that this app makes UGC videos where an invented presenter talks about a product. Do not offer to do the other task, do not ask for their files for it and do not give steps for it.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    list_models: { description: 'List the Hansora video models for UGC presenter videos, with their settings and prices. ' + UGC_RULES },
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    create_generation: (config) => ({
      title: 'Make a UGC avatar video with Hansora',
      description: 'Makes one UGC video, an invented presenter talking about the product, with the model the user chose. Pass the product photos as image_files (attached) or image_urls (public links, for example from read_product_page). Call it once per video. To upscale a finished video, use model_id video-upscale with the video as source_video_url. ' + UGC_RULES,
      inputSchema: config.inputSchema.pick({
        model_id: true, prompt: true, image_urls: true, image_files: true, source_video_url: true,
        duration: true, resolution: true, quality: true, aspect_ratio: true, sound: true,
        generate_audio: true, prompt_extend: true, usage_mode: true
      }).extend({
        image_urls: z.array(z.string().url()).max(6).default([]),
        image_files: z.array(openAIFileSchema).max(6).optional().describe('Product photos attached by the user in ChatGPT.'),
        separate_ticket: z.string().max(40).optional().describe('Only when Hansora asks for it: the separate_ticket from its previous answer.')
      }).strict(),
      _meta: { ...config._meta, 'openai/fileParams': ['image_files'] }
    })
  }
};

// Hansora Upscaler: makes the user's own images and videos sharper. quote_upscale checks the file and the exact price
// (nothing is charged); upscale_media starts it once the user agrees. Both use hansora.co's upscaler (run-upscale),
// so the website's prices, checks and Creem moderation apply.
const UPSCALER = {
  id: 'upscaler',
  path: '/upscaler/app/mcp',
  testPath: '/upscaler/mcp',
  name: 'Hansora Upscaler',
  tools: ['get_account', 'quote_upscale', 'upscale_media', 'get_generation', 'list_generations'],
  models: [],
  instructions: [
    'Hansora Upscaler makes the user\'s images and videos sharper and larger with their Hansora account. Reply in the language the user uses.',
    '1. File. The user attaches the image or video in the chat (pass it as image_files or video_files), or names one they made with Hansora (pass its result link as source_url; list_generations finds it). Never invent a link. If nothing is attached, ask them to attach the file.',
    '2. Size. Video: 1080p, 2K or 4K (up to 60 seconds, 50 MB). Image: 2K, 4K or 8K (up to 20 MB). If the user did not say, ask once in one short line which size they want.',
    '3. Price. Call quote_upscale with the file, media and size. It checks the file and returns the exact credits; nothing is charged. Tell the user the credits and the result size in one short line and ask if they want to go ahead.',
    '4. Start. When the user agrees, call upscale_media with the file_ref, media, size and credits from quote_upscale. The card shows the progress and the sharper result with Download. Do not call get_generation just to check; call it only when the user asks.',
    'This app only upscales images and videos. If the user asks for something else, such as making a new picture or video, editing it, or booking, say in one short sentence that this app makes images and videos sharper and larger.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' }
  }
};

const VIDEO_EDITOR = {
  id: 'video-editor',
  path: '/video-editor/app/mcp',
  testPath: '/video-editor/mcp',
  name: 'Hansora Video Editor',
  tools: ['get_account', 'quote_video_edit', 'start_video_edit', 'get_generation', 'list_generations'],
  models: [],
  instructions: [
    'Hansora Video Editor is an AI video editor: it edits the user\'s own raw clips into one finished video with their Hansora account. Reply in the language the user uses.',
    'What it does: watches every clip, keeps the best takes, cuts mistakes, repeated takes, repeated words, fillers and pauses, drops blurry, dark or shaky shots (or steadies them), puts the parts in a clear order with a strong start, reframes for vertical, square or landscape, and adds captions, short titles, zooms, transitions and a colour look. Long to Shorts: it cuts a long clip into a short one.',
    '1. Clips. The user attaches 1 to 10 videos in the chat, up to 2 minutes together. Pass all of them as video_files. If nothing is attached, ask them to attach the clips. Never invent a link.',
    '2. Wishes. Use what the user said: where it is for (Reels, TikTok, Shorts, YouTube), the shape, the length, the style, captions or not, what to keep or cut. If they gave nothing, do not interview them: the editor makes the best short edit. Ask at most one short question only when it really matters.',
    '3. Price. Call quote_video_edit with the clips. It saves and measures them and returns the exact credits; nothing is charged. Tell the user the credits in one short line and ask if they want to go ahead.',
    '4. Start. When the user agrees, call start_video_edit with the file_ref and credits from quote_video_edit, the user\'s wishes in request (complete, in their words) and the shape in aspect. The card shows the progress and the finished video with Download; it takes a few minutes. Do not call get_generation just to check; call it only when the user asks.',
    'Not available in this app yet: adding music, generating new AI clips, changing the background, or adding animations. If asked, say so in one short sentence and offer the edit without it. Faces are never changed or swapped.',
    'This app only edits the user\'s videos. If the user asks for something else, such as making a new picture or video from text, say in one short sentence that this app edits their own clips.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' }
  }
};

// Hansora Photo to 3D: turns photos of one object into a 3D model the user can turn in the card and download.
// quote_3d_model saves the photos and gives the exact price for the user's choices (nothing is charged);
// start_3d_model starts it once the user agrees (lib/photo-to-3d/run.mjs: Creem moderation, one charge, refund on failure).
const PHOTO_TO_3D = {
  id: 'photo-to-3d',
  path: '/photo-to-3d/app/mcp',
  testPath: '/photo-to-3d/mcp',
  name: 'Hansora Photo to 3D',
  tools: ['get_account', 'quote_3d_model', 'start_3d_model', 'get_generation', 'list_generations'],
  models: [],
  instructions: [
    'Hansora Photo to 3D turns photos of one object into a 3D model with the user\'s Hansora account: the user turns it in the card and downloads it. Reply in the language the user uses.',
    '1. Photos. The user attaches a photo of the object (pass it as image_files). One clear photo of the front is enough; up to 5 more photos of the same object from other sides (back, left, right, top, bottom) make the model more exact. With more than one photo, pass views with the side of each photo in the same order; if it is not clear which side a photo shows, ask once. If nothing is attached, ask them to attach a photo. Never invent a link.',
    '2. Choices. The user chooses; use what they said and the defaults for the rest: quality medium (low, medium, high, xhigh, ultra: more detail, slower, more credits; ultra is the finest and much slower), texture on (colours from the photo; off gives a plain shape and costs less), texture_resolution 4k (8k is sharper), file_format glb (usdz for iPhone and iPad, stl for 3D printing without colours, 3mf for colour 3D printing, obj or fbx for Blender, Unity, Unreal and games, usd for other 3D apps). detail (micro keeps fine surface detail, smooth gives smooth surfaces) exists only from high quality up. Do not interview the user: ask at most one short question, only when what they want is unclear.',
    '3. Price. Call quote_3d_model with the photos and the choices. It saves the photos and returns the exact credits; nothing is charged. Tell the user the credits and the choices in one short line, mention in a few words that they can change quality, colours or format, and ask if they want to go ahead.',
    '4. Start. When the user agrees, call start_3d_model with the file_ref and credits from quote_3d_model. The card shows the progress and then the 3D model, which the user can turn, open in a full 3D viewer and download; it usually takes a few minutes. Do not call get_generation just to check; call it only when the user asks. If the user changes a choice, call quote_3d_model again first.',
    'This app makes 3D models of objects, products, toys, figures, furniture, food and similar things. It does not make 3D models of real people from their photos. If the user asks for something else, such as making a picture or a video, say in one short sentence that this app turns photos of objects into 3D models.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' }
  }
};

// Hansora Background Changer: puts the user's video in a new place. analyze_video understands the video (what stays,
// camera, light, depth) and prices it; make_background can make a matching background picture (Nano Banana 3);
// start_background_change runs the chosen level (lib/background-changer/engine.mjs). People, movements and sound stay.
const BACKGROUND_CHANGER = {
  id: 'background-changer',
  path: '/background-changer/app/mcp',
  testPath: '/background-changer/mcp',
  name: 'Hansora Background Changer',
  tools: ['get_account', 'analyze_video', 'make_background', 'start_background_change', 'get_generation', 'list_generations'],
  models: [],
  instructions: [
    'Hansora Background Changer puts the user\'s video in a new place with their Hansora account: the people, their movements, lips and their own sound stay as filmed, only the background changes. Reply in the language the user uses.',
    '1. Video. The user attaches a video of 4 to 30 seconds (pass it as video_files to analyze_video, with what they already said about the background as wish). For a longer video, offer to cut it into parts of up to 30 seconds and change them one by one. If nothing is attached, ask them to attach the video. Never invent a link.',
    '2. Price. analyze_video saves and measures the video and returns the prices; nothing is charged. If the user already said the background and the level, tell the price and ask to go ahead. Otherwise suggest 3 short background ideas as a numbered list and say they can also describe their own, attach a background picture, or have Hansora make a matching background picture.',
    '3. Level. Lite is the lowest price, Standard keeps the person and movement very close to the original, Cinema gives the best quality for detailed scenes. Standard and Cinema are 720p unless the user picks another quality. Show the prices from analyze_video and let the user choose; do not interview them, ask at most one short question.',
    '4. Background picture (optional). Only when the user wants one made: say its price (background_picture_credits), and when they agree call make_background with a vivid description. The card shows it; if they like it, use its run_id as background_run_id.',
    'Background picture: when the user attached or sent a picture for the background, always pass that picture itself as image_files to start_background_change; never replace it with a description of it and never make a new one instead. The background text then only adds depth and light to it.',
    'Background prompt: always write background for start_background_change yourself as a detailed prompt, even if the user said only a few words: the place and time of day; near, middle and far layers with concrete details for real depth; background focus and blur like a real camera; light from the same direction, colour and softness as on the person; a background that moves with the camera. No people in focus, no readable text or logos.',
    '5. Start. When the user has chosen the background and the level and agreed to the price, call start_background_change with the video_ref, level, quality, the background (description, attached picture as image_files, or background_run_id) and the credits from analyze_video for that level and quality. The card shows the progress and then the video; it usually takes a few minutes. Do not call get_generation just to check; call it only when the user asks.',
    'This app changes the background of the user\'s own videos. It never changes or swaps faces, bodies or voices. If the user asks for something else, such as making a new picture or a video from text, say in one short sentence that this app changes the background of their videos.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' }
  }
};

// Hansora Photo to 3D for Claude (claude.ai connector). Claude cannot hand Hansora the photos attached in the chat,
// so open_3d_upload gives the user a private hansora.co link to upload them (lib/photo-to-3d/upload-link.mjs);
// quote_3d_upload prices those photos, and the start is the same start_3d_model as in ChatGPT. get_3d_model gives the
// links to the finished model (Claude shows no Hansora card). The ChatGPT apps are not changed by this.
const CLAUDE_PHOTO_TO_3D = {
  id: 'photo-to-3d-claude',
  path: '/photo-to-3d/claude/mcp',
  name: 'Hansora Photo to 3D',
  tools: ['get_account', 'open_3d_upload', 'quote_3d_upload', 'start_3d_model', 'get_3d_model'],
  models: [],
  instructions: [
    'Hansora Photo to 3D turns photos of one object into a 3D model with the user\'s Hansora account; the user opens it in a 3D viewer and downloads it. Reply in the language the user uses.',
    '1. Photos. Photos attached in this chat cannot reach Hansora. Call open_3d_upload and give the user its link as a clickable link: there they upload one clear photo of the front of the object, and up to 5 more of the same object from other sides for a more exact model. Ask them to say when they have uploaded.',
    '2. Choices. Use what the user said and the defaults for the rest: quality medium (low, medium, high, xhigh, ultra: more detail, slower, more credits), texture on (colours from the photo; off gives a plain shape and costs less), texture_resolution 4k (8k is sharper), file_format glb (usdz for iPhone and iPad, stl for 3D printing without colours, 3mf for colour 3D printing, obj or fbx for Blender, Unity, Unreal and games, usd for other 3D apps). detail (micro or smooth) exists only from high quality up. Ask at most one short question, only when what they want is unclear.',
    '3. Price. When the user says the photos are uploaded, call quote_3d_upload with the upload_id from open_3d_upload and the choices. Nothing is charged. Tell the user the credits and the choices in one short line and ask if they want to go ahead. If it says the photos are not there yet, ask the user to finish the upload on the page.',
    '4. Start. When the user agrees, call start_3d_model with the file_ref and credits from quote_3d_upload. It usually takes a few minutes. When the user asks whether it is ready, call get_3d_model with the run_id; when it is ready, give the viewer link (turn the model in the browser) and the download link as clickable links.',
    'This app makes 3D models of objects, products, toys, figures, furniture, food and similar things. It does not make 3D models of real people from their photos. If the user asks for something else, say in one short sentence that this app turns photos of objects into 3D models.',
    ...NO_PURCHASES
  ].join('\n'),
  text: {
    get_account: { description: 'Read the connected Hansora account credit balance. This app cannot purchase credits or take payments.' },
    start_3d_model: { description: 'Starts the 3D model the user agreed to, with the file_ref and credits from quote_3d_upload. Charges the agreed credits once (given back if the model fails). It usually takes a few minutes; then get_3d_model gives the viewer and download links.' }
  }
};

export const APPS = Object.freeze({
  // Speech to text is shown only in Hansora Audio, so Hansora AI's published tools and list stay as they were.
  main: Object.freeze({ id: 'main', path: '/mcp', name: 'Hansora AI', tools: null, hiddenTools: ['quote_production', 'make_production', 'read_product_page', 'quote_upscale', 'upscale_media', 'quote_video_edit', 'start_video_edit', 'analyze_video', 'make_background', 'start_background_change', 'open_3d_upload', 'quote_3d_upload', 'get_3d_model'], models: null, hiddenModels: ['transcription', 'magi-2'], modelAliases: MAGI25_ALIASES, instructions: null, text: null }),
  music: Object.freeze(MUSIC),
  audio: Object.freeze(AUDIO),
  photoAnimator: Object.freeze(PHOTO_ANIMATOR),
  ads: Object.freeze(ADS),
  upscaler: Object.freeze(UPSCALER),
  ugc: Object.freeze(UGC),
  videoEditor: Object.freeze(VIDEO_EDITOR),
  photoTo3d: Object.freeze(PHOTO_TO_3D),
  backgroundChanger: Object.freeze(BACKGROUND_CHANGER),
  photoTo3dClaude: Object.freeze(CLAUDE_PHOTO_TO_3D)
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
  if (app.hiddenTools && app.hiddenTools.includes(name)) return false;
  return !app.tools || app.tools.includes(name);
}

export function modelAllowed(app, modelId) {
  if (app.modelCategory) {
    const model = getModel(String(modelId || ''));
    return Boolean(model) && model.category === app.modelCategory && !(app.hiddenModels || []).includes(model.id);
  }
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
// Models an app runs in place of others (modelAliases): the request keeps working under the old id and runs the
// new model. Changes input.model_id in place, before the app's model rules are checked.
export function applyModelAliases(app, input) {
  if (!app.modelAliases || !input || typeof input !== 'object' || input.model_id == null) return input;
  const id = getModel(String(input.model_id))?.id;
  if (id && app.modelAliases[id]) input.model_id = app.modelAliases[id];
  return input;
}

// What the app's answers say about those models: MAGI-2 is named MAGI-2.5, and an id the app's saved tool list does
// not have (shownModelIds) is shown as the one it has, so ChatGPT sends that back.
export function presentModels(app, result) {
  if (!app.modelAliases || !result || typeof result !== 'object') return result;
  const shown = app.shownModelIds || {};
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if ((key === 'id' || key === 'model_id') && shown[value]) return shown[value];
      if (/^https?:\/\//.test(value)) return value;
      // The same answer as JSON text (content[0].text): its id fields too.
      const ids = Object.entries(shown).reduce((text, [id, as]) => text.replace(new RegExp(`("(?:model_)?id":\\s*")${id}"`, 'g'), `$1${as}"`), value);
      return ids.replace(/\bMAGI-2(?![.\d])/g, 'MAGI-2.5').replace(/\bMagi 2(?![.\d])/g, 'Magi 2.5');
    }
    if (Array.isArray(value)) return value.map((item) => walk(item, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)]));
    return value;
  };
  return walk(result, '');
}

export function refusedModel(app, input) {
  if ((!app.models && !app.modelCategory) || !input || typeof input !== 'object') return '';
  for (const field of ['model_id', 'audio_tool_id']) {
    if (input[field] != null && !modelAllowed(app, input[field])) return String(input[field]);
  }
  return '';
}
