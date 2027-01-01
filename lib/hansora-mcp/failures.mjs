import { getModel, getRunner, quote } from './registry.mjs';

// Sorts a failed generation into what the user should hear: a temporary model issue (offer another
// model), a content refusal (change the prompt or image), an unusable input file, or unknown.
const CONTENT = /polic|flagged|sensitive|safety|nsfw|nud|sexual|copyright|trademark|celebrit|public figure|real person|minor|child|violat|prohibit|not allowed|moderation|inappropriate|harmful|guideline|违反|色情|裸露|情色|内容政策/i;
const INPUT = /file type|format not|unsupported (image|file|format)|image size|too large|too small|(prompt|text|audio|video) (is )?too long|resolution|dimension|aspect ratio|corrupt|could not (read|download|load)|invalid (image|file|url)|image_input|must be less than|must be between|maximum length|total duration|total at most|invalid [\w. ]{0,30}duration/i;
// Kling's "playground task" errors come from KIE's side and pass when another model is used.
// Veo sometimes cannot make the sound for a prompt that asks for near silence; another model can make it.
const TEMPORARY = /unable to generate audio|internal|server error|timeout|timed out|try again|temporar|unavailable|busy|overload|capacity|rate limit|too many requests|network|upstream|service error|playground|^\s*50[0-4]\s*$/i;

// Content refusals every model shares (and Hansora's own rules): sexual content, minors, real people, violence.
// Other refusals, such as Veo's strict filter for "third-party content", are often false alarms on original work.
const HARD_CONTENT = /sexual|nsfw|nud|porn|explicit|minor|child|underage|public figure|celebrit|real person|prominent|violen|gore|self[- ]?harm|weapon|hate|terror/i;

function failureReasonText(meta = {}) {
  return [meta.provider_message, meta.error, meta.error_summary, meta.fail_reason, meta.submit_error]
    .map((value) => (typeof value === 'string' ? value : value && typeof value === 'object' ? JSON.stringify(value) : ''))
    .join(' ');
}

export function classifyFailure(meta = {}) {
  const reason = failureReasonText(meta);
  const code = Number(meta.error_code ?? meta.provider_code);
  if (/not_enough_credits|insufficient_credits/i.test(reason)) return 'credits';
  if (CONTENT.test(reason)) return 'content';
  if (INPUT.test(reason)) return 'input';
  const summary = String(meta.error_summary || '').trim();
  if ([429, 500, 501, 502, 503, 504].includes(code) || TEMPORARY.test(reason) || /^50[0-4]$/.test(summary)) return 'temporary';
  return 'unknown';
}

// The backup model when one has a temporary issue. Veo 3.1 Lite and Grok cover each other; Kling and
// Gemini Omni go to Veo 3.1 Lite, which also speaks every language.
const ALTERNATIVES = Object.freeze({
  'veo31-lite': 'grok-video', 'veo31-fast': 'grok-video', veo31: 'grok-video',
  'gemini-omni-video': 'veo31-lite', 'gemini-omni-flash-1-1': 'veo31-lite', 'gemini-omni-flash-1-2': 'veo31-lite',
  kling25: 'veo31-lite', kling26: 'veo31-lite', kling30: 'veo31-lite', 'kling3-turbo': 'veo31-lite', kling45: 'kling3-turbo',
  seedance26: 'grok-video', 'seedance26-flash': 'grok-video', seedance25: 'grok-video', 'seedance25-flash': 'grok-video', seedance20: 'grok-video', 'seedance20-mini': 'grok-video',
  'wan-3': 'grok-video', 'wan27-video': 'grok-video', happyhorse10: 'grok-video',
  'grok-video': 'veo31-lite',
  'nano-banana': 'seedream-4-5', 'nano-banana-3': 'nano-banana-2-1', 'nano-banana-2-1': 'nano-banana-2', 'nano-banana-2': 'seedream-4-5', 'nano-banana-2-lite': 'seedream-4-5', 'nano-banana-pro': 'seedream-4-5',
  'gpt-image-2': 'seedream-4-5', 'gpt-image-2-5': 'seedream-4-5', 'gpt-image-2-6': 'nano-banana-2-1', 'gpt-image-1.5': 'seedream-4-5',
  'seedream-4-5': 'nano-banana-2', 'seedream-5-lite': 'nano-banana-2', 'seedream-5-pro': 'nano-banana-2',
  'seedream-5-5': 'nano-banana-2', 'flux-3-klein': 'nano-banana-2', 'kling40-flash': 'grok-video', 'magi-2': 'grok-video', 'magi-2-5': 'grok-video', 'muse-video-2': 'grok-video', happywan: 'grok-video',
  'grok-image': 'seedream-4-5', 'qwen-2': 'seedream-4-5', 'wan-2-7-image': 'seedream-4-5', 'z-image': 'seedream-4-5'
});

// Runners save their own provider names; map them back to Hansora model ids.
const RUNNER_NAMES = Object.freeze({
  veo3_lite: 'veo31-lite', veo3_fast: 'veo31-fast', veo3: 'veo31', 'veo3.1lite': 'veo31-lite', 'veo3.1fast': 'veo31-fast', 'veo3.1': 'veo31',
  kling: 'kling25', 'kling-5s': 'kling25', 'kling-10s': 'kling25', 'kling2.6': 'kling26', 'kling-2.6/image-to-video': 'kling26', 'kling-2.6/text-to-video': 'kling26',
  'kling 2.6 no sound5s': 'kling26', 'kling 2.6 no sound10s': 'kling26', 'kling2.6-5s': 'kling26', 'kling2.6-10s': 'kling26',
  'kling-3.0': 'kling30', 'kling-v3-turbo': 'kling3-turbo', 'kling-4.5-preview': 'kling45', 'kling 4.5': 'kling45', 'wan/3-0-video': 'wan-3', 'wan 3.0': 'wan-3', 'wan 2.7': 'wan27-video', 'happyhorse-1.1': 'happyhorse10',
  'seedance-2-6': 'seedance26', 'seedance-2-6-flash': 'seedance26-flash', 'seedance 2.6': 'seedance26', 'seedance 2.6 flash': 'seedance26-flash', 'seedance-2.5': 'seedance25', 'seedance 2.5': 'seedance25', 'seedance 2.5 flash': 'seedance25-flash', 'seedance-2-5-flash': 'seedance25-flash', 'seedance-2.0': 'seedance20', 'seedance 2.0': 'seedance20', 'hansora henshin': 'henshin', 'hansora henshin lite': 'henshin-lite',
  'gpt-image-2.6-sunburst': 'gpt-image-2-6', 'gpt image 2.6': 'gpt-image-2-6',
  grok: 'grok-video', 'gemini omni': 'gemini-omni-video', 'nano banana 3': 'nano-banana-3', 'nano banana 2.1': 'nano-banana-2-1', 'kling 4.0 flash': 'kling40-flash', 'magi-2': 'magi-2', 'magi-2-5': 'magi-2-5', 'magi-2.5': 'magi-2-5', 'muse-video-2': 'muse-video-2', 'muse video 2': 'muse-video-2', happywan: 'happywan', 'seedream 5.5': 'seedream-5-5', 'flux 3 klein': 'flux-3-klein', 'gemini omni 1.1 flash': 'gemini-omni-flash-1-1', 'gemini omni 1.2 flash': 'gemini-omni-flash-1-2'
});

export function modelIdOf(generation) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  for (const id of [meta.model_id, meta.engine, meta.model, generation?.provider]) {
    if (typeof id !== 'string' || !id) continue;
    const mapped = RUNNER_NAMES[id.toLowerCase()];
    const model = getModel(mapped || id);
    if (model) return model.id;
  }
  return '';
}

// The backup for a model, skipping any model that is itself having temporary issues right now.
export function alternativeFor(modelId, unavailable = new Set()) {
  const first = ALTERNATIVES[modelId];
  if (!first) return null;
  const video = getModel(modelId)?.category === 'video';
  const chain = video ? [first, 'grok-video', 'veo31-lite', 'gemini-omni-flash-1-2'] : [first];
  const id = chain.find((candidate) => candidate !== modelId && !unavailable.has(candidate));
  const model = id ? getModel(id) : null;
  if (!model || !getRunner(model.id)) return null;
  let price = null;
  try { price = quote(model.id, {}); } catch { price = null; }
  return { model_id: model.id, model_name: model.name, settings: price?.settings || {}, credits: price ? price.displayedCredits : null };
}

const SWITCH_EXCEPTIONS = 'If the video needs speech in a language other than English or Chinese, or places a person from a photo into a new scene, use Gemini Omni Flash instead.';

// What ChatGPT does when a model has a temporary issue: switch once on its own when the backup costs no
// more than the failed run, otherwise ask first.
export function switchStep(name, alternative, failedCredits, { refunded = true } = {}) {
  const price = alternative.credits != null ? ` (${alternative.credits} credits)` : '';
  const cheaper = alternative.credits != null && Number.isFinite(failedCredits) && alternative.credits <= failedCredits;
  if (cheaper) {
    return {
      auto: true,
      text: `Start ${alternative.model_name}${price} now with the same prompt and inputs, without asking the user. Then tell the user in their language that ${name} had a temporary issue${refunded ? ', their credits were refunded' : ' and no credits were used'}, and that you made it with ${alternative.model_name}. ${SWITCH_EXCEPTIONS} Switch only once: if the backup also fails, stop and ask the user.`
    };
  }
  return {
    auto: false,
    text: `Tell the user this in their language and ask whether to try ${alternative.model_name}${price}. Start it only after they agree, with the same prompt and inputs. ${SWITCH_EXCEPTIONS}`
  };
}

function creditsLine(meta) {
  const refunded = meta.refunded === true || String(meta.refunded) === 'true';
  const amount = Number(meta.refunded_cost ?? meta.refund_amount);
  if (refunded && Number.isFinite(amount) && amount > 0) {
    const displayed = Number((amount * 10).toFixed(2));
    return { text: `Your ${displayed} credits were refunded.`, refunded: displayed };
  }
  if (meta.refund_skipped_reason === 'not_charged' || String(meta.charged || '') !== 'true') return { text: 'No credits were used.', refunded: 0 };
  return { text: 'Your credits will be refunded.', refunded: null };
}

// What the card and ChatGPT show for a failed generation. Returns null for credit refusals, which
// have their own message.
export function failureView(generation, fallbackName = 'This model', { unavailable = new Set() } = {}) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  const kind = classifyFailure(meta);
  if (kind === 'credits') return null;
  const modelId = modelIdOf(generation);
  const name = (modelId && getModel(modelId)?.name) || fallbackName;
  const reasonText = String(meta.provider_message || (typeof meta.error === 'string' ? meta.error : '') || '').trim().slice(0, 200);
  const reason = reasonText && !/^(kie_failed|provider_rejected|missing_task_id_timeout|failed)$/i.test(reasonText) ? reasonText : '';
  const credits = creditsLine(meta);
  const kindLabel = generation?.kind === 'image' ? 'image' : generation?.kind === 'audio' ? 'audio' : 'video';
  const strictFilter = kind === 'content' && !HARD_CONTENT.test(failureReasonText(meta));
  const alternative = kind === 'temporary' || kind === 'unknown' || strictFilter ? alternativeFor(modelId, unavailable) : null;
  const failedCredits = Number(meta.charged_cost ?? meta.charge_cost ?? meta.refunded_cost) * 10;
  const step = kind === 'temporary' && alternative ? switchStep(name, alternative, failedCredits) : null;
  const offer = !alternative || kind === 'content' ? ''
    : step?.auto ? ` Trying ${alternative.model_name} instead${alternative.credits != null ? ` (${alternative.credits} credits)` : ''}.`
      : ` Do you want me to try ${alternative.model_name} instead?${alternative.credits != null ? ` It costs ${alternative.credits} credits.` : ''}`;

  let title;
  let message;
  let next;
  if (kind === 'temporary') {
    title = `${name} is having a temporary issue`;
    message = `${name} is having a temporary issue right now. It wasn't caused by your prompt or image. ${credits.text}`;
    next = step ? step.text : 'Tell the user this in their language and offer to try again later.';
  } else if (strictFilter) {
    // The user chooses: try again, change the image or prompt, or a less strict model. One question, nothing starts.
    const other = alternative ? `${alternative.model_name}${alternative.credits != null ? ` (${alternative.credits} credits)` : ''}` : '';
    title = `${name}'s safety filter blocked this`;
    message = `${name}'s safety filter blocked this. ${credits.text} You can try again, change the image or prompt${other ? `, or try ${other}, which is less strict` : ''}.`;
    next = [
      `Tell the user in one short line, in their language, that ${name}'s safety filter blocked this, and ask one question with these choices: try again with ${name}, change the image or prompt${other ? `, or try ${other}, which is less strict` : ''}.`,
      alternative?.model_id === 'grok-video' ? 'If people in the video must speak a language other than English, add that Grok Video speaks it with some mistakes.' : '',
      'Start nothing until they choose.'
    ].filter(Boolean).join(' ');
  } else if (kind === 'content') {
    title = `${name} can't create this content`;
    message = `${name} can't create this content${reason ? ` (${reason})` : ''}. ${credits.text} Try changing the prompt or image.`;
    next = 'Tell the user this in their language and help them change the prompt or image. Every model refuses this kind of content, so do not switch to another model to get around the refusal; if it was sexual or NSFW, offer a non-sexual version of the idea instead.';
  } else if (kind === 'input' && /image|file type|format/i.test(reason) && !/audio|prompt/i.test(reason)) {
    title = 'This image can\'t be used';
    message = `This image can't be used${reason ? ` (${reason})` : ''}. ${credits.text} Please send a JPG or PNG under 10 MB.`;
    next = 'Tell the user this in their language and ask for a JPG or PNG image under 10 MB.';
  } else if (kind === 'input') {
    title = `${name} can't use these inputs`;
    message = `${name} can't use these inputs${reason ? ` (${reason})` : ''}. ${credits.text}`;
    next = 'Tell the user this in their language, fix what the reason says (for example shorten the audio or the prompt, or split the video into parts) and offer to start again. Do not switch to another model to get around it.';
  } else {
    title = `${name} couldn't finish this ${kindLabel}`;
    message = `${name} couldn't finish this ${kindLabel}${reason ? ` (${reason})` : ''}. ${credits.text}`;
    next = alternative
      ? `Tell the user this in their language and ask whether to try again or try ${alternative.model_name}${alternative.credits != null ? ` (${alternative.credits} credits)` : ''}. Start nothing until they choose.`
      : 'Tell the user this in their language and ask whether to try again.';
  }
  return {
    failure_kind: kind,
    failure_title: title,
    message: message + offer,
    card_message: message,
    credits_refunded: credits.refunded,
    ...(reason ? { failure_reason: reason } : {}),
    ...(alternative ? { alternative } : {}),
    ...(step ? { auto_switch: step.auto } : {}),
    next_step: next
  };
}
