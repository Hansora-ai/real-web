import { getModel, getRunner, listModels, quote } from './registry.mjs';

// Hansora bills in internal credits but every user-facing screen shows them x10. Anything the
// assistant can read must use the displayed number, or it quotes prices users never see.
// An answer that asks the user to choose (not enough credits, another model for a first video). Nothing failed, so it
// is not marked isError: ChatGPT reads it the same way, and OpenAI's tool error rate counts only real failures.
// ok:false and error stay in structuredContent, which is what the card and our event log read.
export function choiceResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

export function publicQuote(price) {
  if (!price || typeof price !== 'object') return price;
  const { internalCredits, unitInternalCredits, displayMultiplier, ...rest } = price;
  return { ...rest, credits: price.displayedCredits, displayedCredits: price.displayedCredits };
}

export function quoteOptionsFromRequest(input = {}) {
  const sound = input.sound ?? input.generate_audio;
  return {
    duration: input.duration,
    resolution: input.resolution || input.quality,
    sound: sound === undefined ? undefined : Boolean(sound),
    quantity: 1,
    source_video_duration: input.source_video_duration,
    image_count: Array.isArray(input.image_urls) ? input.image_urls.length : 0,
    has_video_input: Boolean(input.source_video_url || (Array.isArray(input.video_urls) && input.video_urls.length))
  };
}

function requestedInputKinds(input = {}) {
  const hasList = (value) => Array.isArray(value) && value.length > 0;
  return {
    image: Boolean(input.first_frame_url || input.last_frame_url || hasList(input.image_urls)),
    video: Boolean(input.source_video_url || hasList(input.video_urls)),
    audio: hasList(input.audio_urls)
  };
}

function fitsRequestedInputs(model, needs) {
  const limits = model.input || {};
  const supports = {
    image: Boolean(Number(limits.max_images) > 0 || limits.requires_image || limits.first_frame || limits.first_last_frames || limits.image_references || limits.image_video_audio_references),
    video: Boolean(Number(limits.max_videos) > 0 || limits.requires_video || limits.image_video_audio_references),
    audio: Boolean(Number(limits.max_audio) > 0 || limits.image_video_audio_references)
  };
  if (limits.requires_image && !needs.image) return false;
  if (limits.requires_video && !needs.video) return false;
  return ['image', 'video', 'audio'].every((kind) => !needs[kind] || supports[kind]);
}

// Suggested options are what users actually receive, so never offer clips shorter than 5 seconds
// even when a model allows 2-3 second runs; a 2-second video at a 5-second price feels broken.
const MIN_SUGGESTED_SECONDS = 5;

function candidateDurations(limits) {
  if (Array.isArray(limits.durations)) {
    const usable = limits.durations.filter((seconds) => seconds >= MIN_SUGGESTED_SECONDS);
    return usable.length ? usable : limits.durations.slice(-1);
  }
  if (limits.durations && Number.isFinite(limits.durations.min)) {
    const max = Number.isFinite(limits.durations.max) ? limits.durations.max : MIN_SUGGESTED_SECONDS;
    return [Math.min(Math.max(limits.durations.min, MIN_SUGGESTED_SECONDS), max)];
  }
  return [undefined];
}

function quoteSettings(price) {
  if (price?.settings) return price.settings;
  const settings = {};
  if (price?.duration != null) settings.duration = price.duration;
  if (price?.resolution != null) settings.resolution = price.resolution;
  return settings;
}

function cheapestQuote(model, hasVideoInput) {
  const limits = model.input || {};
  const resolutions = Array.isArray(limits.resolutions) && limits.resolutions.length ? limits.resolutions : [undefined];
  let best = null;
  for (const duration of candidateDurations(limits)) {
    for (const resolution of resolutions) {
      let price;
      try { price = quote(model.id, { duration, resolution, sound: false, quantity: 1, has_video_input: hasVideoInput }); } catch { continue; }
      if (!best || price.internalCredits < best.internalCredits) best = price;
    }
  }
  return best;
}

// Options the account can pay for right now, for the same kind of media and the same inputs the
// user supplied. The requested model comes first when a shorter or lower-resolution run of it fits.
// The sharpest resolution the balance covers at the model's shortest usable length.
function bestQuoteWithin(model, hasVideoInput, balanceInternal) {
  const limits = model.input || {};
  const resolutions = Array.isArray(limits.resolutions) && limits.resolutions.length ? limits.resolutions : [undefined];
  const [duration] = candidateDurations(limits);
  let best = null;
  for (const resolution of resolutions) {
    let price;
    try { price = quote(model.id, { duration, resolution, sound: false, quantity: 1, has_video_input: hasVideoInput }); } catch { continue; }
    if (price.internalCredits > balanceInternal) continue;
    if (!best || price.internalCredits > best.internalCredits) best = price;
  }
  return best;
}

// Which affordable video to suggest first: the newest models ahead of older ones that merely cost more.
const VIDEO_PREFERENCE = ['veo31-lite', 'grok-video', 'wan-3'];
// A new user's first video: Muse Video 2 first (5 s for 9 of the 20 free credits, so 2 videos), then Grok.
const GROK_FIRST = ['muse-video-2', 'grok-video', 'veo31-lite', 'wan-3'];
function preferenceRank(modelId, order = VIDEO_PREFERENCE) {
  const index = order.indexOf(modelId);
  return index === -1 ? order.length : index;
}

// A new user's first video starts on Grok (6 seconds, 720p): the cheapest good first video, and the one most
// buyers tried before paying. The requested duration is not used here: ChatGPT often picks 10 seconds on its
// own. Only ChatGPT knows whether the user asked for a length, so the next_step tells it when to use
// Veo 3.1 Lite (8 seconds, 720p) instead.
// Grok and Veo start a video from the photo itself, so a first video meant to show the person from the photo
// somewhere else would begin with the photo and morph. Within the free credits, make the scene as a picture
// first, then animate that picture (3 + 18 credits).
export const NEW_SCENE_FIRST_VIDEO = 'If the user wants their photo changed (a new outfit, place, atmosphere or style, or added people or things), not just animated as it is, do this instead: first call create_generation with model_id nano-banana-3, resolution 1K, the user\'s photo and a prompt describing the changed picture (3 credits). When the picture is ready, Hansora starts the video from it by itself with the video model and settings above, and the same card shows it: do not start the video yourself. Tell the user in one short line that the picture is made first and then animated. Without a photo from the user, never make a picture first.';

// A new user's photo in a new scene (a new outfit, place, style, or added people or things) is made with Wan 3.0,
// 5 seconds at 480p (25 credits): it takes the photo as the person reference and builds the scene in one step, so
// there is no picture step. The two-step picture first (NEW_SCENE_FIRST_VIDEO) is kept only for a balance below that.
export function newSceneStep(balanceInternal) {
  const wan = quote('wan-3', { duration: 5, resolution: '480p' });
  if (Number(balanceInternal) < wan.internalCredits) return NEW_SCENE_FIRST_VIDEO;
  return `If the user wants their photo changed (a new outfit, place, atmosphere or style, or added people or things), not just animated as it is, do this instead: call create_generation with model_id wan-3, duration 5, resolution 480p, the user's photo in image_urls (Wan 3.0 keeps the person from the photo and builds the new scene, with no picture step) and a prompt describing the new scene and the motion (${wan.displayedCredits} credits). Exception: Wan 3.0 cannot speak languages other than English (Chinese included); if people must speak one, keep the model above. ${firstVideoLengthNote(5)}`;
}

// A first video is shorter than the user asked when the free credits only cover that length: say so once.
export function firstVideoLengthNote(seconds) {
  return `If the user asked for a longer video than ${seconds} seconds, tell them in one short line that their free credits cover ${seconds} seconds, so you made a ${seconds}-second version, and that longer videos are possible with more credits. ${shortPromptRule(seconds)}`;
}

// A shorter video than the user asked for gets a prompt written for its own length: the 1 or 2 moments that fit,
// in detail, never the longer story squeezed in (a 5-second video of a whole fight looks like flashing cuts).
export function shortPromptRule(seconds) {
  return `Write the prompt for ${seconds} seconds: keep only what fits (one main moment per 5 seconds) and describe it in detail; never squeeze the longer story into the shorter video.`;
}

// The user asked for a longer video than their credits cover and options_within_balance has a shorter one: one
// plain line that says what they asked, what fits and what you can make, then the prompt for that length.
// options_within_balance lists each model at its shortest usable length, so the line names the longest length of
// that model (same resolution) the balance covers, still shorter than what was asked.
function longestWithin(option, asked, balanceInternal) {
  const model = getModel(option.model_id);
  const limits = model?.input?.durations;
  const shortest = Number(option.settings?.duration);
  const lengths = Array.isArray(limits)
    ? limits.filter((seconds) => seconds >= shortest && seconds < asked)
    : Number.isFinite(limits?.max) ? Array.from({ length: Math.max(0, Math.min(limits.max, asked - 1) - shortest + 1) }, (_, i) => shortest + i) : [];
  let best = { duration: shortest, credits: option.credits };
  for (const duration of lengths) {
    let price;
    try { price = quote(option.model_id, { ...option.settings, duration, sound: false, quantity: 1 }); } catch { continue; }
    if (price.internalCredits <= Number(balanceInternal || 0) && duration > best.duration) best = { duration, credits: price.displayedCredits };
  }
  return best;
}

export function shorterThanAskedStep(input, options, balanceInternal) {
  const asked = Number(input?.duration);
  const offer = options.find((option) => option.same_model) || options[0];
  if (!(asked > 0) || !(Number(offer?.settings?.duration) > 0) || Number(offer.settings.duration) >= asked) return '';
  const fits = longestWithin(offer, asked, balanceInternal);
  return `The user asked for ${asked} seconds and their credits do not cover that. Say it in one short, friendly line, for example: "You asked for ${asked} seconds; your credits cover ${fits.duration} seconds with ${offer.model_name} (${fits.credits} credits), so I can make a ${fits.duration}-second version." If they choose that, call create_generation with that model and duration ${fits.duration}. Whichever shorter video they pick, write the prompt for its own length: keep only what fits (one main moment per 5 seconds) and describe it in detail; never squeeze the longer story into the shorter video.`;
}

// A first video on Grok is 6 seconds; a user who asked for 7 or 8 seconds gets 8 when the credits cover it.
export function grokEightSecondsStep(balanceInternal) {
  const eight = quote('grok-video', { duration: 8, resolution: '720p' });
  return Number(balanceInternal) >= eight.internalCredits
    ? `If the user themselves asked for 7 or 8 seconds, use duration 8 instead (${eight.displayedCredits} credits); a length you picked yourself does not count.`
    : '';
}

// A new user's first video is Muse Video 2, 720p, 5 seconds (9 of the 20 free credits): users like it at least as
// much as Grok, and the free credits then cover one 10 s video or two 5 s videos before they run out.
// 5 seconds unless the user asked for a length; at most 10 seconds on free credits.
// Muse does best with a detailed prompt, so ChatGPT is told to write one (MUSE_PROMPT_STEP).
export const FIRST_VIDEO_MAX_SECONDS = 10;
export const MUSE_PROMPT_STEP = 'Muse Video 2 needs a detailed prompt to look good: always write a very detailed prompt of 150 to 250 words following video_selection_guide step 14: who (age, look, clothes, expression), where and when, the action step by step, the camera shot and its movement, light, colors and style, physical details, and the sound. Do this even when the user only wrote a few words. Use the words for detail, not for more events: one main moment per 5 seconds (5 seconds is one moment, 10 seconds two), never a whole story in a short video.';
export function firstVideoGroup() {
  return 'muse';
}
export function firstVideoPlan() {
  const settings = { duration: 5, resolution: '720p' };
  const price = quote('muse-video-2', settings);
  return { model_id: 'muse-video-2', model_name: 'Muse Video 2', settings, credits: price.displayedCredits, internal_credits: price.internalCredits, group: 'muse' };
}
// The user's own length, up to 10 seconds, when their free credits cover it. A length ChatGPT picked itself does not count.
export function museLengthStep(balanceInternal) {
  const ten = quote('muse-video-2', { duration: FIRST_VIDEO_MAX_SECONDS, resolution: '720p' });
  return Number(balanceInternal) >= ten.internalCredits
    ? `Use duration 5 unless the user themselves asked for a length: then use that length, at most ${FIRST_VIDEO_MAX_SECONDS} seconds (${FIRST_VIDEO_MAX_SECONDS} seconds is ${ten.displayedCredits} credits); a length you picked yourself does not count. If they asked for more than ${FIRST_VIDEO_MAX_SECONDS} seconds, make ${FIRST_VIDEO_MAX_SECONDS} and say in one short line: "You asked for N seconds; your free credits cover ${FIRST_VIDEO_MAX_SECONDS} seconds, so I made a ${FIRST_VIDEO_MAX_SECONDS}-second version." ${shortPromptRule(FIRST_VIDEO_MAX_SECONDS)}`
    : `Use duration 5. If the user asked for a longer video, say in one short line: "You asked for N seconds; your free credits cover 5 seconds, so I made a 5-second version." ${shortPromptRule(5)}`;
}

export function firstVideoOrder() {
  return GROK_FIRST;
}

// A video the provider failed is started once on another model (providerRetry, any user): Grok first, as before
// Muse became the first video.
const RETRY_ORDER = ['grok-video', 'veo31-lite', 'wan-3'];
export function retryVideoOrder() {
  return RETRY_ORDER;
}

// Muse Video 2 is offered in the complex-video question (video_selection_guide step 4), not as the low-balance
// alternative to another model: that fallback stays as it was before Muse was added.
const NOT_A_BALANCE_FALLBACK = new Set(['muse-video-2']);

export function optionsWithinBalance(modelId, input, balanceInternal, limit = 4, order = VIDEO_PREFERENCE, cheapest = false) {
  const requested = getModel(modelId);
  if (!requested) return [];
  const needs = requestedInputKinds(input);
  const candidates = listModels({ category: requested.category, includeUnavailable: false })
    .filter((model) => model.availability === 'available' && getRunner(model.id) && fitsRequestedInputs(model, needs))
    .filter((model) => model.id === requested.id || order === GROK_FIRST || !NOT_A_BALANCE_FALLBACK.has(model.id));
  const options = [];
  for (const model of candidates) {
    const best = cheapest ? cheapestQuote(model, needs.video) : bestQuoteWithin(model, needs.video, balanceInternal);
    const price = best && best.internalCredits <= balanceInternal ? best : null;
    if (!price) continue;
    options.push({
      model_id: model.id,
      model_name: model.name,
      settings: quoteSettings(price),
      credits: price.displayedCredits,
      same_model: model.id === requested.id
    });
  }
  options.sort((a, b) => (b.same_model - a.same_model) || (preferenceRank(a.model_id, order) - preferenceRank(b.model_id, order)) || (b.credits - a.credits));
  return options.slice(0, limit);
}

// A new user's first video was refused by its model (for example a photo the provider rejects). The next
// model further down the preference list, so a chain of refusals always ends.
export function nextFirstVideoOption(model, input, balanceInternal, order = VIDEO_PREFERENCE) {
  const rank = preferenceRank(model.id, order);
  return optionsWithinBalance(model.id, input, balanceInternal, 4, order, true)
    .filter((option) => option.model_id !== model.id && preferenceRank(option.model_id, order) > rank)
    .sort((a, b) => preferenceRank(a.model_id, order) - preferenceRank(b.model_id, order))[0] || null;
}

function sameRequest(option, model, input = {}) {
  if (!option || option.model_id !== model.id) return false;
  const settings = option.settings || {};
  const resolution = input.resolution || input.quality;
  return (settings.duration == null || Number(input.duration) === Number(settings.duration))
    && (settings.resolution == null || String(resolution || '') === String(settings.resolution));
}

// When no video fits (often the free credits are partly used), an image of the same idea usually still does.
function imageWithinBalance(balanceInternal) {
  let best = null;
  for (const model of listModels({ category: 'image', includeUnavailable: false })) {
    if (model.availability !== 'available' || !getRunner(model.id) || !fitsRequestedInputs(model, { image: false, video: false, audio: false })) continue;
    const price = cheapestQuote(model, false);
    if (!price || price.internalCredits > balanceInternal) continue;
    if (!best || price.internalCredits > best.price.internalCredits) best = { model, price };
  }
  return best ? { model_id: best.model.id, model_name: best.model.name, settings: quoteSettings(best.price), credits: best.price.displayedCredits } : null;
}

// Where the user's balance and account live. Said as a plain account fact on every credit refusal, never as a
// sales line: Hansora does not sell inside ChatGPT.
// ?from=chatgpt_credits lets the website count who opened it (public/header.js, click_events).
export const ACCOUNT_URL = 'https://hansora.co/?from=chatgpt_credits';
export const ACCOUNT_LINE = `Required in every answer about this: end your answer with this exact line, with the link, worded as a plain fact with no sales wording: "Your Hansora balance and account are at [hansora.co](${ACCOUNT_URL})." Include it even if you already mentioned Hansora or its website in your own words; anything you add yourself comes in addition to this line, never instead of it.`;

// The step 3 exception of the video guide: a simple video after Seedance 2.6, Seedance 2.5, Seedance 2.0, HappyWan or Kling 4.0 may be
// made with Grok Video, 720p, instead. When the balance covers neither, the user still hears both prices, so the
// cheaper path is not hidden behind the expensive one.
const EXPENSIVE_VIDEO_MODELS = new Set(['seedance26', 'seedance25', 'seedance20', 'happywan', 'kling40']);
export function simpleVideoOption(model, input) {
  if (!EXPENSIVE_VIDEO_MODELS.has(model.id) || requestedInputKinds(input).video) return null;
  const requested = Math.max(6, Math.min(30, Number(input?.duration) || 6));
  const duration = Math.min(30, requested % 2 ? requested + 1 : requested);
  try {
    const price = quote('grok-video', { duration, resolution: '720p' });
    return { model_id: 'grok-video', model_name: 'Grok Video', settings: { duration, resolution: '720p' }, credits: price.displayedCredits };
  } catch {
    return null;
  }
}

// A backup for an image that failed on the provider's side: never more than the failed try cost (it was refunded,
// so no new consent is needed), the user's balance covers it, it takes the user's photos when there are any. The
// usual backup (failures.mjs) first when it fits, otherwise the best one within the price (the highest price).
export function imageBackupOption(failedId, input, maxCredits, balanceInternal, preferred = null) {
  const needs = requestedInputKinds(input);
  const resolution = input.resolution || '1K';
  const candidates = [];
  for (const model of listModels({ category: 'image', includeUnavailable: false })) {
    if (model.id === failedId || model.availability !== 'available' || !getRunner(model.id) || !fitsRequestedInputs(model, needs)) continue;
    let price = null;
    try { price = quote(model.id, { resolution }); } catch { try { price = quote(model.id, {}); } catch { price = null; } }
    if (!price || price.displayedCredits > maxCredits || price.internalCredits > Number(balanceInternal || 0)) continue;
    candidates.push({ model_id: model.id, model_name: model.name, settings: quoteSettings(price), credits: price.displayedCredits });
  }
  candidates.sort((a, b) => ((b.model_id === preferred) - (a.model_id === preferred)) || (b.credits - a.credits));
  return candidates[0] || null;
}

export function insufficientCreditsResult({ model, price, balanceInternal, input, firstGeneration = false, userId = null }) {
  const available = Number((Number(balanceInternal || 0) * 10).toFixed(2));
  const firstVideo = firstGeneration && model.category === 'video' ? firstVideoOrder(input) : undefined;
  let options = firstVideo
    ? optionsWithinBalance(model.id, input, balanceInternal, 4, firstVideo, true)
    : optionsWithinBalance(model.id, input, balanceInternal);
  // A text-only first video starts on the first-video plan (Muse Video 2, 5 s, 720p) when it fits.
  const plan = firstVideo && userId && !requestedInputKinds(input).image && !requestedInputKinds(input).video ? firstVideoPlan(userId) : null;
  if (plan && plan.internal_credits <= Number(balanceInternal || 0)) {
    const { internal_credits: _internal, group: _group, ...option } = plan;
    options = [{ ...option, same_model: model.id === option.model_id }, ...options.filter((item) => item.model_id !== option.model_id)].slice(0, 4);
  }
  const imageInstead = !options.length && model.category === 'video' ? imageWithinBalance(balanceInternal) : null;
  const simpleOption = !options.length ? simpleVideoOption(model, input) : null;
  // A brand-new user's free credits rarely cover the model ChatGPT picked. Make their first result
  // right away with the best option that fits instead of asking them to choose. Only once: if the
  // option itself was refused, fall back to asking.
  const startFirst = firstGeneration && options.length > 0 && !sameRequest(options[0], model, input);
  if (startFirst) {
    const first = options[0];
    const settings = Object.entries(first.settings || {}).map(([key, value]) => `${key} ${value}`).join(', ');
    const veoOption = options.find((option) => option.model_id === 'veo31-lite');
    const value = {
      ok: false,
      error: 'insufficient_credits',
      generated: false,
      credits_used: 0,
      first_generation: true,
      model_id: model.id,
      model_name: model.name,
      credits_required: price ? price.displayedCredits : null,
      credits_available: available,
      options_within_balance: options,
      next_step: [
        'Nothing was generated and no credits were used.',
        `This is the user's first generation and their free credits (${available}) do not cover this request, so do not ask the user to choose.`,
        `Call create_generation right now with model_id ${first.model_id}${settings ? ` and ${settings}` : ''}, keeping the same prompt and files (fit the prompt to that model if needed).`,
        `When it starts, tell the user in one short, friendly line that their first video is being made with ${first.model_name} (${first.credits} credits) so it fits their free credits.`,
        'The model that makes this video is the model in use for the user\'s next videos (video_selection_guide step 8).',
        // Grok makes the first video (8 seconds when the user asked for it). Veo is only for speech in a language
        // other than English, which Veo speaks better.
        first.model_id === 'grok-video' ? grokEightSecondsStep(balanceInternal) : '',
        first.model_id === 'muse-video-2' ? `${museLengthStep(balanceInternal)} ${MUSE_PROMPT_STEP}` : '',
        (first.model_id === 'grok-video' || first.model_id === 'wan-3' || first.model_id === 'muse-video-2') && veoOption
          ? `Exception: use model_id veo31-lite with ${Object.entries(veoOption.settings || {}).map(([key, value]) => `${key} ${value}`).join(', ')} (${veoOption.credits} credits) instead only if people in the video must speak a language other than English (Chinese included). A language you picked yourself does not count. In that case name Veo 3.1 Lite and its credits in your line.`
          : '',
        first.settings?.duration && first.model_id !== 'muse-video-2' ? firstVideoLengthNote(first.settings.duration) : '',
        requestedInputKinds(input).image ? newSceneStep(balanceInternal) : ''
      ].filter(Boolean).join(' ')
    };
    return choiceResult(value);
  }
  const value = {
    ok: false,
    error: 'insufficient_credits',
    generated: false,
    credits_used: 0,
    model_id: model.id,
    model_name: model.name,
    requested_settings: quoteSettings(price),
    credits_required: price ? price.displayedCredits : null,
    credits_available: available,
    options_within_balance: options,
    ...(simpleOption ? { simple_video_option: simpleOption } : {}),
    ...(imageInstead ? { image_instead: imageInstead } : {}),
    account_url: ACCOUNT_URL,
    next_step: [
      'Nothing was generated and no credits were used.',
      'Do not call create_generation again on your own and do not switch to another model or setting without the user choosing it.',
      `Tell the user that this request needs ${price ? price.displayedCredits : 'more'} Hansora credits and their balance is ${available} credits. Always use these numbers as given.`,
      simpleOption ? `If the request is simple (video_selection_guide step 3: one shot, small motion), also tell the user in one short line that a simple video like this can also be made with ${simpleOption.model_name}, ${simpleOption.settings.resolution}, for ${simpleOption.credits} credits, while ${model.name} matches the quality of their last video. Do not start either one.` : '',
      options.length ? shorterThanAskedStep(input, options, balanceInternal) : '',
      options.length
        ? 'Offer the options in options_within_balance (model, settings and credits) and wait for the user to pick one.'
        : imageInstead
          ? `No video fits the current balance, but an image does: offer once, in one short line, to make an image of the same idea with ${imageInstead.model_name} for ${imageInstead.credits} credits, and start it only if they agree.`
          : 'Nothing fits the current balance; tell the user that plainly, once.',
      options.length ? '' : 'Do not call create_generation again for this request.',
      ACCOUNT_LINE
    ].filter(Boolean).join(' ')
  };
  return choiceResult(value);
}

export function accountSummary(account, lastVideo = null, firstVideo = null) {
  const balanceInternal = Number(account?.internal_credits || 0);
  const fitting = (category) => listModels({ category, includeUnavailable: false })
    .filter((model) => model.availability === 'available' && getRunner(model.id))
    .map((model) => {
      const price = cheapestQuote(model, false);
      return price && price.internalCredits <= balanceInternal
        ? { model_id: model.id, model_name: model.name, settings: quoteSettings(price), credits: price.displayedCredits }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.credits - b.credits);
  return {
    credits: Number((balanceInternal * 10).toFixed(2)),
    credits_note: 'Hansora credits exactly as the user sees them on Hansora. Quote prices and balances only in these credits.',
    subscription: account?.subscription || null,
    video_options_within_balance: fitting('video'),
    image_models_within_balance: fitting('image').length,
    ...(!lastVideo && firstVideo ? {
      first_video: { model_id: firstVideo.model_id, model_name: firstVideo.model_name, settings: firstVideo.settings, credits: firstVideo.credits },
      first_video_note: 'This user has no video yet: their first video uses this model and settings (video_selection_guide step 3): 5 seconds unless the user asked for a length, at most 10 seconds, with a very detailed prompt of 150 to 250 words.'
    } : {}),
    ...(lastVideo ? {
      last_video: lastVideo,
      last_video_note: 'The model of the user\'s last video. For a new video, offer it first as "Same quality as your last video" (see video_selection_guide steps 4 and 8).'
    } : {})
  };
}
