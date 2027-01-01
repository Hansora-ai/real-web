import crypto from 'node:crypto';
import videoUpscalePricing from '../../public/video-upscale-pricing.js';
import { McpServer, createMcpHandler, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { AuthUnavailableError, authenticateToken, getAccount, getGeneration, getGenerationByResultUrl, getUpscaleOf, countRunning, getFirstVideoRecipe, getPendingPhotos, getPendingVideo, getRecentAutoVideo, getRecentResultUrls, getUnfinishedPicture, startedVideoSince, hadRecentGrokFailure, hadRecentOutcome, getGenerationBatch, getLastVideo, getLatestMcpRun, isFirstGeneration, listGenerations } from '../../lib/hansora-mcp/data.mjs';
import {
  GENERATION_APP_MIME,
  GENERATION_APP_URI,
  GENERATION_TOOL_META,
  generationAppResource
} from '../../lib/hansora-mcp/generation-app.mjs';
import { OPENAI_FILE_PARAMS, normalizeGenerationFiles, openAIFileSchema, storeGenerationFiles, storeImageBytes } from '../../lib/hansora-mcp/file-inputs.mjs';
import { VIDEO_SIZES, imageFactorFor, normalizeSize, sizesFor } from '../../lib/hansora-mcp/upscaler.mjs';
import { startRemoteRun, measureVideo, remoteConfigured, ownFile as ownMotionFile, priceFor as motionPrice, refundIfStuck as motionRefundIfStuck } from '../../lib/motion-studio/remote.mjs';
import { quoteEdit, startEdit, editorConfigured, refundIfStuck as editRefundIfStuck, WORK_FIELDS as EDIT_WORK_FIELDS, ASPECT_CHOICES as EDIT_ASPECTS, SOURCE as EDIT_SOURCE, MODEL_ID as EDIT_MODEL_ID, MODEL_NAME as EDIT_MODEL_NAME } from '../../lib/video-editor/remote.mjs';
import { MAX_INPUT_SECONDS as EDIT_MAX_SECONDS, MAX_CLIPS as EDIT_MAX_CLIPS } from '../../lib/video-editor/plan.mjs';
import { newUploadLink as new3dUploadLink, readUpload as read3dUpload, viewerUrl as threeDViewerUrl } from '../../lib/photo-to-3d/upload-link.mjs';
import { quote as quote3d, start as start3d, checkRun as check3dRun, configured as threeDConfigured, WORK_FIELDS as THREE_D_WORK_FIELDS, SOURCE as THREE_D_SOURCE, MODEL_ID as THREE_D_MODEL_ID, MODEL_NAME as THREE_D_MODEL_NAME } from '../../lib/photo-to-3d/run.mjs';
import { plan as productionPlan, partPayload as productionPartPayload, KINDS as PRODUCTION_KINDS, NAMES as PRODUCTION_NAMES, VOICES as PRODUCTION_VOICES, SOURCE as PRODUCTION_SOURCE } from '../../lib/audio-production/plan.mjs';
import production from '../../lib/audio-production/finish.cjs';
import { analyze as bgAnalyze, readScene as bgReadScene, plan as bgPlan, imageAspect as bgImageAspect, backgroundImagePrompt as bgImagePrompt, BACKGROUND_IMAGE_MODEL as BG_IMAGE_MODEL, BACKGROUND_IMAGE_RESOLUTION as BG_IMAGE_RESOLUTION, MIN_SECONDS as BG_MIN_SECONDS, MAX_SECONDS as BG_MAX_SECONDS, TIERS as BG_TIERS } from '../../lib/background-changer/engine.mjs';
import { QUALITIES as THREE_D_QUALITIES, TEXTURE_SIZES as THREE_D_TEXTURES, FORMATS as THREE_D_FORMATS, DETAILS as THREE_D_DETAILS, VIEWS as THREE_D_VIEWS, MAX_PHOTOS as THREE_D_MAX_PHOTOS } from '../../lib/photo-to-3d/options.mjs';
import { MAX_SECONDS as MOTION_MAX_SECONDS, STYLES as MOTION_STYLES, SPEAKER_MODES as MOTION_SPEAKERS } from '../../public/motion-studio/plan.mjs';
import { PHOTO_SHAPED_MODELS, VIDEO_SELECTION_GUIDE, buildAudioPayload, buildGenerationPayload, getModel, getRunner, listModels, quote, startingFrame } from '../../lib/hansora-mcp/registry.mjs';
import { photoShape } from '../../lib/hansora-mcp/image-shape.mjs';
import { alternativeFor, classifyFailure, failureView, modelIdOf, switchStep } from '../../lib/hansora-mcp/failures.mjs';
import { unavailableModels } from '../../lib/hansora-mcp/health.mjs';
import { veoResting } from '../../lib/hansora-mcp/veo-rest.mjs';
import { MAIN_APP, appForUrl, applyModelAliases, modelAllowed, presentModels, refusedModel, toolAllowed, toolConfigFor } from '../../lib/hansora-mcp/apps.mjs';
import { readProductPage } from '../../lib/hansora-mcp/product-page.mjs';
import { useSavedFiles } from '../../lib/hansora-mcp/own-results.mjs';
import { photoCount, recordPendingPhotos, recordPendingVideo, recordToolEvent, recordVideoRecipe } from '../../lib/hansora-mcp/events.mjs';
import { ACCOUNT_LINE, NEW_SCENE_FIRST_VIDEO, accountSummary, choiceResult, firstVideoPlan, FIRST_VIDEO_MAX_SECONDS, MUSE_PROMPT_STEP, museLengthStep, imageBackupOption, simpleVideoOption, firstVideoLengthNote, newSceneStep, grokEightSecondsStep, firstVideoOrder, retryVideoOrder, insufficientCreditsResult, nextFirstVideoOption, optionsWithinBalance, publicQuote, quoteOptionsFromRequest } from '../../lib/hansora-mcp/credits.mjs';

const PUBLIC_ORIGIN = String(process.env.URL || 'https://hansora.co').replace(/\/+$/, '');
// Models that add a reference video's length to the price (on every platform that offers them).
const REFERENCE_VIDEO_MODELS = new Set(['seedance26', 'seedance26-flash', 'seedance25', 'seedance25-flash', 'seedance20', 'wan-3', 'magi-2', 'happywan', 'kling40', 'kling40-flash', 'gemini-omni-flash-1-2']);
// Launchers that report the real charge, measured from the uploaded files.
const EDIT_MODELS = new Set(['henshin', 'henshin-lite']);
const MEASURED_CHARGE_MODELS = new Set(['seedance26', 'seedance26-flash', 'seedance25', 'seedance25-flash', 'seedance20', 'wan-3', 'magi-2', 'magi-2-5', 'muse-video-2', 'happywan', 'henshin', 'henshin-lite', 'kling40', 'kling40-flash', 'gemini-omni-flash-1-2']);
// Launchers that refuse any request without the quoted price, even without video input.
const PRICE_CHECKED_MODELS = new Set(['seedance26', 'seedance26-flash', 'henshin-lite', 'kling40', 'kling40-flash', 'magi-2', 'magi-2-5', 'muse-video-2', 'happywan']);
// ChatGPT gives up on a tool call after roughly a minute; answer well before that.
const SUBMIT_BUDGET_MS = 25000;
const PUBLIC_GENERATION_FAILURE = 'Generation failed. Please try again and make sure your prompt and image do not violate any policy.';

function jsonText(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// The model of the user's last video, offered first when they ask for a new one. Video edits are a
// different job (Henshin runs on Kling 4.0 or Seedance, so it is read from the provider and engine), and
// a model that needs a source video or that ChatGPT can no longer start is left out.
const EDIT_RUN = /henshin|video-edit/i;
function lastVideoModel(generation) {
  if (!generation || EDIT_RUN.test(`${generation.provider || ''} ${generation.meta?.engine || ''}`)) return null;
  const model = getModel(modelIdOf(generation));
  if (!model || model.category !== 'video' || EDIT_MODELS.has(model.id) || model.input?.requires_video) return null;
  if (model.availability !== 'available' || !getRunner(model.id)) return null;
  return { model_id: model.id, model_name: model.name };
}

// Henshin and Henshin Lite are priced by the length of the user's video. Before that length is known, the
// rate per 10 seconds stands in for the price instead of an error.
function videoLengthRate(model, resolution) {
  if (!model || !EDIT_MODELS.has(model.id)) return null;
  const limits = model.input?.source_video_seconds || {};
  const per10 = quote(model.id, { duration: 10, resolution });
  return {
    price_by_video_length: true,
    credits_per_10_seconds: per10.displayedCredits,
    resolution: per10.settings.resolution,
    min_video_seconds: Number(limits.min) || null,
    max_video_seconds: Number(limits.max) || null
  };
}

// Database or network trouble on Hansora's side. The user gets a calm explanation instead of a raw
// error code, and ChatGPT knows nothing was charged and what to do next.
const INFRASTRUCTURE_ERROR = /data_request_failed|server_misconfigured|abort|timeout|timed out|fetch failed|network|socket|ECONN|ENOTFOUND|upload_sign_failed_5|generation_submit_failed_5/i;
const BUSY_STEPS = {
  read: 'Tell the user, in their language, that Hansora could not check this for a moment. Any generation keeps running and nothing extra was charged. Wait a few seconds and call the same tool once more; if it still fails, ask them to check again in a minute.',
  create: 'Tell the user, in their language, that Hansora is busy for a moment and nothing was charged. Wait a few seconds and try the same request once more; if it fails again, ask them to try again in a minute.'
};

// Each get_generation call draws another card, so after a start the assistant should leave updates to the
// card unless the user asks.
const CHECK_CARD_WINDOW_MS = 6 * 60 * 60 * 1000;
const STILL_GENERATING_STEP = 'Still generating. The card that started it shows the progress and the result by itself, so do not call get_generation again on your own: each call adds another card. Call it again only when the user asks about the status or the result.';
const READY_SHOWN_STEP = 'The card that started it already shows the result, so do not call get_generation again for it: each call adds another card.';
const TRANSCRIPT_FOLLOWS_RUN = 'The card shows the transcript by itself. If the user only wanted the transcript, tell them briefly that it has started and stop. If they asked something about the recording (what was decided, a summary, a translation), call get_generation with this run_id in the same turn to read the transcript, which is usually ready within 20 seconds; if it is still processing, call it again. Then answer from the transcript.';
const CARD_FOLLOWS_RUN = 'Tell the user briefly that it has started. The card shows progress and the result by itself, so do not call get_generation on your own; call it only when the user asks about the status or the result, or says they cannot see it.';

// A model from another Hansora app: nothing is started or charged.
function modelOutsideApp(app, modelId) {
  const value = { ok: false, error: 'model_not_in_this_app', message: `${modelId} is not part of ${app.name}.`, credits_used: 0 };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

function toolError(error, kind = 'read') {
  const message = error instanceof Error ? error.message : String(error || 'unknown_error');
  if (!INFRASTRUCTURE_ERROR.test(message)) return { isError: true, content: [{ type: 'text', text: message }] };
  console.warn('hansora_mcp_busy', JSON.stringify({ kind, reason: message.slice(0, 200) }));
  const value = {
    ok: false,
    error: 'temporarily_unavailable',
    message: kind === 'create' ? 'Hansora is busy for a moment. Nothing was charged.' : 'Hansora could not check this right now. Your generation keeps running.',
    credits_used: 0,
    next_step: BUSY_STEPS[kind] || BUSY_STEPS.read
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// Not enough credits for audio (voice, music, sound effects): the same kind of answer as for images and videos, with
// the balance when it can be read and the plain account line, so the user knows where their balance is.
async function audioCreditsRefused(userId, model, credits) {
  const account = await getAccount(userId).catch(() => null);
  const available = account && Number.isFinite(Number(account.displayed_credits)) ? Number(account.displayed_credits) : null;
  const required = Number.isFinite(Number(credits)) ? Number(credits) : null;
  const value = {
    ok: false, error: 'insufficient_credits', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    credits_required: required, credits_available: available,
    message: `Not enough credits for ${model.name}.${required !== null ? ` It needs ${required} credits` : ''}${available !== null ? `${required !== null ? ' and' : ' The'} balance is ${available}` : ''}${required !== null || available !== null ? '.' : ''}`,
    next_step: `Nothing was generated and no credits were used. Do not retry on your own; tell the user in one short line and let them choose how to continue. ${ACCOUNT_LINE}`
  };
  return choiceResult(value);
}

// A run started a moment ago may not have its row yet (slow submit or database); it is starting, not missing.
function startingRun(runId) {
  const startedAt = Number((String(runId).match(/-mcp-(?:audio-)?(\d{13})-/) || [])[1]);
  if (!Number.isFinite(startedAt) || Date.now() - startedAt > 5 * 60 * 1000) return null;
  return { run_id: runId, status: 'processing', message: 'Starting. This card updates automatically.', next_step: 'The generation is starting. The card shows the progress and the result by itself; do not call get_generation again on your own, only when the user asks.' };
}

function generationToolMeta(invoking, invoked) {
  return {
    ...GENERATION_TOOL_META,
    'openai/toolInvocation/invoking': invoking,
    'openai/toolInvocation/invoked': invoked
  };
}

// Every ready result also says where the user's saved generations are (their own history page, no sales wording).
// ?from=chatgpt_result lets the website count who opened it (public/header.js, click_events).
const RESULT_LINK = 'https://hansora.co/usage.html?from=chatgpt_result';
const RESULT_LINE = `After the result link, add this one plain line, worded as a fact with no sales wording: "All your generations are saved in your Hansora account: [check your generations](${RESULT_LINK})."`;

function creditFailureMessage(meta) {
  const reason = [meta.error_summary, meta.error, meta.fail_reason].map((value) => (typeof value === 'string' ? value : '')).join(' ');
  if (!/not_enough_credits|insufficient_credits/i.test(reason)) return '';
  const need = Number(meta.need);
  const credits = Number(meta.credits);
  const amounts = Number.isFinite(need) && Number.isFinite(credits)
    ? ` It needed ${Number((need * 10).toFixed(2))} Hansora credits and the balance was ${Number((credits * 10).toFixed(2))}.`
    : '';
  return `Not enough credits for this generation.${amounts} Nothing was generated and no credits were used. Do not retry on your own; tell the user and let them choose how to continue. ${ACCOUNT_LINE}`;
}

// A Motion Studio run keeps its working data in meta (the animation code, the transcript, face positions and
// stills). ChatGPT and the card need none of it, and the card fetches the run every few seconds, so leave it out.
// Only for what is sent out: rows written back to the database keep their full meta.
const MOTION_WORK_FIELDS = ['code', 'face', 'words', 'frames', 'transcript', 'usage', 'images', 'provider'];
export function publicGeneration(generation) {
  const source = generation?.meta?.source;
  if (source !== 'motion-studio' && source !== EDIT_SOURCE && source !== THREE_D_SOURCE) return generation;
  const meta = { ...generation.meta };
  for (const key of source === EDIT_SOURCE ? EDIT_WORK_FIELDS : source === THREE_D_SOURCE ? THREE_D_WORK_FIELDS : MOTION_WORK_FIELDS) delete meta[key];
  return { ...generation, meta };
}

// What a finished piece is made of, in plain words (never a provider name).
function productionMadeOf(planned) {
  return planned.parts.map((part) => part.model_id === 'voice' ? 'a voiceover' : part.model_id === 'music' ? (planned.kind === 'song' ? 'the song' : 'the music') : `a sound (${part.name || part.request.prompt})`);
}

// Hansora Music & Sounds shows Hansora's own names only (never the music or voice provider behind a part).
const PROVIDER_WORDS = [[/Suno Music/g, 'Hansora Music'], [/\bSuno\b/g, 'Hansora'], [/ElevenLabs|Eleven Labs/g, 'Hansora']];
export function withoutProviderNames(app, result) {
  if (app?.id !== 'music' || !result || typeof result !== 'object') return result;
  const scrub = (value) => {
    if (typeof value === 'string') return /^https?:\/\//.test(value) ? value : PROVIDER_WORDS.reduce((text, [pattern, word]) => text.replace(pattern, word), value);
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]));
    return value;
  };
  return scrub(result);
}

// A finished Music & Sounds production: its main file plays in the card; songs and kits have more files.
function presentProduction(generation, runId, status) {
  const meta = generation.meta || {};
  const files = Array.isArray(meta.result_files) ? meta.result_files : [];
  return {
    ...publicGeneration(generation),
    model_name: 'Hansora Music & Sounds',
    run_id: String(meta.run_id || runId || ''),
    status: status === 'ready' ? 'ready' : /(fail|error|refund|cancel)/i.test(status) ? 'failed' : 'processing',
    media_type: 'audio',
    ...(/(fail|error|refund|cancel)/i.test(status) ? {
      result_url: null, credits_refunded: true,
      error: 'This audio could not be finished. Every credit for it was refunded.',
      message: 'This audio could not be finished. Every credit for it was refunded.',
      next_step: 'Tell the user in one short line that it could not be finished and every credit for it was refunded, and offer to try again.'
    } : {}),
    ...(status === 'ready' ? {
      link_for_user: generation.result_url,
      files,
      next_step: [
        files.length > 1 ? `It is ready. Give the user every file with its exact link, copied character for character: ${files.map((file) => `${file.name}: ${file.url}`).join(' ; ')} .` : `It is ready. Give the user this exact link, copied character for character: ${generation.result_url} .`,
        'Never build, shorten or change a link yourself.', RESULT_LINE
      ].join(' ')
    } : {})
  };
}

function presentGeneration(generation, runId, unavailable = new Set()) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  const status = generation?.result_url ? 'ready' : String(meta.status || 'processing');
  if (meta.source === PRODUCTION_SOURCE) return presentProduction(generation, runId, status);
  if (/(fail|error|refund|cancel)/i.test(status)) {
    const view = creditFailureMessage(meta) ? null : failureView(generation, displayModelName(generation) || 'This model', { unavailable });
    const failure = creditFailureMessage(meta) || view?.message || PUBLIC_GENERATION_FAILURE;
    return {
      ...(view ? {
        failure_kind: view.failure_kind,
        failure_title: view.failure_title,
        card_message: view.card_message,
        credits_refunded: view.credits_refunded,
        ...(view.failure_reason ? { failure_reason: view.failure_reason } : {}),
        ...(view.alternative ? { alternative: view.alternative } : {}),
        ...('auto_switch' in view ? { auto_switch: view.auto_switch } : {}),
        next_step: view.next_step
      } : {}),
      model_name: displayModelName(generation),
      id: generation?.id,
      provider: generation?.provider,
      kind: generation?.kind,
      prompt: generation?.prompt,
      result_url: null,
      created_at: generation?.created_at,
      run_id: String(meta.run_id || runId || ''),
      status: 'failed',
      media_type: String(meta.media_type || generation?.kind || ''),
      error: failure,
      message: failure,
      meta: {
        run_id: String(meta.run_id || runId || ''),
        status: 'failed',
        media_type: String(meta.media_type || generation?.kind || ''),
        error: failure,
        fail_reason: failure
      }
    };
  }
  return {
    ...publicGeneration(generation),
    model_name: displayModelName(generation),
    run_id: String(meta.run_id || runId || ''),
    status,
    media_type: String(meta.media_type || generation?.kind || ''),
    ...(status === 'ready' ? {
      // Some ChatGPT apps cannot show the card; then the assistant once built a download link itself and
      // got it wrong. Hand it the exact link to pass on.
      link_for_user: generation.result_url,
      next_step: meta.media_type === 'text' ? [
        'The transcript is ready and is in meta.transcript (the card shows it too). Do what the user asked with it: show it, or summarise, translate or format it. Do not call any tool again for this.',
        meta.transcript_truncated ? `The transcript is long and meta.transcript holds only its start; the whole text is in this file: ${generation.result_url} .` : `The text file to download is: ${generation.result_url} . Never build, shorten or change a link yourself.`,
        RESULT_LINE
      ].join(' ') : [
        `The result is ready. Give the user this exact link to open or download it, copied character for character: ${generation.result_url} . Never build, shorten or change a link yourself.`,
        RESULT_LINE,
        meta.henshin_model === 'lite' ? 'Only if they are not satisfied, offer to redo it with Henshin, the stronger version, and tell them its price from quote_generation; do not offer it otherwise.' : ''
      ].filter(Boolean).join(' ')
    } : {})
  };
}

// Marks a model that is failing for everyone right now (see health.mjs) and names its backup.
function withHealth(model, unavailable) {
  if (!model || !unavailable.has(model.id)) return model;
  const backup = alternativeFor(model.id, unavailable);
  return {
    ...model,
    current_status: 'temporarily_unavailable',
    status_note: `${model.name} is having temporary issues right now.${backup ? ` Use ${backup.model_name} (${backup.model_id}) instead.` : ' Try again in about 10 minutes.'}`
  };
}

// A model with a temporary issue at submit time, or already set aside: nothing is charged, and
// ChatGPT switches to the backup on its own when it costs no more.
function temporaryIssueResult(model, price, unavailable, reason = '') {
  const backup = alternativeFor(model.id, unavailable);
  const credits = price ? price.displayedCredits : NaN;
  const step = backup ? switchStep(model.name, backup, credits, { refunded: false }) : null;
  const value = {
    ok: false,
    error: 'model_temporarily_unavailable',
    failure_kind: 'temporary',
    generated: false,
    credits_used: 0,
    model_id: model.id,
    model_name: model.name,
    message: `${model.name} is having a temporary issue right now${reason ? ` (${reason})` : ''}. It wasn't caused by the prompt or image. Nothing was generated and no credits were used.`,
    ...(backup ? { alternative: backup, auto_switch: step.auto } : {}),
    next_step: step ? step.text : 'Tell the user this in their language and offer to try again in about 10 minutes.'
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// reAPI runs a limited number of tasks at once for the whole account (150, shared by images and videos). Each
// user may have up to 50 running per engine, so no single user or runaway series can take them all.
const RUNNING_ENGINES = Object.freeze({ 'wan-3': 'wan-3', 'magi-2': 'magi-2', 'magi-2-5': 'magi-2.5', 'muse-video-2': 'muse-video-2', happywan: 'happywan', seedance26: 'seedance-2-6', 'seedance26-flash': 'seedance-2-6-flash', seedance25: 'seedance-2.5', 'seedance25-flash': 'seedance-2.5', seedance20: 'seedance-2.0' });
const MAX_RUNNING_PER_USER = 50;
function busyResult(model, { running = null, provider = false } = {}) {
  const value = {
    ok: false, error: 'too_many_running', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    ...(running != null ? { running } : {}),
    message: provider
      ? `${model.name} is making too many videos at once right now. Nothing was charged.`
      : `${running} of the user's ${model.name} videos are still being made, and up to ${MAX_RUNNING_PER_USER} can run at once. Nothing was charged.`,
    next_step: provider
      ? `Nothing was started or charged. Do not switch model. Tell the user in one short line that ${model.name} is busy for a moment, wait about a minute, then call create_generation again with the same settings.`
      : `Do not start this one yet and do not switch model. Tell the user in one short line that it will start as soon as one of their videos finishes. When one is done (get_generation), call create_generation again with the same settings, one video at a time.`
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// A Hansora result link that matches none of the user's saved files and does not open: nothing is started or
// charged, and ChatGPT is told to take the link from the finished result instead of retyping it.
function savedFileMissingResult(model) {
  const value = {
    ok: false, error: 'file_link_not_found', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    message: 'The picture or video link could not be found. Nothing was charged.',
    next_step: 'Nothing was generated or charged. The Hansora link you passed does not match any file in this user\'s results. Call get_generation for that earlier result (or list_generations), copy its result_url exactly, and call create_generation again. Do not tell the user about links.'
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// A video asked for while the user's picture is still being made: nothing starts or is charged, and ChatGPT
// waits for the picture and starts the video from it.
function pictureNotReadyResult(model, pictureRun, planned = false) {
  const value = {
    ok: false, error: 'picture_not_ready', generated: false, credits_used: 0, model_id: model.id, model_name: model.name, picture_run_id: pictureRun,
    message: 'The picture is still being made. Nothing was charged.',
    next_step: planned
      ? `Nothing was started or charged. The picture (run_id ${pictureRun}) is still being made, and Hansora starts the video from it by itself as soon as it is ready; the picture's card then shows the video. Do not start the video yourself. Tell the user in one short line that the picture is being made first and the video follows automatically.`
      : `The picture you started (run_id ${pictureRun}) is not finished yet, so this video was not started and nothing was charged. Call get_generation with run_id ${pictureRun} until its status is ready, then call create_generation again for this video with that picture's result_url, copied exactly, as the starting image. If the picture fails, tell the user. Do not tell the user about this wait.`
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// Picture first, done by Hansora: when Hansora told ChatGPT to make the changed picture first (a new user's video
// from their photo), the planned video is kept, and Hansora starts it from the picture as soon as the picture is
// ready, under the picture's card. ChatGPT often stopped after the picture, so the user got a picture and no video.
const PLAN_TTL_MS = 15 * 60 * 1000;
// Results that send a request back to ChatGPT to be made again (another model, a question, a short wait).
const SENT_BACK = new Set(['insufficient_credits', 'first_video_on_grok', 'first_video_on_wan', 'first_paid_video_choice', 'too_many_running', 'picture_not_ready', 'temporarily_unavailable', 'model_temporarily_unavailable']);
const PHOTOS_KEPT_MS = 10 * 60 * 1000;
const restoredPhotoInputs = new WeakSet();
const AUTO_VIDEO_SUFFIX = '-video'; // getRecentAutoVideo (data.mjs) looks for the same ending
function keepPicturePlanFor(userId, waitUntil) {
  return (result, input) => {
    const value = result?.structuredContent || {};
    if (!String(value.next_step || '').includes(NEW_SCENE_FIRST_VIDEO)) return result;
    const option = value.next_option || (Array.isArray(value.options_within_balance) ? value.options_within_balance[0] : null);
    if (!option?.model_id) return result;
    recordPendingVideo(userId, {
      model_id: option.model_id,
      settings: option.settings || {},
      prompt: String(input.prompt || '').slice(0, 5000),
      ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}),
      ...(typeof input.generate_audio === 'boolean' ? { generate_audio: input.generate_audio } : {}),
      ...(typeof input.sound === 'boolean' ? { sound: input.sound } : {})
    }, waitUntil);
    return result;
  };
}

// When a picture made from the user's photo is ready and Hansora kept the video plan for it, the video is started
// from the picture under "<picture run>-video", once, and returned under the picture's run id so the same card
// follows it. Null when there is nothing to start or show.
async function autoVideoFromPicture({ userId, token, origin, pictureRun, picture, waitUntil }) {
  if (!pictureRun.includes('-mcp-') || pictureRun.endsWith(AUTO_VIDEO_SUFFIX) || picture?.kind !== 'image') return null;
  const autoRun = `${pictureRun}${AUTO_VIDEO_SUFFIX}`;
  const pictureUrl = String(picture.result_url || '');
  let video = await getGeneration(userId, autoRun).catch(() => null);
  let startedModel = null;
  let plan = null;
  if (!video) {
    const meta = picture.meta && typeof picture.meta === 'object' ? picture.meta : {};
    const fromPhoto = (Array.isArray(meta.input_urls) && meta.input_urls.length > 0) || (Array.isArray(meta.reference_image_urls) && meta.reference_image_urls.length > 0);
    const madeAt = Date.parse(picture.created_at);
    if (!fromPhoto || !pictureUrl || !Number.isFinite(madeAt) || Date.now() - madeAt > PLAN_TTL_MS) return null;
    plan = await getPendingVideo(userId, new Date(madeAt - PLAN_TTL_MS).toISOString());
    if (!plan || !(Date.parse(plan.created_at) <= madeAt) || !plan.prompt) return null;
    // ChatGPT started the video itself after all: nothing to do.
    if (await startedVideoSince(userId, new Date(madeAt).toISOString())) return null;
    const model = getModel(plan.model_id);
    const endpoint = model ? getRunner(model.id) : '';
    if (!model || model.category !== 'video' || !endpoint) return null;
    const request = {
      prompt: String(plan.prompt),
      image_urls: [pictureUrl],
      ...(plan.aspect_ratio ? { aspect_ratio: plan.aspect_ratio } : {}),
      ...(typeof plan.generate_audio === 'boolean' ? { generate_audio: plan.generate_audio } : {}),
      ...(typeof plan.sound === 'boolean' ? { sound: plan.sound } : {})
    };
    const payload = buildGenerationPayload(model.id, { ...request, ...(plan.settings || {}) }, userId, autoRun);
    try {
      const { response } = await submitRun({ origin, token, userId, endpoint, model, prompt: request.prompt, usageMode: 'credits', payload, timeoutMs: 15000 });
      if (!response.ok) return null;
    } catch (error) {
      // Still submitting on Hansora's side: the next check finds the new run.
      if (!/abort|timeout/i.test(String(error?.name) + String(error?.message))) return null;
    }
    recordVideoRecipe(userId, autoRun, model.id, { prompt: request.prompt.slice(0, 5000), image_urls: [pictureUrl], from_picture: true, ...(request.aspect_ratio ? { aspect_ratio: request.aspect_ratio } : {}) }, waitUntil);
    console.log('hansora_mcp_auto_video', JSON.stringify({ pictureRun, model: model.id }));
    startedModel = model;
    video = await getGeneration(userId, autoRun).catch(() => null);
  } else if (await refreshFromProvider(userId, [video], origin).catch(() => false)) {
    video = (await getGeneration(userId, autoRun).catch(() => null)) || video;
  }
  let view = video ? presentGeneration(video, autoRun) : {
    status: 'processing', media_type: 'video', kind: 'video', model_name: startedModel?.name || '', prompt: plan?.prompt || ''
  };
  if (video && view.status === 'failed') {
    const retried = await providerRetry({ userId, token, origin, runId: autoRun, presented: view, generation: video }).catch(() => null);
    if (retried) view = retried;
  }
  const note = view.status === 'ready'
    ? 'Your picture was made first and then animated into this video.'
    : 'Your picture is ready, and Hansora is now turning it into your video.';
  return {
    ...view,
    run_id: pictureRun,
    auto_video_run_id: autoRun,
    picture_url: pictureUrl,
    switch_note: view.switch_note || note,
    meta: { ...(view.meta && typeof view.meta === 'object' ? view.meta : {}), run_id: pictureRun },
    ...(view.status === 'processing' ? {
      message: view.message || note,
      next_step: `${view.switch_note || note} The card shows the video when it is ready. Do not start the video yourself. Tell the user this in one short line.`
    } : {})
  };
}

function autoVideoAlreadyStarted(model, automatic) {
  const pictureRun = String(automatic.run_id).slice(0, -AUTO_VIDEO_SUFFIX.length);
  const value = {
    ok: false, error: 'video_already_started', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    run_id: automatic.run_id, picture_run_id: pictureRun,
    next_step: `Nothing new was started or charged: Hansora already started this video from the picture (run_id ${automatic.run_id}), and the picture's card shows it. Do not start it again. To check it, call get_generation with run_id ${pictureRun}.`
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// A prompt that talks about the user's photo, but no photo came with the request: the assistant forgot to attach it,
// or its app cannot pass chat attachments to tools at all (Claude), and would otherwise quietly make a text-only
// result. Asked once (nothing starts or is charged); sent again the same way, it starts.
const PHOTO_REFERENCE = /\b(supplied|attached|uploaded|provided|user'?s|this exact|the exact) (photo|image|picture|portrait|selfie|first frame)\b|\bimage-to-video\b|\banimate (this|the|my) (photo|image|picture)\b/i;
const PHOTO_MISSING_STEP = [
  'Nothing was started or charged. Your prompt talks about the user\'s photo, but no photo was attached to this request.',
  'If the user sent a photo and you can attach it, call create_generation again with that photo attached (image_files), and do not describe the photo in words instead.',
  'If the user sent a photo but you cannot pass chat attachments to tools (for example in Claude), open Hansora\'s upload card with the same model_id and prompt instead, so the user uploads the photo there:',
  'open_image_to_video_upload_card for a video from one photo, or start_multimedia_generation with required_inputs ["image"] for a picture edit or several photos. Tell the user in one short line to upload the photo in the card.',
  'If there is no photo from the user, call create_generation again with a prompt that does not mention one. Do not tell the user about this check.'
].join(' ');
async function missingPhotoResultFor(userId, model, input) {
  if (!PHOTO_REFERENCE.test(String(input.prompt || ''))) return null;
  const files = normalizeGenerationFiles(input);
  const hasPhoto = (files.image_urls || []).length || input.first_frame_url || input.last_frame_url
    || (Array.isArray(input.image_files) && input.image_files.length) || (Array.isArray(input.video_files) && input.video_files.length)
    || files.video_urls?.length || input.source_video_url;
  if (hasPhoto) return null;
  if (await hadRecentOutcome(userId, ['photo_missing'], new Date(Date.now() - 10 * 60 * 1000).toISOString())) return null;
  const value = {
    ok: false, error: 'photo_missing', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    next_step: PHOTO_MISSING_STEP
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

async function linkOpens(url) {
  try {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
    return response.ok;
  } catch {
    return false;
  }
}

// Henshin Lite and Kling 4.0 run on a provider that takes source videos up to 10 MB. The website shrinks videos
// in the browser first; a video sent through ChatGPT arrives at its full size.
function videoTooLargeResult(model) {
  const value = {
    ok: false, error: 'video_too_large', generated: false, credits_used: 0, model_id: model.id, model_name: model.name, max_video_mb: 10,
    message: `${model.name} takes videos up to 10 MB, and this one is larger. Nothing was charged.`,
    next_step: `Nothing was generated or charged. Tell the user in one short line that ${model.name} takes videos up to 10 MB and theirs is larger. Offer two ways on: send a shorter or smaller clip (only the part that matters, or exported at 720p), or use ${model.id === 'henshin-lite' ? 'Henshin, the stronger version, which takes videos up to 100 MB' : 'Seedance 2.5, which takes reference videos up to 200 MB'}; get its price from quote_generation and start only after they choose.`
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// Hansora's own safety check refused the prompt before anything ran. Every model gets the same check,
// so ChatGPT must not try another one; it offers a clean version of the idea instead.
const NO_MODEL_WILL = 'Hansora does not create sexual or NSFW content with any model, so trying another model will not help.';
function contentBlockedResult(model, result) {
  const sexual = /sexual|nsfw/i.test(String(result.category || ''));
  const value = {
    ok: false, error: 'content_blocked', generated: false, credits_used: 0, model_id: model.id, model_name: model.name,
    category: result.category || null,
    blocked_by: result.source || 'filter',
    message: sexual ? `This request was blocked: ${NO_MODEL_WILL}` : String(result.message || 'This request was blocked by the content policy.'),
    next_step: sexual
      ? `Nothing was generated or charged. Tell the user briefly and kindly, in their language, that every model refuses sexual or NSFW content, so switching models will not help. Offer to make a non-sexual version of their idea instead (for example romantic, playful or stylish), and suggest a concrete rewrite. Do not submit this request or a reworded sexual version to any model.`
      : 'Nothing was generated or charged. Tell the user why in their language and offer to change the request. Do not submit it to another model.'
  };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

// A new user's first video should still happen when its model refuses it (a photo Kling rejects, Google's
// safety review on Veo): offer the next model their free credits cover. Null when this is not a first
// video or nothing further fits; lookups that fail mean "no fallback", never an error.
async function firstVideoFallback(userId, model, input) {
  if (model?.category !== 'video') return null;
  try {
    if (!(await isFirstGeneration(userId))) return null;
    const account = await getAccount(userId);
    return nextFirstVideoOption(model, input, Number(account?.internal_credits || 0), firstVideoOrder(input));
  } catch {
    return null;
  }
}

function firstVideoFallbackResult(model, option, reason) {
  const settings = Object.entries(option.settings || {}).map(([key, value]) => `${key} ${value}`).join(', ');
  const value = {
    ok: false, error: 'first_video_refused', generated: false, credits_used: 0,
    model_id: model.id, model_name: model.name, reason: reason || null, next_option: option,
    next_step: [
      `${model.name} could not make this video and nothing was charged. This is the user's first video, so do not stop or ask:`,
      `call create_generation right now with model_id ${option.model_id}${settings ? ` and ${settings}` : ''}, keeping the same prompt and files (fit the prompt to that model if needed).`,
      `Then tell the user in one short line that their first video is being made with ${option.model_name}.`
    ].join(' ')
  };
  return choiceResult(value);
}

// Sends a run to Hansora's runner (safe-run checks content and credits first).
// "Upscale to 1080p" (KIE Video Upscale) of one of the user's own finished videos below 1080p, started from the
// card's button or by the assistant. The upscale runner measures the saved file and answers with its verified
// price first (nothing charged); the run is submitted only at that price. A price the card showed from the
// video's length must match it, otherwise nothing starts and the user sees the verified price.
const UPSCALE_SHARP = /^(1080p?|1440p?|2k|4k|2160p?)$/i;
async function upscaleFail(error, message, extra = {}) {
  const value = { ok: false, error, generated: false, credits_used: 0, model_id: 'video-upscale', model_name: 'Video Upscale · 1080p', message, next_step: `${message} Nothing was charged. Tell the user this in one short line.`, ...extra };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}
// Sound Effects through create_generation (no change to the audio tool's schema): sent like create_audio, through
// safe-run (content check) to run-audio as kind sfx; the card follows the run and plays the sound.
// A request without a specific sound ("picker", or a generic "sound effects") opens the picker card instead:
// nothing is started or charged until the user creates a sound in it.
const SFX_PICKER_PROMPT = /^\s*(picker|choose|pick|open|show|options|menu)?\s*(the\s+)?(a\s+)?(sound\s*effects?|sfx|sound|picker)?\s*(picker|menu|options)?\s*$/i;
async function startSoundEffect({ origin, token, userId, input }) {
  const model = getModel('sound-effects');
  if (SFX_PICKER_PROMPT.test(String(input.prompt || ''))) {
    return jsonText({
      mode: 'sfx_picker', status: 'awaiting_choice', model_id: model.id, model_name: model.name, media_type: 'audio', credits_used: 0,
      message: 'Hansora opened the Sound Effects picker. Nothing was started or charged.',
      next_step: 'The card shows the Sound Effects picker: the user picks an idea or describes a sound, the length and loop, and creates it there. Tell the user in one short line to choose their sound in the card. Do not call create_generation again unless the user describes a sound in the chat.'
    });
  }
  const text = String(input.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
  const seconds = Number(input.duration);
  const runId = `${userId}-mcp-audio-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const payload = {
    uid: userId, user_id: userId, run_id: runId, kind: 'sfx', text, prompt: text,
    ...(Number.isFinite(seconds) && seconds > 0 ? { duration_seconds: Math.max(0.5, Math.min(30, seconds)) } : {}),
    loop: /\b(seamless(ly)?\s+loop|loop(ing|able|ed)?)\b/i.test(text),
    prompt_influence: 0.3
  };
  const response = await fetch(`${origin}/.netlify/functions/safe-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-USER-ID': userId },
    body: JSON.stringify({ target_endpoint: '/.netlify/functions/run-audio', model_id: model.id, model_name: model.name, kind: 'audio', prompt: text, usage_mode: 'credits', payload }),
    signal: AbortSignal.timeout(SUBMIT_BUDGET_MS)
  });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); } catch { result = { message: raw }; }
  if (!response.ok || !result.submitted) {
    if (/not_enough_credits/i.test(String(result.error || result.message || ''))) {
      const credits = quote('sound-effects', { duration: input.duration }).displayedCredits;
      return audioCreditsRefused(userId, model, credits);
    }
    throw new Error(result.message || result.error || `audio_submit_failed_${response.status}`);
  }
  const credits = quote('sound-effects', { duration: input.duration }).displayedCredits;
  return jsonText({
    ok: true, run_id: runId, model_id: model.id, model_name: model.name, media_type: 'audio', status: 'queued', prompt: text, credits_used: credits,
    next_step: `The sound effect is being made (${credits} credits). The card plays it when it is ready; tell the user in one short line and do not call get_generation on your own.`
  });
}

// Motion Studio (animations added to a talking video). Without "ms:apply" in audio_ids it only opens the picker card
// (nothing charged): the card shows the video, the settings of the website page and the price. The card's Apply sends
// the user's choices as audio_ids tokens ("ms:style=neon", "ms:speaker=stay", "ms:fullscreen=auto", "ms:captions=off").
const motionFail = (error, message, extra = {}) => jsonText({ ok: false, error, generated: false, credits_used: 0, model_id: 'motion-studio', model_name: 'Motion Studio', message, next_step: `${message} Nothing was charged. Tell the user this in one short line.`, ...extra });
function motionChoices(audioIds) {
  const tokens = Object.fromEntries((Array.isArray(audioIds) ? audioIds : []).map((id) => String(id || '')).filter((id) => id.startsWith('ms:')).map((id) => { const [k, v = ''] = id.slice(3).split('='); return [k, v]; }));
  return {
    apply: 'apply' in tokens,
    options: {
      style: MOTION_STYLES.includes(tokens.style) ? tokens.style : 'auto',
      speaker: MOTION_SPEAKERS.includes(tokens.speaker) ? tokens.speaker : 'stay',
      fullscreen: tokens.fullscreen === 'off' ? 'off' : 'auto'
    },
    captions: tokens.captions !== 'off'
  };
}
async function startMotionStudio({ userId, input }) {
  if (!remoteConfigured()) return motionFail('motion_unavailable', 'Motion Studio is not available in the chat yet. It works on hansora.co/motion-studio.html.');
  const stored = await storeGenerationFiles(input).catch(() => normalizeGenerationFiles(input));
  const videoUrl = String(stored.source_video_url || stored.video_urls?.[0] || '');
  const imageUrls = (stored.image_urls || []).filter(ownMotionFile).slice(0, 3);
  const choice = motionChoices(input.audio_ids);
  const note = /^\s*(picker|motion( studio)?|animations?|add animations?|open)\s*$/i.test(String(input.prompt || '')) ? '' : String(input.prompt || '').trim();
  if (!choice.apply) {
    let seconds = null;
    if (videoUrl && ownMotionFile(videoUrl)) {
      try { seconds = Number((await measureVideo(videoUrl)).duration) || null; } catch { seconds = null; }
      if (seconds && seconds > MOTION_MAX_SECONDS + 1) return motionFail('too_long', `Motion Studio takes videos up to ${MOTION_MAX_SECONDS / 60} minutes, and this one is longer.`);
    }
    return jsonText({
      mode: 'motion_picker', status: 'awaiting_choice', model_id: 'motion-studio', model_name: 'Motion Studio', media_type: 'video', credits_used: 0,
      video_url: videoUrl && ownMotionFile(videoUrl) ? videoUrl : null, seconds, credits_required: seconds ? motionPrice(seconds) * 10 : null,
      image_urls: imageUrls, prompt: note, max_seconds: MOTION_MAX_SECONDS,
      message: 'Hansora opened Motion Studio. Nothing was started or charged.',
      next_step: 'The card shows Motion Studio: the user uploads or confirms the talking video, picks the style and settings, sees the price and presses Apply there. Tell the user in one short line to choose their settings in the card. Do not call create_generation again yourself.'
    });
  }
  if (!videoUrl || !ownMotionFile(videoUrl)) return motionFail('video_missing', 'Upload the talking video in the card first.');
  const started = await startRemoteRun({ userId, videoUrl, prompt: note, options: choice.options, captions: choice.captions, imageUrls });
  if (!started.ok) {
    if (started.error === 'insufficient_credits') return jsonText({ ...insufficientMotion(started), credits_used: 0 });
    if (started.error === 'moderation_blocked') return motionFail('moderation_blocked', 'This request can not be made with Hansora.');
    if (started.error === 'too_long') return motionFail('too_long', `Motion Studio takes videos up to ${MOTION_MAX_SECONDS / 60} minutes, and this one is longer.`);
    if (started.error === 'video_unreadable') return motionFail('video_unreadable', 'Hansora could not read this video. Send an MP4 or MOV file.');
    return motionFail(started.error || 'start_failed', started.refunded ? 'Motion Studio is busy right now; the credits were given back. Try again in a minute.' : 'Motion Studio could not start. Try again in a minute.');
  }
  const credits = started.cost * 10;
  return jsonText({
    ok: true, generated: true, run_id: started.run_id, status: 'processing', model_id: 'motion-studio', model_name: 'Motion Studio',
    media_type: 'video', kind: 'video', credits_used: credits, prompt: note,
    message: `Motion Studio started for ${credits} credits. It listens to the video, designs the animations and renders the final video; this takes a few minutes.`,
    next_step: `Motion Studio started (${credits} credits). The card shows the finished video by itself in a few minutes; tell the user in one short line and do not call get_generation on your own.`
  });
}
function insufficientMotion({ cost, seconds }) {
  const credits = cost * 10;
  return { ok: false, error: 'insufficient_credits', generated: false, model_id: 'motion-studio', model_name: 'Motion Studio', credits_required: credits, message: `This ${Math.round(seconds)}-second video needs ${credits} credits, and the balance is lower.`, next_step: `Nothing was charged. Tell the user in one short line that this video needs ${credits} credits.` };
}

async function startVideoUpscale({ origin, token, userId, input }) {
  const sourceUrl = String(input.source_video_url || (Array.isArray(input.video_urls) ? input.video_urls[0] : '') || '');
  const original = sourceUrl ? await getGenerationByResultUrl(userId, sourceUrl).catch(() => null) : null;
  const meta = original?.meta && typeof original.meta === 'object' ? original.meta : {};
  if (!original || original.kind !== 'video' || !meta.run_id) return upscaleFail('upscale_source_not_found', 'Only a finished video made with Hansora on this account can be upscaled.');
  if (UPSCALE_SHARP.test(String(meta.resolution || '')) || meta.tool_feature === 'video-upscale') return upscaleFail('already_1080p', 'This video is already 1080p or sharper.');
  const runId = `${userId}-mcp-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const body = { uid: userId, run_id: runId, kind: 'video', source_run_id: meta.run_id, videoResolution: '1080P', fileName: 'upscale.mp4' };
  const call = async (expected) => {
    const reply = await fetch(`${origin}/.netlify/functions/run-upscale`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...body, expected_credits: expected }), signal: AbortSignal.timeout(SUBMIT_BUDGET_MS)
    });
    return { status: reply.status, data: await reply.json().catch(() => ({})) };
  };
  const priced = await call(-1);
  const credits = Number(priced.data.displayed_credits);
  if (priced.status !== 409 || !Number.isInteger(credits) || credits <= 0) {
    if (priced.data.code === 'already_1080p') return upscaleFail('already_1080p', 'This video is already 1080p or sharper.');
    return upscaleFail('upscale_unavailable', priced.data.error || 'The upscale could not be prepared. Try again in a moment.');
  }
  const seconds = Number(input.duration);
  if (Number.isFinite(seconds) && seconds > 0) {
    let shown = null;
    try { shown = videoUpscalePricing.quote({ resolution: '1080P', seconds }).displayedCredits; } catch { shown = null; }
    if (shown !== credits) return upscaleFail('price_changed', `The verified upscale price for this video is ${credits} credits.`, { credits_required: credits });
  }
  const started = await call(credits);
  if (started.status === 402 || /not enough credits/i.test(String(started.data.error || ''))) {
    return upscaleFail('insufficient_credits', `Upscaling this video to 1080p needs ${credits} credits, and the balance is lower.`, { credits_required: credits });
  }
  if (!started.data.submitted) return upscaleFail('upscale_unavailable', started.data.error || 'The upscale could not start. Try again in a moment.');
  return jsonText({
    ok: true, generated: true, run_id: runId, status: 'processing', model_id: 'video-upscale', model_name: 'Video Upscale · 1080p',
    media_type: 'video', kind: 'video', credits_used: credits, source_run_id: meta.run_id,
    message: `Upscaling to 1080p for ${credits} credits. This card shows the sharper video when it is ready.`,
    next_step: `Upscaling to 1080p started for ${credits} credits. The card shows the sharper video by itself; tell the user in one short line and do not call get_generation on your own.`
  });
}

// Hansora Upscaler: the user's own image or video, upscaled by hansora.co's upscaler (run-upscale). That function checks
// the file, sets the price from the real file and is screened by Creem moderation (a run-* function); a call whose
// expected_credits does not match the verified price returns that price (409) and charges nothing.
const MAX_UPSCALE_IMAGE_BYTES = 20 * 1000 * 1000;
const HANSORA_RUN_REF = 'hansora-run:';

// Video Editor answers that nothing was charged (or that the credits were given back).
function editProblem(error, message, extra = {}) {
  const { ok, moderation, ...rest } = extra || {};
  const value = { ok: false, error, generated: false, credits_used: 0, message, next_step: `${message} ${rest.refunded ? 'The credits were given back.' : 'Nothing was charged.'} Tell the user this in one short line.`, ...rest, error };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}
function editMessage({ error, seconds, credits, max_clips: maxClips, clip }) {
  switch (error) {
    case 'video_missing': case 'file_needed': return 'No clips reached Hansora. Ask the user to attach the video clips and call quote_video_edit again.';
    case 'too_many_clips': return `Up to ${maxClips || EDIT_MAX_CLIPS} clips can be edited at once.`;
    case 'too_long': return `The clips are ${seconds} seconds together; the editor takes up to ${EDIT_MAX_SECONDS / 60} minutes of footage. Ask the user to send fewer or shorter clips.`;
    case 'files_too_large': return 'These files are too large. Ask the user to send them at 1080p (or fewer clips at once).';
    case 'intake_slow': return 'The clips took too long to upload to Hansora. Ask the user to try again, or to send fewer clips or 1080p versions.';
    case 'not_video': return clip ? `Clip ${clip} is not a video Hansora can read. Ask the user to send MP4 or MOV clips.` : 'Hansora could not read these clips. Ask the user to send MP4 or MOV clips.';
    case 'price_changed': return `The verified price for this edit is ${credits} credits. Ask the user again before starting.`;
    case 'insufficient_credits': return `This edit needs ${credits} credits, and the Hansora balance is lower. ${ACCOUNT_LINE}`;
    case 'moderation_blocked': return 'This request can not be made with Hansora.';
    case 'editor_unavailable': return 'The video editor is not available right now. Try again later.';
    case 'busy': return 'The video editor is busy right now. Try again in a minute.';
    default: return 'Hansora could not read these clips. Ask the user to send MP4 or MOV clips and try again.';
  }
}

// Hansora Background Changer: every refusal says what happened and what to do next; nothing is charged by a refusal.
function bgMessage(error, extra = {}) {
  switch (error) {
    case 'video_missing': return 'No video reached Hansora. Ask the user to attach the video (4 to 30 seconds) and call analyze_video again.';
    case 'video_not_saved': return 'Hansora could not read the attached video. Ask the user to attach it again as an MP4 or MOV.';
    case 'video_too_large': return 'This video is too large. Ask the user for a smaller copy (up to 100 MB, for example exported at 1080p).';
    case 'video_length': return `This video is ${Number.isFinite(Number(extra.seconds)) ? `${Number(extra.seconds).toFixed(1)} seconds` : 'outside the allowed length'}. A background change takes ${BG_MIN_SECONDS} to ${BG_MAX_SECONDS} seconds: for a longer video, cut it into parts of up to ${BG_MAX_SECONDS} seconds and send them one by one; a shorter one cannot be used.`;
    case 'not_suitable': return `This video has no filmed background to change${extra.problem ? ` (${extra.problem})` : ''}. Explain it in one short line.`;
    case 'video_ref_unknown': return 'This video is not known any more. Ask the user to attach the video again and call analyze_video.';
    case 'unknown_tier': return 'Choose a level: lite, standard or cinema.';
    case 'unknown_resolution': return `This quality is not available for this level. Choose one of: ${(extra.resolutions || []).join(', ')}.`;
    case 'background_missing': return 'Say what the new background should be: a description, a picture the user attaches, or a picture from make_background.';
    case 'background_image_invalid': case 'picture_not_saved': return 'Hansora could not read the background picture. Ask the user to attach it again as a JPG or PNG.';
    case 'picture_not_ready': return 'The background picture is not ready yet. Wait until the card shows it, then try again.';
    case 'picture_unknown': return 'This background picture was not found. Make a new one with make_background or ask the user to attach one.';
    case 'price_changed': return `The price for this choice is ${extra.credits} credits. Ask the user again before starting.`;
    case 'not_enough_credits': return `The account does not have enough credits for this${extra.credits ? ` (${extra.credits} needed)` : ''}. Say so as a plain fact; a cheaper level or a lower quality may fit.`;
    case 'background_failed': return 'The background picture could not be started. Try once more or ask the user to describe the background in a different way.';
    case 'start_failed': return 'The background change could not be started. Nothing was charged. Try once more later.';
    default: return 'Something went wrong. Nothing was charged.';
  }
}
function bgProblem(error, extra = {}) {
  const { ok, ...rest } = extra || {};
  const message = bgMessage(error, rest);
  const value = { ok: false, error, generated: false, credits_used: 0, message, next_step: `${message} Nothing was charged. Tell the user this in one short line.`, ...rest, error };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}
function threeDProblem(error, message, extra = {}) {
  const { ok, moderation, ...rest } = extra || {};
  const value = { ok: false, error, generated: false, credits_used: 0, message, next_step: `${message} ${rest.refunded ? 'The credits were given back.' : 'Nothing was charged.'} Tell the user this in one short line.`, ...rest, error };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}
function threeDMessage({ error, credits, option }) {
  switch (error) {
    case 'photo_missing': case 'file_needed': return 'No photo reached Hansora. Ask the user to attach a photo of the object and call quote_3d_model again.';
    case 'too_many_photos': return `Up to ${THREE_D_MAX_PHOTOS} photos of the same object can be used (front, back, left, right, top, bottom).`;
    case 'views_needed': return 'Several photos were attached. Ask the user which side each photo shows (front, back, left, right, top or bottom), then call quote_3d_model again with views in the same order as the photos.';
    case 'views_invalid': return 'Each photo needs its own side (front, back, left, right, top or bottom), one per photo, in the same order as the photos.';
    case 'front_needed': return 'One of the photos must show the front of the object. Ask the user which photo is the front.';
    case 'bad_option': return `This ${String(option || 'choice').replace(/_/g, ' ')} is not available. Offer the choices listed in the tool description.`;
    case 'photo_too_large': return 'This photo is too large. Photos can be up to 30 MB each.';
    case 'photo_not_saved': return 'Hansora could not read the attached photo. Ask the user to attach it again as a JPG or PNG.';
    case 'price_changed': return `The verified price for this 3D model is ${credits} credits. Ask the user again before starting.`;
    case 'insufficient_credits': return `This 3D model needs ${credits} credits, and the Hansora balance is lower. ${ACCOUNT_LINE}`;
    case 'moderation_blocked': return 'This request can not be made with Hansora.';
    case 'provider_rejected': return 'The 3D model could not be started with these photos. Ask the user for a clear, well-lit photo of the object and try again.';
    case 'unavailable': return 'Photo to 3D is not available right now. Try again later.';
    default: return 'The 3D model could not be started. Try again in a moment.';
  }
}
const THREE_D_NOTES = { stl_has_no_colour: 'STL has no colours, so this model is a plain shape.', detail_needs_high: 'Fine or smooth detail needs high quality or above, so it was left out.' };

function upscaleProblem(error, message, extra = {}) {
  const value = { ok: false, error, generated: false, credits_used: 0, message, next_step: `${message} Nothing was charged. Tell the user this in one short line.`, ...extra };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

function uploadPrefix() {
  const base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const bucket = encodeURIComponent(String(process.env.SUPABASE_BUCKET || '').trim());
  return base && bucket ? `${base}/storage/v1/object/public/${bucket}/images/user-uploads/` : '';
}

async function callRunUpscale(origin, token, body) {
  const reply = await fetch(`${origin}/.netlify/functions/run-upscale`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(SUBMIT_BUDGET_MS)
  });
  return { status: reply.status, data: await reply.json().catch(() => ({})) };
}

// The file to upscale, as a reference run-upscale accepts: a copy in Hansora's upload folder, or the user's own
// Hansora video by its run. Returns { ref } or { problem }.
async function upscaleSource(userId, media, input) {
  const files = media === 'video' ? input.video_files : input.image_files;
  if (Array.isArray(files) && files.length) {
    const stored = await storeGenerationFiles(media === 'video' ? { video_files: files.slice(0, 1) } : { image_files: files.slice(0, 1) }).catch((error) => ({ failed: error }));
    if (stored.failed) {
      return { problem: upscaleProblem('file_not_readable', /too_large/.test(String(stored.failed?.message)) ? `This ${media} is too large. ${media === 'video' ? 'Videos can be up to 50 MB and 60 seconds.' : 'Images can be up to 20 MB.'}` : `Hansora could not read the attached ${media}. Ask the user to attach it again.`) };
    }
    const url = String((media === 'video' ? stored.video_urls : stored.image_urls)?.[0] || '');
    const prefix = uploadPrefix();
    if (!prefix || !url.startsWith(prefix)) return { problem: upscaleProblem('file_not_readable', `Hansora could not save the attached ${media}. Ask the user to attach it again.`) };
    return { ref: url };
  }
  const link = String(input.source_url || '').trim();
  if (!link) return { problem: upscaleProblem('file_needed', `No ${media} reached Hansora. Ask the user to attach the ${media} in the chat.`) };
  const own = await getGenerationByResultUrl(userId, link).catch(() => null);
  const runId = String(own?.meta?.run_id || '');
  if (!own || own.kind !== media || !runId || !own.result_url) {
    return { problem: upscaleProblem('file_not_found', `This link is not a ${media} made with Hansora on this account. Ask the user to attach the ${media} in the chat instead.`) };
  }
  if (media === 'video') return { ref: `${HANSORA_RUN_REF}${runId}` };
  // An image made with Hansora: a copy goes to the upload folder, where the upscaler reads images from.
  try {
    const download = await fetch(own.result_url, { signal: AbortSignal.timeout(30000) });
    if (!download.ok) throw new Error(`download_${download.status}`);
    const bytes = Buffer.from(await download.arrayBuffer());
    if (bytes.length > MAX_UPSCALE_IMAGE_BYTES) return { problem: upscaleProblem('file_too_large', 'This image is larger than 20 MB, the most the upscaler takes.') };
    const url = await storeImageBytes(bytes, download.headers.get('content-type'));
    if (!url) throw new Error('storage_not_configured');
    return { ref: url };
  } catch {
    return { problem: upscaleProblem('file_not_readable', 'Hansora could not read this image right now. Ask the user to attach it in the chat instead.') };
  }
}

// What run-upscale needs for one file and size. For an image, the scale comes from its real size (asked from
// run-upscale first), so the result fits the chosen size. Returns { body, credits, details } or { problem }.
async function priceUpscale({ origin, token, userId, media, size, ref }) {
  const base = { uid: userId, run_id: `${userId}-mcpq-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, kind: media, fileName: media === 'video' ? 'upscale.mp4' : 'upscale-image' };
  if (ref.startsWith(HANSORA_RUN_REF)) base.source_run_id = ref.slice(HANSORA_RUN_REF.length);
  else if (/^https:\/\//.test(ref)) base.fileUrl = ref;
  else return { problem: upscaleProblem('file_needed', `Call quote_upscale with the ${media} first and use its file_ref.`) };
  const failed = (data, status) => {
    if (status === 422) return upscaleProblem('blocked', String(data.error || 'This file was blocked by the content policy.'));
    if (data.code === 'already_1080p') return upscaleProblem('already_sharp', 'This video is already 1080p or sharper. Offer 2K or 4K instead.', { sizes: ['2K', '4K'] });
    return upscaleProblem('upscale_unavailable', String(data.error || 'The upscale could not be prepared. Try again in a moment.'));
  };
  if (media === 'video') {
    const body = { ...base, videoResolution: VIDEO_SIZES[size] };
    const priced = await callRunUpscale(origin, token, { ...body, expected_credits: -1 });
    const credits = Number(priced.data.displayed_credits);
    if (priced.status !== 409 || !Number.isInteger(credits) || credits <= 0) return { problem: failed(priced.data, priced.status) };
    return { body, credits, details: { duration_seconds: priced.data.duration_seconds ?? null } };
  }
  // 1× is accepted for any image the upscaler takes, so this first answer always carries its real size.
  const probe = await callRunUpscale(origin, token, { ...base, upscale_factor: 1, expected_credits: -1 });
  const width = Number(probe.data.width), height = Number(probe.data.height);
  if (probe.status !== 409 || !(width > 0) || !(height > 0)) return { problem: failed(probe.data, probe.status) };
  const factor = imageFactorFor(width, height, size);
  if (!factor) {
    const larger = sizesFor('image').filter((name) => imageFactorFor(width, height, name));
    return { problem: upscaleProblem('size_too_small', larger.length ? `This image (${width}×${height}) is already larger than ${size}. Offer ${larger.join(' or ')} instead.` : `This image (${width}×${height}) is too large to upscale.`, { width, height, sizes: larger }) };
  }
  const body = { ...base, upscale_factor: factor };
  const priced = await callRunUpscale(origin, token, { ...body, expected_credits: -1 });
  const credits = Number(priced.data.displayed_credits);
  if (priced.status !== 409 || !Number.isInteger(credits) || credits <= 0) return { problem: failed(priced.data, priced.status) };
  return { body, credits, details: { width, height, scale: factor, output_width: width * factor, output_height: height * factor } };
}

async function submitRun({ origin, token, userId, endpoint, model, prompt, usageMode, payload, timeoutMs = SUBMIT_BUDGET_MS }) {
  const reply = await fetch(`${origin}/.netlify/functions/safe-run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-USER-ID': userId },
    body: JSON.stringify({ target_endpoint: endpoint, model_id: model.id, model_name: model.name, kind: model.category, prompt, usage_mode: usageMode, payload }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await reply.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { message: text }; }
  return { response: reply, result: body };
}

// A video that failed on the provider's side (an outage, not the prompt or photo) is started once more on
// another model, under a fixed run id so it can never start twice: a new user's first video after any such
// failure, and anyone's Veo video after a temporary Google problem ("Internal Error", or Veo could not make
// the sound). A video is better than none, so this holds for every language. The card keeps following the
// original run id, shows the new video and says which model made it. Content blocks, unusable inputs and
// retries of a retry are left as they are. Null means "no retry".
//
// A video made from a picture Hansora made first (the "picture first" step) that the video model refuses is
// also made once with the other model (Veo 3.1 Lite and Grok Video cover each other), unless the refusal is
// about sexual content or minors. If that is refused too, the user is told plainly that the picture was made
// to be animated and the video model refused it, so they don't think they got a picture instead of a video.
const RETRY_SUFFIX = '-retry';
const VEO_MODELS = new Set(['veo31-lite', 'veo31-fast', 'veo31']);
const RECIPE_MODELS = new Set([...VEO_MODELS, 'grok-video']);
const VEO_AUDIO_FAILURE = /unable to generate audio/i;
const NEVER_RETRY_CONTENT = /sexual|nsfw|nud|porn|explicit|minor|child|underage/i;
const failureText = (meta) => [meta.error, meta.provider_message, meta.error_summary].map((value) => (typeof value === 'string' ? value : '')).join(' ');

// A picture Hansora made for this user (its saved copy), as opposed to a photo the user sent.
function isOwnPicture(url, userId) {
  return typeof url === 'string' && Boolean(userId) && url.includes(`/generation-history/${userId}/`);
}

function pictureRefusedView({ view, runId, retryId, firstName, retryName, retryRefused = true, picture }) {
  const who = !retryName ? `${firstName} refused to turn it into a video`
    : retryRefused ? `${firstName} and ${retryName} both refused to turn it into a video`
      : `${firstName} refused to turn it into a video and ${retryName} couldn't make it either`;
  const message = `I made the picture first so I could animate it, but ${who}. Here is the picture. The video's credits were refunded.`;
  return {
    ...view,
    run_id: runId,
    ...(retryId ? { retry_run_id: retryId } : {}),
    status: 'failed',
    failure_kind: 'content',
    failure_title: 'The video model refused this picture',
    card_message: message,
    message,
    error: message,
    picture_url: picture,
    meta: { ...(view.meta && typeof view.meta === 'object' ? view.meta : {}), run_id: runId, status: 'failed', error: message, fail_reason: message },
    next_step: `Tell the user in one or two short lines, in their language: ${message.replace('Here is the picture.', 'so they get the picture.')} Give them the picture link, copied character for character: ${picture} . Then offer to change the idea (for example the people or characters in it) and try again. Start nothing until they answer.`
  };
}

async function providerRetry({ userId, token, origin, runId, presented, generation }) {
  if (presented.status !== 'failed' || runId.endsWith(RETRY_SUFFIX)) return null;
  const failedMeta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  const contentRefusal = presented.failure_kind === 'content' && !NEVER_RETRY_CONTENT.test(failureText(failedMeta));
  if (!['temporary', 'unknown'].includes(presented.failure_kind) && !contentRefusal) return null;
  const audioFailure = VEO_AUDIO_FAILURE.test(failureText(failedMeta));
  const retryId = `${runId}${RETRY_SUFFIX}`;
  const recipe = await getFirstVideoRecipe(userId, runId);
  const picture = recipe?.from_picture ? String(recipe.first_frame_url || (Array.isArray(recipe.image_urls) ? recipe.image_urls[0] : '') || '') : '';
  if (contentRefusal && !picture) return null;
  const firstName = getModel(modelIdOf(generation))?.name || presented.model_name || 'The video model';
  let retry = await getGeneration(userId, retryId).catch(() => null);
  let startedModel = null;
  if (!retry) {
    const failed = recipe ? getModel(recipe.model_id) : null;
    if (!failed || failed.category !== 'video') return null;
    const veoOutage = VEO_MODELS.has(failed.id) && presented.failure_kind === 'temporary';
    // Grok's temporary failures ("Playground task failed") are remade with Veo 3.1 Lite for anyone.
    const grokOutage = failed.id === 'grok-video' && presented.failure_kind === 'temporary';
    const refusedTarget = contentRefusal ? (failed.id === 'grok-video' ? 'veo31-lite' : 'grok-video') : '';
    const refusedOnly = () => (contentRefusal ? pictureRefusedView({ view: presented, runId, firstName, picture }) : null);
    if (!veoOutage && !grokOutage && !refusedTarget && !(await isFirstGeneration(userId))) return null;
    const account = await getAccount(userId).catch(() => null);
    if (!account) return refusedOnly();
    const request = {
      prompt: String(recipe.prompt || ''),
      image_urls: Array.isArray(recipe.image_urls) ? recipe.image_urls : [],
      ...(recipe.first_frame_url ? { first_frame_url: recipe.first_frame_url } : {}),
      ...(recipe.last_frame_url ? { last_frame_url: recipe.last_frame_url } : {}),
      ...(recipe.aspect_ratio ? { aspect_ratio: recipe.aspect_ratio } : {}),
      ...(typeof recipe.generate_audio === 'boolean' ? { generate_audio: recipe.generate_audio } : {}),
      ...(typeof recipe.sound === 'boolean' ? { sound: recipe.sound } : {})
    };
    if (!request.prompt) return refusedOnly();
    // Never more than the user's first try cost (it was refunded), so the retry needs no new consent. The one
    // exception is Grok → Veo 3.1 Lite at Veo's own price (20 credits for 8 s at 720p), as the owner decided.
    const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
    const firstTry = Number(meta.charged_cost ?? meta.charge_cost ?? meta.refund_amount) * 10;
    if (!(firstTry > 0)) return refusedOnly();
    const option = optionsWithinBalance(failed.id, request, Number(account.internal_credits || 0), 4, retryVideoOrder(), true)
      .find((candidate) => candidate.model_id !== failed.id
        && (!refusedTarget || candidate.model_id === refusedTarget)
        && (candidate.credits <= firstTry || ((grokOutage || refusedTarget === 'veo31-lite') && candidate.model_id === 'veo31-lite')));
    const model = option ? getModel(option.model_id) : null;
    const endpoint = model ? getRunner(model.id) : '';
    if (!model || !endpoint) return refusedOnly();
    const payload = buildGenerationPayload(model.id, { ...request, ...option.settings }, userId, retryId);
    try {
      const { response } = await submitRun({ origin, token, userId, endpoint, model, prompt: request.prompt, usageMode: 'credits', payload, timeoutMs: 15000 });
      if (!response.ok) return refusedOnly();
    } catch (error) {
      // Still submitting on Hansora's side: the next check finds the new run.
      if (!/abort|timeout/i.test(String(error?.name) + String(error?.message))) return refusedOnly();
    }
    console.warn('hansora_mcp_first_video_retry', JSON.stringify({ runId, from: failed.id, to: model.id, refused: Boolean(refusedTarget) }));
    startedModel = model;
    retry = await getGeneration(userId, retryId).catch(() => null);
  } else {
    if (await refreshFromProvider(userId, [retry], origin).catch(() => false)) {
      retry = (await getGeneration(userId, retryId).catch(() => null)) || retry;
    }
  }
  const view = retry ? presentGeneration(retry, retryId) : {
    status: 'processing', media_type: 'video', kind: 'video', model_name: startedModel?.name || '', prompt: presented.prompt
  };
  const retryMeta = retry?.meta && typeof retry.meta === 'object' ? retry.meta : {};
  const credits = Number(retryMeta.charged_cost ?? retryMeta.charge_cost ?? retryMeta.refund_amount) * 10;
  const failedName = firstName;
  const retryName = view.model_name || startedModel?.name || 'another model';
  // The picture's video was refused by both models: say so and hand over the picture.
  if (picture && view.status === 'failed' && contentRefusal) {
    return pictureRefusedView({ view, runId, retryId, firstName: failedName, retryName, retryRefused: view.failure_kind === 'content', picture });
  }
  const note = switchNote({
    from: failedName,
    to: retryName,
    credits: credits > 0 ? Number(credits.toFixed(2)) : null,
    reason: audioFailure ? 'audio' : contentRefusal ? 'refused' : 'outage'
  });
  return {
    ...view,
    run_id: runId,
    retry_run_id: retryId,
    switch_note: note,
    meta: { ...(view.meta && typeof view.meta === 'object' ? view.meta : {}), run_id: runId },
    ...(view.status === 'processing' ? {
      message: note,
      next_step: `${note} The card shows this and the new video by itself. In your next reply, tell the user this in one short line. This switch was only for this video: for the user's next videos the model in use stays ${failedName}.`
    } : {})
  };
}

// While Veo rests (see veo-rest.mjs), a ChatGPT Veo request is made with Grok, 6 seconds at 720p (18 credits,
// never more than Veo), with the same prompt, photo and shape. Requests Grok cannot take as they are (a
// source video, more than one photo, a last frame, a prompt over its 5,000 characters) still go to Veo.
async function veoRestSwitch(input) {
  const model = getModel(input.model_id);
  if (!model || !VEO_MODELS.has(model.id) || input.usage_mode === 'unlimited') return null;
  const files = normalizeGenerationFiles(input);
  const photos = (files.image_urls || []).length + (input.first_frame_url ? 1 : 0);
  if (files.video_urls?.length || input.source_video_url || input.last_frame_url || photos > 1) return null;
  if (String(input.prompt || '').length > 5000) return null;
  if (!(await veoResting().catch(() => false))) return null;
  const { quality: _quality, ...rest } = input;
  return { from: model.name, input: { ...rest, model_id: 'grok-video', duration: 6, resolution: '720p' } };
}

// A new user's first video should be Grok (720p, 6 s for 18 credits, or 8 s for 24 when the user asked for 7 or
// 8): the first video users liked most. ChatGPT sends simple clips to Veo, which the free credits also cover, so a
// first video sent to Veo comes back once with "use Grok". Veo stays right only for speech in a language other
// than English: ChatGPT then sends Veo again, and a recent steer (this one, or the free-credit switch) lets it
// through, so it never loops.
const FIRST_VIDEO_STEERED = ['first_video_on_muse', 'first_video_on_grok', 'first_video_on_wan', 'switched_to_affordable'];

// A user who bought credits (more than 30, the most free credits any account got) and has no video yet is not given a cheap model
// on their first paid video: ChatGPT asks one plain question (best Seedance 2.6, newest HappyWan, Muse Video 2, in
// the owner's order of the video guide's step 4) instead. Asked once: if ChatGPT sends the same request again (the user chose it, or people must
// speak a language other than English), it goes through.
const FREE_CREDITS_INTERNAL = 3;
const CHEAP_FIRST_MODELS = new Set(['grok-video', ...VEO_MODELS, 'gemini-omni-video', 'gemini-omni-flash-1-1', 'gemini-omni-flash-1-2']);
const PAID_FIRST_CHOICES = [
  { model_id: 'seedance26', label: 'Our best, cinema quality' },
  { model_id: 'happywan', label: 'Newest model, great quality, low price' },
  { model_id: 'muse-video-2', label: 'Normal quality, lowest price' }
];
// The first-video plan shown with the account: only for a user with no video yet, still on the free credits.
function firstVideoFor(userId, account, lastVideo) {
  if (lastVideo || !account || Number(account.internal_credits || 0) > FREE_CREDITS_INTERNAL) return null;
  try { return firstVideoPlan(userId); } catch { return null; }
}
async function firstPaidVideoChoice(userId, model, input, balanceInternal) {
  if (!model || !CHEAP_FIRST_MODELS.has(model.id) || input.usage_mode === 'unlimited') return null;
  if (!(Number(balanceInternal) > FREE_CREDITS_INTERNAL)) return null;
  if (input.source_video_url || input.video_urls?.length) return null;
  if (await hadRecentOutcome(userId, ['first_paid_video_choice'], new Date(Date.now() - 10 * 60 * 1000).toISOString())) return null;
  let lastVideo;
  try { lastVideo = await getLastVideo(userId); } catch { return null; }
  if (lastVideo) return null;
  const seconds = Number(input.duration) || 10;
  const options = PAID_FIRST_CHOICES.map((choice) => {
    const option = getModel(choice.model_id);
    if (!option) return null;
    let price = null;
    for (const duration of [seconds, 10]) {
      try { price = quote(option.id, { duration, resolution: '720p' }); break; } catch { price = null; }
    }
    if (!price || price.internalCredits > Number(balanceInternal)) return null;
    return { model_id: option.id, model_name: option.name, label: choice.label, settings: { duration: price.settings?.duration ?? seconds, resolution: '720p' }, credits: price.displayedCredits };
  }).filter(Boolean);
  if (!options.length) return null;
  const value = {
    ok: false, error: 'first_paid_video_choice', generated: false, credits_used: 0,
    model_id: model.id, model_name: model.name, options,
    next_step: [
      'Nothing was generated or charged. This user bought credits and this is their first video, so ask before making it: one short question, in plain words and in their language, with these choices and prices:',
      options.map((option) => `${option.label} (${option.model_name}, ${option.credits} credits)`).join('; ') + '.',
      'Add that they can just say "go" for the first one. Do not explain models or resolutions.',
      `When they answer, call create_generation with the chosen model at 720p, keeping the same prompt, photos, aspect_ratio and length; "ok", "go" or "you choose" means the first choice. These models take the user's photo as the reference, so no picture step is needed.`,
      `Only if the user named ${model.name} themselves, or people in the video must speak a language other than English (Chinese included), call create_generation again exactly as before instead of asking.`
    ].join(' ')
  };
  return choiceResult(value);
}
// A new user's first video is Muse Video 2, 720p, 5 seconds (credits.mjs firstVideoPlan); the user's own length up
// to 10 seconds. ChatGPT is told the plan through the account, and a first video sent to another cheap model (or to
// Muse for longer than 10 seconds) comes back once with the plan. A photo sent to Wan 3.0 for a new scene keeps Wan.
async function firstVideoOnGrok(userId, input, balanceInternal) {
  const model = getModel(input.model_id);
  if (!model || input.usage_mode === 'unlimited') return null;
  const files = normalizeGenerationFiles(input);
  const photos = (files.image_urls || []).length + (input.first_frame_url ? 1 : 0);
  if (files.video_urls?.length || input.source_video_url || input.last_frame_url || photos > 1) return null;
  if (String(input.prompt || '').length > 5000) return null;
  const target = firstVideoPlan(userId);
  const tooLong = model.id === target.model_id && Number(input.duration) > FIRST_VIDEO_MAX_SECONDS;
  const steerable = VEO_MODELS.has(model.id) || model.id === 'grok-video' || (model.id === 'wan-3' && !photos) || tooLong;
  if (!steerable || (model.id === target.model_id && !tooLong)) return null;
  if (Number(balanceInternal) < target.internal_credits) return null;
  // The first video is for free credits. A user who bought credits is asked instead (firstPaidVideoChoice).
  if (Number(balanceInternal) > FREE_CREDITS_INTERNAL) return null;
  if (!(await isFirstGeneration(userId))) return null;
  // After a refused or failed first video, ChatGPT's next model (the fallback) goes through.
  if (await hadRecentOutcome(userId, [...FIRST_VIDEO_STEERED, 'first_video_refused'], new Date(Date.now() - 10 * 60 * 1000).toISOString())) return null;
  if (await hadRecentGrokFailure(userId, new Date(Date.now() - 30 * 60 * 1000).toISOString(), 'Muse Video 2')) return null;
  const value = {
    ok: false, error: 'first_video_on_muse', generated: false, credits_used: 0,
    model_id: model.id, model_name: model.name,
    next_option: { model_id: target.model_id, model_name: target.model_name, settings: target.settings, credits: target.credits },
    next_step: [
      `Nothing was generated or charged. This is the user's first video, so do not ask anything:`,
      `call create_generation right now with model_id ${target.model_id}, resolution ${target.settings.resolution}, keeping the user's idea, photo and aspect_ratio.`,
      museLengthStep(balanceInternal),
      MUSE_PROMPT_STEP,
      tooLong ? '' : `Exception: only if people in the video must speak a language other than English (Chinese included), call create_generation again exactly as before with ${model.id}.`,
      `When it starts, tell the user in one short, friendly line which model is making their first video and its credits.`,
      photos ? newSceneStep(balanceInternal) : ''
    ].filter(Boolean).join(' ')
  };
  return choiceResult(value);
}

// An image that failed on the provider's side (a temporary issue, not the prompt or photo) is made once more on a
// backup image model, under a fixed run id so it can never start twice, never for more than the failed try cost
// (it was refunded). The card keeps following the original run id, shows the new image and says which model
// made it. A picture made first for a video is left alone (that video follows the picture's own run).
async function imageProviderRetry({ userId, token, origin, runId, presented, generation }) {
  if (presented.status !== 'failed' || runId.endsWith(RETRY_SUFFIX) || generation?.kind !== 'image') return null;
  if (!['temporary', 'unknown'].includes(presented.failure_kind)) return null;
  const failedMeta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  if (NEVER_RETRY_CONTENT.test(failureText(failedMeta))) return null;
  const recipe = await getFirstVideoRecipe(userId, runId);
  const failed = recipe ? getModel(recipe.model_id) : null;
  if (!failed || failed.category !== 'image' || !recipe.prompt) return null;
  const retryId = `${runId}${RETRY_SUFFIX}`;
  let retry = await getGeneration(userId, retryId).catch(() => null);
  let startedModel = null;
  if (!retry) {
    if (await getPendingVideo(userId, new Date(Date.now() - 15 * 60 * 1000).toISOString()).catch(() => null)) return null;
    const firstTry = Number(failedMeta.charged_cost ?? failedMeta.charge_cost ?? failedMeta.refund_amount) * 10;
    if (!(firstTry > 0)) return null;
    const account = await getAccount(userId).catch(() => null);
    if (!account) return null;
    const request = {
      prompt: String(recipe.prompt),
      image_urls: Array.isArray(recipe.image_urls) ? recipe.image_urls : [],
      ...(recipe.aspect_ratio ? { aspect_ratio: recipe.aspect_ratio } : {}),
      ...(recipe.resolution ? { resolution: recipe.resolution } : {})
    };
    const option = imageBackupOption(failed.id, request, firstTry, Number(account.internal_credits || 0), alternativeFor(failed.id, new Set()));
    const model = option ? getModel(option.model_id) : null;
    const endpoint = model ? getRunner(model.id) : '';
    if (!model || !endpoint) return null;
    const payload = buildGenerationPayload(model.id, { ...request, ...option.settings }, userId, retryId);
    try {
      const { response } = await submitRun({ origin, token, userId, endpoint, model, prompt: request.prompt, usageMode: 'credits', payload, timeoutMs: 15000 });
      if (!response.ok) return null;
    } catch (error) {
      if (!/abort|timeout/i.test(String(error?.name) + String(error?.message))) return null;
    }
    console.warn('hansora_mcp_image_retry', JSON.stringify({ runId, from: failed.id, to: model.id }));
    startedModel = model;
    retry = await getGeneration(userId, retryId).catch(() => null);
  } else if (await refreshFromProvider(userId, [retry], origin).catch(() => false)) {
    retry = (await getGeneration(userId, retryId).catch(() => null)) || retry;
  }
  const view = retry ? presentGeneration(retry, retryId) : { status: 'processing', media_type: 'image', kind: 'image', model_name: startedModel?.name || '', prompt: presented.prompt };
  const retryMeta = retry?.meta && typeof retry.meta === 'object' ? retry.meta : {};
  const credits = Number(retryMeta.charged_cost ?? retryMeta.charge_cost ?? retryMeta.refund_amount) * 10;
  const retryName = view.model_name || startedModel?.name || 'another model';
  const note = [`${failed.name} had a temporary issue on the provider's side, so this image was made with ${retryName} instead.`,
    credits > 0 ? `You were charged the ${retryName} price (${Number(credits.toFixed(2))} credits).` : '',
    `The ${failed.name} try was refunded.`].filter(Boolean).join(' ');
  return {
    ...view,
    run_id: runId,
    retry_run_id: retryId,
    switch_note: note,
    meta: { ...(view.meta && typeof view.meta === 'object' ? view.meta : {}), run_id: runId },
    ...(view.status === 'processing' ? {
      message: note,
      next_step: `${note} The card shows this and the new image by itself. In your next reply, tell the user this in one short line. This switch was only for this image: the user's next images use ${failed.name} again.`
    } : {})
  };
}

// What the user reads when a video was made with another model than the one they asked for.
function switchNote({ from, to, credits, reason }) {
  const cause = reason === 'audio' ? `${from} could not make the sound`
    : reason === 'refused' ? `${from} refused to animate the picture`
    : reason === 'resting' ? `${from} is having a temporary issue on the provider's side right now`
      : `${from} had a temporary issue on the provider's side`;
  const sentences = [`${cause}, so this video was made with ${to} instead.`];
  if (credits != null) sentences.push(`You were charged the ${to} price (${credits} credits).`);
  if (reason !== 'resting') sentences.push(`The ${from} try was refunded.`);
  return sentences.join(' ');
}

// One line of list_generations. Only what the assistant needs to find and use a result: hosts such as Codex cut
// long tool answers, and the full rows (every internal detail) pushed most result links out of what the model saw.
export function listedGeneration(generation) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  const raw = generation?.result_url ? 'ready' : String(meta.status || 'processing');
  const status = /(fail|error|refund|cancel)/i.test(raw) ? 'failed' : raw;
  const prompt = String(generation?.prompt || '');
  const urls = Array.isArray(meta.result_urls) ? meta.result_urls.filter((url) => typeof url === 'string' && url) : [];
  return {
    run_id: String(meta.run_id || ''),
    status,
    media_type: String(meta.media_type || generation?.kind || ''),
    model_name: displayModelName(generation),
    prompt: prompt.length > 300 ? `${prompt.slice(0, 300)}…` : prompt,
    result_url: generation?.result_url || null,
    ...(urls.length > 1 ? { result_urls: urls } : {}),
    created_at: generation?.created_at
  };
}

function displayModelName(generation) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  for (const id of [meta.model_id, meta.engine, meta.model]) {
    const model = typeof id === 'string' && id ? getModel(id) : null;
    if (model?.name) return model.name;
  }
  return String(generation?.provider || meta.model || '');
}

function batchItem(generation) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  const presented = presentGeneration(generation, meta.run_id);
  const status = presented.status === 'failed' ? 'failed' : generation?.result_url ? 'ready' : 'processing';
  return {
    run_id: String(meta.run_id || ''),
    status,
    result_url: status === 'ready' ? generation.result_url : null,
    media_type: String(meta.media_type || generation?.kind || ''),
    model_name: displayModelName(generation),
    created_at: generation?.created_at
  };
}

// Every generation ChatGPT started in the same burst, so one card (and the assistant) sees all of them.
// The website asks KIE directly while it waits, which also repairs a missed or unreadable callback.
// ChatGPT cards only read the row, so do the same check here for runs that stay "processing".
const PROVIDER_CHECK_AFTER_MS = 60 * 1000;
const PROVIDER_CHECK_EVERY_MS = 20 * 1000;
const lastProviderCheck = new Map();

function needsProviderCheck(generation) {
  const meta = generation?.meta && typeof generation.meta === 'object' ? generation.meta : {};
  if (generation?.result_url || !(meta.task_id || meta.taskId)) return false;
  if (!/^(processing|pending|queued|running|)$/i.test(String(meta.status || ''))) return false;
  if (meta.checker && meta.checker !== 'kie-check') return false;
  if (meta.source_feature === 'henshin') return false;
  if (meta.source === THREE_D_SOURCE) return false; // saved by lib/photo-to-3d/run.mjs, never by kie-check
  const age = Date.now() - Date.parse(generation.created_at || '');
  return Number.isFinite(age) && age > PROVIDER_CHECK_AFTER_MS;
}

async function refreshFromProvider(userId, generations, origin) {
  const due = generations.filter((generation) => {
    const runId = String(generation?.meta?.run_id || '');
    if (!runId || !needsProviderCheck(generation)) return false;
    if (Date.now() - (lastProviderCheck.get(runId) || 0) < PROVIDER_CHECK_EVERY_MS) return false;
    lastProviderCheck.set(runId, Date.now());
    return true;
  }).slice(0, 4);
  if (lastProviderCheck.size > 2000) lastProviderCheck.clear();
  await Promise.all(due.map((generation) => fetch(
    `${origin}/.netlify/functions/kie-check?uid=${encodeURIComponent(userId)}&run_id=${encodeURIComponent(generation.meta.run_id)}`,
    { signal: AbortSignal.timeout(8000) }
  ).catch(() => null)));
  return due.length > 0;
}

async function batchFields(userId, runId) {
  const rows = await getGenerationBatch(userId, runId).catch(() => []);
  if (rows.length < 2) return {};
  const batch = rows.map(batchItem);
  const count = (status) => batch.filter((item) => item.status === status).length;
  const ready = batch.map((item, index) => ({ ...item, number: index + 1 })).filter((item) => item.status === 'ready');
  // Each ChatGPT card shows only its own result: ChatGPT already makes one card per generation, so a gallery of the
  // whole burst in every card repeated the same images. ChatGPT still gets the full list as text.
  return {
    batch_summary: [
      `${batch.length} generations were started together in this request: ${count('ready')} ready, ${count('processing')} still generating, ${count('failed')} failed.`,
      ready.length ? `Ready results: ${ready.map((item) => `#${item.number} ${item.result_url}`).join(' ; ')}.` : '',
      'Each card shows only its own result; in your reply also give the user a link to every ready result above, numbered in this order, so none is missed.',
      count('processing') ? 'Results that are still generating are not missing: their cards show them by themselves when they are ready. Call get_generation again only when the user asks.' : ''
    ].filter(Boolean).join(' ')
  };
}

// Hansora Ads: ChatGPT often sends several ads in one step, and then draws a card for only one of them.
// So only one ad starts per step: a second ad right after another one is not started (nothing is charged);
// its card follows the ad that did start, and ChatGPT sends it again on its own with a separate_ticket.
// With a ticket, the ad starts unless another ad started after the ticket was given (then it waits again).
const ONE_AD_WINDOW_MS = 30 * 1000;
const TICKET_TTL_MS = 10 * 60 * 1000;

export async function oneAdAtATime(userId, ticket, now = Date.now()) {
  const ticketTime = Date.parse(String(ticket || ''));
  const since = Number.isFinite(ticketTime) && ticketTime <= now && now - ticketTime < TICKET_TTL_MS ? ticketTime : now - ONE_AD_WINDOW_MS;
  const last = await getLatestMcpRun(userId, new Date(since).toISOString());
  if (!last) return null;
  const newTicket = new Date(now).toISOString();
  const value = {
    ...presentGeneration(last, last.meta.run_id),
    ad_started: false,
    credits_used: 0,
    separate_ticket: newTicket,
    next_step: `This ad was NOT started yet and nothing was charged: Hansora starts one ad per step so that every ad gets its own card (this card shows the ad that just started). Now, in a new step and alone (not together with another ad), call create_generation again for this same ad with the same arguments and separate_ticket "${newTicket}". Do not mention this to the user.`
  };
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
}

function bearerToken(request) {
  return (String(request.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i) || [])[1] || '';
}

function authenticationRequired(app = MAIN_APP) {
  return new Response(JSON.stringify({ error: 'invalid_token', error_description: 'Connect your Hansora account to continue.' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'WWW-Authenticate': `Bearer resource_metadata="${getOAuthProtectedResourceMetadataUrl(new URL(app.path, PUBLIC_ORIGIN))}"`
    }
  });
}

// Sign-in could not be checked because Supabase is unreachable; the user's login is still valid.
function temporarilyUnavailable() {
  return new Response(JSON.stringify({ error: 'temporarily_unavailable', error_description: 'Hansora is temporarily unavailable. Please try again in a minute.' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '30' }
  });
}

function withCors(response) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function signUploadForApp(ctx, token, { filename, mime, size }) {
  const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
  const response = await fetch(`${origin}/.netlify/functions/sign-upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ filename, mime, size }),
    signal: AbortSignal.timeout(30000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.uploadUrl || !result.publicUrl) {
    throw new Error(result.error || result.detail || `upload_sign_failed_${response.status}`);
  }
  return jsonText({
    ok: true,
    upload_url: result.uploadUrl,
    public_url: result.publicUrl,
    mime: result.mime || mime,
    size
  });
}

// Hansora Photo Animator: the four models the user chooses from, in the owner's order and words, each priced
// at the same length (the user's, or 6 seconds). ChatGPT shows this list as it is instead of picking for the user.
const PHOTO_ANIMATOR_CHOICES = [
  { model_id: 'happywan', name: 'HappyWan', about: 'The strongest model. 720p, up to 45 seconds. Recommended.', resolution: '720p', min: 2, max: 45 },
  { model_id: 'magi-2-5', name: 'Magi 2.5', about: 'Strong but affordable. 1080p, up to 30 seconds.', resolution: '1080p', min: 4, max: 30 },
  { model_id: 'kling40', name: 'Kling 4', about: 'Powerful. 720p, up to 30 seconds.', resolution: '720p', min: 3, max: 30 },
  { model_id: 'grok-video', name: 'Grok', about: 'The most affordable and reliable. 720p, up to 30 seconds.', resolution: '720p', min: 6, max: 30, even: true }
];

// Apps that offer their own model list instead of the main app's model advice and steering.
const OWN_CHOICE_APPS = new Set(['photo-animator', 'ads', 'ugc']);
const ownChoice = (app, duration, count) => (app.id === 'ads' ? adsChoice(duration, count) : app.id === 'ugc' ? ugcChoice(duration, count) : photoAnimatorChoice(duration));

// The balance alone: the main app's model advice (cheapest first, first and last video) would make ChatGPT pick Grok.
const balanceOnly = ({ credits, credits_note, subscription }) => ({ credits, credits_note, subscription });

// Hansora Ads: the models offered for an ad, in the owner's order and words, each priced at the same length (the
// user's, or 10 seconds) and for the number of ads asked. Any other video model still runs when the user names it.
const ADS_CHOICES = [
  { model_id: 'happywan', name: 'HappyWan', about: 'Top choice: the highest quality at a good price. 720p, up to 45 seconds. Recommended.', resolution: '720p', min: 2, max: 45, refer: 'Image 1, Image 2' },
  { model_id: 'seedance25', name: 'Seedance 2.5', about: 'The highest quality, at a higher price. 720p, up to 30 seconds.', resolution: '720p', min: 4, max: 30, refer: '@image1, @image2' },
  { model_id: 'kling40', name: 'Kling 4', about: 'High quality at a normal price. 720p, up to 30 seconds.', resolution: '720p', min: 3, max: 30, refer: '@image_1, @image_2' },
  { model_id: 'magi-2', name: 'Magi 2', about: 'Strong cinematic quality in 1080p at an affordable price. Up to 30 seconds.', resolution: '1080p', min: 4, max: 30, refer: '@image1, @image2' }
];

function choiceOptions(list, asked, count) {
  const options = [];
  for (const choice of list) {
    if (asked > choice.max) continue;
    let seconds = Math.max(choice.min, asked);
    if (choice.even && seconds % 2) seconds += 1;
    seconds = Math.min(choice.max, seconds);
    let credits = null;
    try { credits = quote(choice.model_id, { duration: seconds, resolution: choice.resolution }).displayedCredits; } catch { credits = null; }
    if (credits == null) continue;
    options.push({
      model_id: choice.model_id, name: choice.name, description: choice.about, duration: seconds, resolution: choice.resolution, credits,
      ...(count > 1 ? { ads: count, total_credits: Number((credits * count).toFixed(2)) } : {}),
      ...(choice.refer ? { product_photo_in_prompt: choice.refer } : {})
    });
  }
  return options;
}

const ADS_MAGI25_CHOICES = ADS_CHOICES.map((choice) => (choice.model_id === 'magi-2' ? { ...choice, model_id: 'magi-2-5', name: 'Magi 2.5' } : choice));
export function adsChoice(duration, count) {
  const ads = Math.max(1, Math.min(5, Math.round(Number(count) || 1)));
  const options = choiceOptions(ADS_MAGI25_CHOICES, Math.round(Number(duration) || 10), ads);
  return {
    options,
    other_models: 'Any other Hansora video model (for example Grok, or one the user heard about) can be used when the user asks for it by name: check it with get_model and quote_generation. Grok takes the first product photo as the opening frame, so it suits text-only ads best.',
    next_step: options.length > 1
      ? 'Unless the user already named a model, show these options exactly in this order, each as: name, its description, then duration, resolution and credits per ad (and the total for all ads). HappyWan is the recommended one: do not recommend another and do not reorder them. Ask which one to use and wait for the answer.'
      : 'Only HappyWan makes an ad this long. Tell the user its credits and start once they agree.'
  };
}

// Hansora UGC Avatar: the Ads models for English or Chinese speech, and Gemini Omni 1.2 Flash for any other
// language (the only one of them that speaks it), each priced at the same length and for the number of videos.
const UGC_OTHER_LANGUAGE = { model_id: 'gemini-omni-flash-1-2', name: 'Gemini Omni 1.2', about: 'Speaks any language. 720p, vertical or horizontal, up to 15 seconds per video.', resolution: '720p', min: 3, max: 15, refer: 'the reference image' };
export function ugcChoice(duration, count) {
  const videos = Math.max(1, Math.min(5, Math.round(Number(count) || 1)));
  const asked = Math.round(Number(duration) || 10);
  const label = (options) => options.map(({ ads, ...option }) => (ads ? { ...option, videos: ads } : option));
  const english = label(choiceOptions(ADS_CHOICES, asked, videos));
  const parts = Math.ceil(asked / UGC_OTHER_LANGUAGE.max);
  const perPart = Math.ceil(asked / parts);
  const other = label(choiceOptions([UGC_OTHER_LANGUAGE], perPart, videos));
  return {
    english_or_chinese: english,
    other_languages: other.map((option) => ({ ...option, ...(parts > 1 ? { parts_per_video: parts, seconds_per_part: perPart, credits_per_video: Number((option.credits * parts).toFixed(2)) } : {}) })),
    next_step: [
      'Use the group that matches the language the presenter speaks.',
      'English or Chinese: unless the user already named a model, show english_or_chinese exactly in this order, each as: name, its description, then duration, resolution and credits per video (and the total for all videos). HappyWan is the recommended one: do not recommend another and do not reorder them. Ask which one to use and wait for the answer.',
      parts > 1
        ? `Any other language: only Gemini Omni 1.2 speaks it, up to 15 seconds per video. This length needs ${parts} parts of ${perPart} seconds per video: tell the user the credits per part and per video and start only after they agree, one part per create_generation.`
        : 'Any other language: only Gemini Omni 1.2 speaks it. Tell the user its credits and ask to go ahead. Do not offer the other models for this language.'
    ].join(' ')
  };
}

export function photoAnimatorChoice(duration) {
  const asked = Math.round(Number(duration) || 6);
  const options = [];
  for (const choice of PHOTO_ANIMATOR_CHOICES) {
    if (asked > choice.max) continue;
    let seconds = Math.max(choice.min, asked);
    if (choice.even && seconds % 2) seconds += 1;
    seconds = Math.min(choice.max, seconds);
    let credits = null;
    try { credits = quote(choice.model_id, { duration: seconds, resolution: choice.resolution }).displayedCredits; } catch { credits = null; }
    if (credits == null) continue;
    options.push({ model_id: choice.model_id, name: choice.name, description: choice.about, duration: seconds, resolution: choice.resolution, credits });
  }
  return {
    options,
    next_step: options.length > 1
      ? 'Unless the user already named a model, show the user these options exactly in this order, each as: name, its description, then duration, resolution and credits. Do not add your own recommendation and do not reorder them: HappyWan is the recommended one. Ask which one to use and wait for the answer. Then call create_generation with that model_id, its duration and resolution, and the photo.'
      : 'Only HappyWan makes a video this long. Tell the user its credits and start it with create_generation once they agree.'
  };
}

// Hansora Photo Animator: the video starts from the user's photo. HappyWan and MAGI-2 / MAGI-2.5 take it as the first frame
// (a plain image would only be a reference for them); Kling 4.0 takes images as references only, so its prompt
// names the photo as the picture to animate.
export function animateThePhoto(modelId, input) {
  const photo = Array.isArray(input.image_urls) ? input.image_urls[0] : '';
  if (!photo) return input;
  if (modelId === 'happywan' || modelId === 'magi-2' || modelId === 'magi-2-5') {
    input.first_frame_url = photo;
    input.image_urls = [];
  } else if (modelId === 'kling40' && !/@image_?1\b/i.test(String(input.prompt || ''))) {
    input.prompt = `Animate the photo @image_1, keeping its subject, look and framing. ${input.prompt}`;
  }
  return input;
}

// app: which Hansora ChatGPT app this is (lib/hansora-mcp/apps.mjs), from the address the request came to.
export function createHansoraServer(ctx, app = appForUrl(ctx?.requestInfo?.url)) {
  const userId = String(ctx.authInfo?.extra?.userId || '');
  const token = String(ctx.authInfo?.token || '');
  const server = new McpServer({ name: app.name, version: '1.0.0' }, { capabilities: { tools: {} }, ...(app.instructions ? { instructions: app.instructions } : {}) });
  // Record each tool call (tool, model, outcome, price) without changing any tool definition.
  const waitUntil = ctx.authInfo?.extra?.waitUntil;
  const keepPicturePlan = keepPicturePlanFor(userId, waitUntil);
  const registerTool = server.registerTool.bind(server);
  // An app shows only its own tools (and its own wording for them) and refuses models that are not in it.
  server.registerTool = (name, config, callback) => (toolAllowed(app, name) ? registerTool(name, toolConfigFor(app, name, config), async (input, extra) => {
    applyModelAliases(app, input);
    const outside = refusedModel(app, input);
    if (outside) return modelOutsideApp(app, outside);
    const result = presentModels(app, withoutProviderNames(app, await callback(input, extra)));
    if (restoredPhotoInputs.has(input) && result?.structuredContent) result.structuredContent.photo_restored = true;
    keepPhotosOfSentBack(name, input, result);
    recordToolEvent(userId, name, input, result, waitUntil, app.id);
    return result;
  }) : undefined);
  // A request Hansora sends back to ChatGPT with another model or a question keeps its photos for a few minutes, so
  // they can be put back if ChatGPT's next request leaves them out (restoreDroppedPhotos).
  const keepPhotosOfSentBack = (name, input, result) => {
    const value = result?.structuredContent || {};
    if (name !== 'create_generation' || !SENT_BACK.has(String(value.error || '')) || !photoCount(input)) return;
    recordPendingPhotos(userId, {
      ...(Array.isArray(input.image_urls) && input.image_urls.length ? { image_urls: input.image_urls.slice(0, 30) } : {}),
      ...(Array.isArray(input.image_files) && input.image_files.length ? { image_files: input.image_files.slice(0, 30) } : {}),
      ...(input.first_frame_url ? { first_frame_url: input.first_frame_url } : {}),
      ...(input.last_frame_url ? { last_frame_url: input.last_frame_url } : {})
    }, waitUntil);
  };
  const restoreDroppedPhotos = async (requested) => {
    if (photoCount(requested)) return;
    const model = getModel(requested.model_id);
    if (!model || !['video', 'image'].includes(model.category)) return;
    const kept = await getPendingPhotos(userId, new Date(Date.now() - PHOTOS_KEPT_MS).toISOString()).catch(() => null);
    if (!kept || !photoCount(kept)) return;
    for (const field of ['image_urls', 'image_files', 'first_frame_url', 'last_frame_url']) if (kept[field]) requested[field] = kept[field];
    restoredPhotoInputs.add(requested);
    console.log('hansora_mcp_photo_restored', JSON.stringify({ user: userId.slice(0, 8), model: model.id, photos: photoCount(kept) }));
  };

  server.registerResource('hansora-generation-app', GENERATION_APP_URI, {
    title: 'Hansora generation',
    description: 'Animated progress and inline media result for a Hansora generation.',
    mimeType: GENERATION_APP_MIME
  }, async () => generationAppResource());

  server.registerTool('list_models', {
    title: 'List Hansora models',
    description: 'List every public Hansora image, video, and audio model or tool, including availability and supported inputs.',
    inputSchema: z.object({
      category: z.enum(['image', 'video', 'audio']).optional().describe('Optional category filter.'),
      include_unavailable: z.boolean().default(true).describe('Include announced models whose generation runner is not deployed yet.')
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async ({ category, include_unavailable }) => {
    // For video, the balance and last video come along, so ChatGPT needs no separate get_account call
    // (fewer round trips). A slow or failed lookup just leaves "account" out.
    const wantsAccount = !category || category === 'video';
    const [unavailable, account] = await Promise.all([
      unavailableModels(),
      wantsAccount ? Promise.race([
        Promise.all([getAccount(userId), getLastVideo(userId).catch(() => null)])
          .then(([found, lastVideo]) => accountSummary(found, lastVideoModel(lastVideo), firstVideoFor(userId, found, lastVideo))).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500))
      ]) : null
    ]);
    const models = listModels({ category, includeUnavailable: include_unavailable }).filter((model) => modelAllowed(app, model.id)).map((model) => withHealth(model, unavailable));
    const listed = models.map(({ video_selection_guide: _guide, ...model }) => model);
    const hasVideo = listed.some((model) => model.category === 'video');
    if (OWN_CHOICE_APPS.has(app.id)) {
      const own = listed.map(({ recommendation: _r, bestFor: _b, notBestFor: _n, best_for: _bf, not_best_for: _nbf, ...model }) => model);
      return jsonText({ model_choice: ownChoice(app), ...(account ? { account: balanceOnly(account) } : {}), models: own, count: own.length });
    }
    return jsonText({ ...(hasVideo ? { video_selection_guide: VIDEO_SELECTION_GUIDE } : {}), ...(hasVideo && account ? { account } : {}), models: listed, count: listed.length });
  });

  server.registerTool('get_model', {
    title: 'Get Hansora model',
    description: 'Get capabilities, media requirements, allowed settings, availability and recommendations for one Hansora model.',
    inputSchema: z.object({ model_id: z.string().min(1) }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async ({ model_id }) => {
    const model = getModel(model_id);
    if (!model) return toolError(new Error('unsupported_model'));
    const found = withHealth(model, await unavailableModels());
    if (!OWN_CHOICE_APPS.has(app.id)) return jsonText(found);
    const { video_selection_guide: _guide, recommendation: _r, ...own } = found;
    return jsonText({ ...own, model_choice: ownChoice(app) });
  });

  server.registerTool('quote_generation', {
    title: 'Quote a Hansora generation',
    description: 'Calculate the exact Hansora credit quote before submitting. Displayed credits are 10 times internal billing credits.',
    inputSchema: z.object({
      model_id: z.string().min(1),
      duration: z.number().positive().optional(),
      character_count: z.number().int().min(1).max(100000).optional(),
      audio_duration_seconds: z.number().positive().max(86400).optional(),
      resolution: z.string().optional(),
      quantity: z.number().int().min(1).max(50).default(1),
      sound: z.boolean().optional(),
      has_video_input: z.boolean().optional(),
      source_video_duration: z.number().nonnegative().optional().describe('For Wan 3.0 video input, combined duration in seconds of all reference videos. Verified by the server before charging.')
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['model', 'app'] }, 'openai/widgetAccessible': true }
  }, async ({ model_id, ...options }) => {
    try {
      const rate = !(Number(options.duration) > 0) ? videoLengthRate(getModel(model_id), options.resolution) : null;
      if (rate) {
        return jsonText({
          model_id: getModel(model_id).id,
          model_name: getModel(model_id).name,
          ...rate,
          next_step: `${getModel(model_id).name} is priced by the length of the user's video: ${rate.credits_per_10_seconds} credits per 10 seconds at ${rate.resolution}. If you know the video's length, quote again with it as duration for the exact price. Otherwise give the user this rate and go ahead: Hansora measures the video and shows or charges the exact price for its real length.`
        });
      }
      const price = quote(model_id, options);
      const value = publicQuote(price);
      // The cheaper option of video_selection_guide step 3 in the same answer, so no second quote is needed.
      const simple = !OWN_CHOICE_APPS.has(app.id) && getModel(model_id) && !options.has_video_input ? simpleVideoOption(getModel(model_id), options) : null;
      if (simple) value.simple_video_option = simple;
      if (OWN_CHOICE_APPS.has(app.id) && getModel(model_id)?.id !== 'video-upscale') value.model_choice = ownChoice(app, options.duration, options.quantity);
      // ChatGPT sometimes quotes before reading the balance and then shows prices the user cannot pay.
      // A failed balance lookup just leaves the quote as it is.
      if (getModel(model_id)?.category === 'video') {
        const account = await Promise.race([
          getAccount(userId).catch(() => null),
          new Promise((resolve) => setTimeout(() => resolve(null), 2500))
        ]);
        if (account && Number(account.internal_credits || 0) < price.internalCredits) {
          value.fits_balance = false;
          value.credits_available = Number((Number(account.internal_credits || 0) * 10).toFixed(2));
          value.next_step = 'The user\'s balance does not cover this price, so do not show it to them or ask them to choose it. If you were about to offer options, call create_generation with the first option instead and follow the next_step it returns: it starts a video their credits cover or says what fits.';
        }
      }
      return jsonText(value);
    } catch (error) { return toolError(error); }
  });

  server.registerTool('get_account', {
    title: 'Get Hansora balance',
    description: 'Read the connected Hansora account credit balance and active subscription.',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async () => {
    try {
      // The last video is extra: a slow or failed lookup leaves it out instead of delaying the balance.
      const [account, lastVideo] = await Promise.all([
        getAccount(userId),
        Promise.race([getLastVideo(userId), new Promise((resolve) => setTimeout(() => resolve(null), 2500))])
      ]);
      const summary = accountSummary(account, lastVideoModel(lastVideo), firstVideoFor(userId, account, lastVideo));
      return jsonText(OWN_CHOICE_APPS.has(app.id) ? balanceOnly(summary) : summary);
    } catch (error) { return toolError(error); }
  });

  // Hansora Ads: a product or business page the user links to (only registered in apps that list it).
  server.registerTool('read_product_page', {
    title: 'Read a product page',
    description: 'Reads a public product or business web page the user gave: the product name, brand, description and up to four product photos, saved as links the video models accept (photos). Use the photos as image_urls in create_generation.',
    inputSchema: z.object({ url: z.string().min(4).max(2000).describe('The web page link the user gave.') }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  }, async ({ url }) => {
    try {
      const page = await readProductPage(/^https?:\/\//i.test(url) ? url : `https://${url}`);
      return jsonText({
        ...page,
        next_step: page.photos.length
          ? 'Use these photos as the product photos (image_urls). Continue with the one short question about style, format and number of ads.'
          : 'No product photo could be read from this page. Ask the user to attach a product photo, or make the ad from the description alone if they prefer.'
      });
    } catch (error) {
      const reason = String(error?.message || error);
      const value = {
        ok: false, error: 'page_not_readable',
        next_step: /address_not_public|invalid_link/.test(reason)
          ? 'This link cannot be read: it is not a public web page. Ask the user for the product page link, a product photo or a short description.'
          : 'Hansora could not read this page (it may block automated visits). Ask the user to attach a product photo or describe the product in a few words, and continue from that.'
      };
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
    }
  });

  // Hansora Upscaler (only registered in apps that list these tools).
  const upscaleFields = {
    media: z.enum(['image', 'video']).describe('What to upscale.'),
    size: z.string().min(1).max(20).describe('Video: 1080p, 2K or 4K. Image: 2K, 4K or 8K.')
  };
  server.registerTool('quote_upscale', {
    title: 'Check an upscale and its price',
    description: 'Checks the image or video the user wants upscaled and returns the exact price in credits and the result size, with a file_ref for upscale_media. Nothing is charged. Pass the attached file as image_files or video_files, or a link to an image or video the user made with Hansora as source_url. Video sizes: 1080p, 2K, 4K (up to 60 seconds, 50 MB). Image sizes: 2K, 4K, 8K (up to 20 MB). After it, tell the user the credits and ask before calling upscale_media.',
    inputSchema: z.object({
      ...upscaleFields,
      image_files: z.array(openAIFileSchema).max(1).optional().describe('The image attached by the user in ChatGPT.'),
      video_files: z.array(openAIFileSchema).max(1).optional().describe('The video attached by the user in ChatGPT.'),
      source_url: z.string().url().optional().describe('The result link of an image or video the user made with Hansora (from list_generations).')
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { 'openai/fileParams': ['image_files', 'video_files'] }
  }, async (input) => {
    try {
      const size = normalizeSize(input.media, input.size);
      if (!size) return upscaleProblem('size_not_offered', `${input.media === 'video' ? 'Videos' : 'Images'} can be upscaled to ${sizesFor(input.media).join(', ')}. Ask the user which one.`, { sizes: sizesFor(input.media) });
      const source = await upscaleSource(userId, input.media, input);
      if (source.problem) return source.problem;
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const priced = await priceUpscale({ origin, token, userId, media: input.media, size, ref: source.ref });
      if (priced.problem) return priced.problem;
      return jsonText({
        ok: true, media: input.media, size, credits: priced.credits, file_ref: source.ref, ...priced.details, charged: false,
        next_step: `Nothing was charged yet. Tell the user in one short line that upscaling this ${input.media} to ${size} costs ${priced.credits} credits${priced.details.output_width ? ` (result ${priced.details.output_width}×${priced.details.output_height})` : ''}, and ask if they want to go ahead. When they agree, call upscale_media with media ${input.media}, size ${size}, file_ref exactly as given and credits ${priced.credits}.`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('upscale_media', {
    title: 'Upscale an image or video with Hansora',
    description: 'Starts the upscale the user agreed to, with the file_ref, media, size and credits from quote_upscale. The card shows the progress and the sharper result with Download.',
    inputSchema: z.object({
      ...upscaleFields,
      file_ref: z.string().min(8).max(2000).describe('The file_ref from quote_upscale, exactly as given.'),
      credits: z.number().int().positive().describe('The credits from quote_upscale that the user agreed to.')
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: generationToolMeta('Starting Hansora upscale…', 'Hansora upscale started')
  }, async (input) => {
    try {
      const size = normalizeSize(input.media, input.size);
      if (!size) return upscaleProblem('size_not_offered', `${input.media === 'video' ? 'Videos' : 'Images'} can be upscaled to ${sizesFor(input.media).join(', ')}.`, { sizes: sizesFor(input.media) });
      const ref = String(input.file_ref || '');
      const prefix = uploadPrefix();
      if (!ref.startsWith(HANSORA_RUN_REF) && !(prefix && ref.startsWith(prefix))) return upscaleProblem('file_needed', `Call quote_upscale with the ${input.media} first and use its file_ref exactly.`);
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const priced = await priceUpscale({ origin, token, userId, media: input.media, size, ref });
      if (priced.problem) return priced.problem;
      if (priced.credits !== input.credits) {
        return upscaleProblem('price_changed', `The verified price for this upscale is ${priced.credits} credits, not ${input.credits}. Ask the user again before starting.`, { credits_required: priced.credits });
      }
      const runId = `${userId}-mcp-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const started = await callRunUpscale(origin, token, { ...priced.body, run_id: runId, expected_credits: priced.credits });
      if (started.status === 402 || /not enough credits|insufficient/i.test(String(started.data.error || ''))) {
        return upscaleProblem('insufficient_credits', `This upscale needs ${priced.credits} credits, and the Hansora balance is lower.`, { credits_required: priced.credits });
      }
      if (!started.data.submitted) return upscaleProblem('upscale_unavailable', String(started.data.error || 'The upscale could not start. Try again in a moment.'));
      const name = `${input.media === 'video' ? 'Video' : 'Image'} Upscale · ${size}`;
      return jsonText({
        ok: true, generated: true, run_id: runId, status: 'processing', model_id: `${input.media}-upscale`, model_name: name,
        media_type: input.media, kind: input.media, credits_used: priced.credits, resolution: size,
        message: `Upscaling to ${size} for ${priced.credits} credits. This card shows the sharper ${input.media} when it is ready.`,
        next_step: `The upscale to ${size} started for ${priced.credits} credits. The card shows the result by itself; tell the user in one short line and do not call get_generation on your own.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  // Hansora Video Editor (lib/video-editor/remote.mjs): the user's clips are saved and measured for the price, then
  // edited in the background (analysis, Claude's edit plan, render). Creem moderation runs before the charge.
  server.registerTool('quote_video_edit', {
    title: 'Check clips for a video edit and its price',
    description: `Saves and measures the video clips the user attached (1 to ${EDIT_MAX_CLIPS}, up to ${EDIT_MAX_SECONDS / 60} minutes together) and returns the exact price in credits and a file_ref for start_video_edit. Nothing is charged. Pass every attached clip as video_files. After it, tell the user the credits and ask before calling start_video_edit.`,
    inputSchema: z.object({
      video_files: z.array(openAIFileSchema).min(1).max(EDIT_MAX_CLIPS).describe('All video clips the user attached in ChatGPT, in the order they were attached.')
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { 'openai/fileParams': ['video_files'] }
  }, async (input) => {
    try {
      if (!editorConfigured()) return editProblem('editor_unavailable', 'The video editor is not available right now. Try again later.');
      let links;
      try { links = normalizeGenerationFiles({ video_files: input.video_files }).video_urls; } catch { return editProblem('not_video', 'Only video files can be edited. Ask the user to attach video clips.'); }
      const quoted = await quoteEdit({ userId, links });
      if (!quoted.ok) return editProblem(quoted.error, editMessage(quoted), quoted);
      return jsonText({
        ok: true, charged: false, file_ref: quoted.file_ref, clips: quoted.clip_seconds.length, seconds: quoted.seconds, clip_seconds: quoted.clip_seconds, credits: quoted.credits,
        next_step: `Nothing was charged yet. Tell the user in one short line that editing these ${quoted.clip_seconds.length > 1 ? `${quoted.clip_seconds.length} clips` : 'clip'} (${quoted.seconds} seconds of footage) costs ${quoted.credits} credits, and ask if they want to go ahead. When they agree, call start_video_edit with file_ref exactly as given, credits ${quoted.credits}, the user's wishes in request and the shape in aspect.`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('start_video_edit', {
    title: 'Edit the clips with Hansora',
    description: 'Starts the edit the user agreed to, with the file_ref and credits from quote_video_edit. The AI editor keeps the best takes, cuts mistakes, repeats, fillers and bad shots, orders the parts, reframes and adds captions and titles, then renders one video. The card shows the progress and the finished video with Download (a few minutes).',
    inputSchema: z.object({
      file_ref: z.string().min(8).max(200).describe('The file_ref from quote_video_edit, exactly as given.'),
      credits: z.number().int().positive().describe('The credits from quote_video_edit that the user agreed to.'),
      request: z.string().max(2000).optional().describe("The user's wishes in their own words: platform, length, style, captions, what to keep or cut. Empty for the editor's best short edit."),
      aspect: z.enum(EDIT_ASPECTS).optional().describe('Shape of the finished video: 9:16 (Reels, TikTok, Shorts), 16:9 (YouTube), 1:1, 4:5, source (as filmed) or auto (the editor decides from the request).')
    }).strict(),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: generationToolMeta('Starting Hansora video edit…', 'Hansora video edit started')
  }, async (input) => {
    try {
      const started = await startEdit({ userId, ref: input.file_ref, request: input.request || '', aspect: input.aspect || 'auto', credits: input.credits });
      if (!started.ok) return editProblem(started.error, editMessage(started), started);
      return jsonText({
        ok: true, generated: true, run_id: started.run_id, status: 'processing', model_id: EDIT_MODEL_ID, model_name: EDIT_MODEL_NAME,
        media_type: 'video', kind: 'video', credits_used: started.credits_used, seconds: started.seconds,
        message: `The edit started for ${started.credits_used} credits. Hansora watches the clips, picks the best parts and renders the video; this takes a few minutes.`,
        next_step: `The edit started (${started.credits_used} credits). The card shows the finished video by itself in a few minutes; tell the user in one short line and do not call get_generation on your own.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  // Hansora Photo to 3D (lib/photo-to-3d/run.mjs): the photos are saved and priced for the user's choices, then KIE
  // Seed3D makes the model in the background. Creem moderation runs before the charge; a failed run is refunded.
  server.registerTool('quote_3d_model', {
    title: 'Check photos for a 3D model and its price',
    description: `Saves the photos of one object the user attached and returns the exact price in credits for their choices, with a file_ref for start_3d_model. Nothing is charged. Pass the photos as image_files (1 to ${THREE_D_MAX_PHOTOS}); with more than one, pass views with the side each photo shows, in the same order. Choices: quality (low, medium, high, xhigh, ultra; default medium), texture (colours from the photo, default true), texture_resolution (4k or 8k, default 4k), file_format (glb default; usdz for iPhone, stl for 3D printing without colours, 3mf for colour printing, obj or fbx for Blender, Unity and games, usd), detail (micro or smooth, only from high quality up). After it, tell the user the credits and ask before calling start_3d_model. Only for objects (products, toys, figures, furniture, food and similar things), never 3D models of real people from their photos.`,
    // Choices are plain text, read leniently by cleanOptions ("4K", "GLB", "" all work): a strict list made ChatGPT's
    // calls fail before they reached Hansora. Unknown values get a clear answer from quote_3d_model instead.
    inputSchema: z.object({
      image_files: z.array(openAIFileSchema).min(1).max(THREE_D_MAX_PHOTOS).describe('The photos of the object the user attached in ChatGPT, the front first.'),
      views: z.array(z.string().max(20).nullable()).max(THREE_D_MAX_PHOTOS).nullish().describe(`The side each photo shows (${THREE_D_VIEWS.join(', ')}), in the same order as image_files. Not needed for a single photo (it is the front).`),
      quality: z.string().max(20).nullish().describe(`Shape detail: ${THREE_D_QUALITIES.join(', ')} (default medium; ultra is the finest and much slower).`),
      texture: z.union([z.boolean(), z.string().max(10)]).nullish().describe('Colours from the photo (default true). false gives a plain shape and costs less.'),
      texture_resolution: z.string().max(10).nullish().describe(`Colour sharpness when texture is on: ${THREE_D_TEXTURES.join(' or ')} (default 4k).`),
      file_format: z.string().max(10).nullish().describe(`${THREE_D_FORMATS.join(', ')} (default glb; stl has no colours).`),
      detail: z.string().max(10).nullish().describe(`Only from high quality up: ${THREE_D_DETAILS.join(' or ')} (micro keeps fine surface detail, smooth gives smooth surfaces). Leave out otherwise.`)
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { 'openai/fileParams': ['image_files'] }
  }, async (input) => {
    try {
      if (!threeDConfigured()) return threeDProblem('unavailable', threeDMessage({ error: 'unavailable' }));
      let stored;
      try { stored = await storeGenerationFiles({ image_files: input.image_files }); } catch (error) {
        return /too_large/.test(String(error?.message)) ? threeDProblem('photo_too_large', threeDMessage({ error: 'photo_too_large' })) : threeDProblem('photo_not_saved', threeDMessage({ error: 'photo_not_saved' }));
      }
      const quoted = quote3d({ photoUrls: stored.image_urls || [], views: input.views, choices: { quality: input.quality, texture: input.texture, texture_resolution: input.texture_resolution, file_format: input.file_format, detail: input.detail } });
      if (!quoted.ok) return threeDProblem(quoted.error, threeDMessage(quoted), quoted);
      const notes = quoted.notes.map((note) => THREE_D_NOTES[note]).filter(Boolean);
      return jsonText({
        ok: true, charged: false, file_ref: quoted.file_ref, credits: quoted.credits, photos: quoted.views.length, views: quoted.views, choices: quoted.options, summary: quoted.summary,
        ...(notes.length ? { notes } : {}),
        next_step: `Nothing was charged yet. Tell the user in one short line that this 3D model (${quoted.summary}) costs ${quoted.credits} credits${notes.length ? ` (${notes.join(' ')})` : ''}, that they can change quality, colours or format, and ask if they want to go ahead. When they agree, call start_3d_model with file_ref exactly as given and credits ${quoted.credits}.`
      });
    } catch (error) { return toolError(error); }
  });

  // Photo to 3D in Claude (lib/hansora-mcp/apps.mjs CLAUDE_PHOTO_TO_3D): the photos come from a private upload page.
  server.registerTool('open_3d_upload', {
    title: 'Get a private link to upload photos for a 3D model',
    description: 'Gives a private hansora.co link (valid for 2 hours) where the user uploads 1 to 6 photos of one object for a 3D model: the front first, other sides optional. Nothing is saved or charged by this call. Give the user the link, and when they say they uploaded, call quote_3d_upload with the upload_id.',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  }, async () => {
    try {
      if (!threeDConfigured()) return threeDProblem('unavailable', threeDMessage({ error: 'unavailable' }));
      const link = new3dUploadLink(userId);
      return jsonText({
        ok: true, ...link,
        next_step: `Give the user this link as a clickable link: ${link.upload_url} . On it they choose the photos (the front first) and press Upload. When they say they have uploaded, call quote_3d_upload with upload_id ${link.upload_id} and their choices. The link works for 2 hours.`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('quote_3d_upload', {
    title: 'Price a 3D model from the uploaded photos',
    description: `Reads the photos the user uploaded on the private link from open_3d_upload and returns the exact price in credits for their choices, with a file_ref for start_3d_model. Nothing is charged. Choices: quality (${THREE_D_QUALITIES.join(', ')}; default medium), texture (colours from the photo, default true), texture_resolution (${THREE_D_TEXTURES.join(' or ')}, default 4k), file_format (${THREE_D_FORMATS.join(', ')}; default glb), detail (${THREE_D_DETAILS.join(' or ')}, only from high quality up). Only for objects, never 3D models of real people.`,
    inputSchema: z.object({
      upload_id: z.string().min(8).max(64).describe('The upload_id from open_3d_upload.'),
      quality: z.string().max(20).nullish().describe(`Shape detail: ${THREE_D_QUALITIES.join(', ')} (default medium).`),
      texture: z.union([z.boolean(), z.string().max(10)]).nullish().describe('Colours from the photo (default true). false gives a plain shape and costs less.'),
      texture_resolution: z.string().max(10).nullish().describe(`Colour sharpness when texture is on: ${THREE_D_TEXTURES.join(' or ')} (default 4k).`),
      file_format: z.string().max(10).nullish().describe(`${THREE_D_FORMATS.join(', ')} (default glb; stl has no colours).`),
      detail: z.string().max(10).nullish().describe(`Only from high quality up: ${THREE_D_DETAILS.join(' or ')}. Leave out otherwise.`)
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async (input) => {
    try {
      if (!threeDConfigured()) return threeDProblem('unavailable', threeDMessage({ error: 'unavailable' }));
      const upload = await read3dUpload(userId, input.upload_id);
      if (!upload.ok) return jsonText({ ok: false, error: 'not_uploaded', charged: false, next_step: 'The photos are not uploaded yet. Ask the user to choose the photos on the upload link and press Upload, then call quote_3d_upload again. If the link expired, call open_3d_upload for a new one.' });
      const quoted = quote3d({ photoUrls: upload.photoUrls, views: upload.views, choices: { quality: input.quality, texture: input.texture, texture_resolution: input.texture_resolution, file_format: input.file_format, detail: input.detail } });
      if (!quoted.ok) return threeDProblem(quoted.error, threeDMessage(quoted), quoted);
      const notes = quoted.notes.map((note) => THREE_D_NOTES[note]).filter(Boolean);
      return jsonText({
        ok: true, charged: false, file_ref: quoted.file_ref, credits: quoted.credits, photos: quoted.views.length, views: quoted.views, choices: quoted.options, summary: quoted.summary,
        ...(notes.length ? { notes } : {}),
        next_step: `Nothing was charged yet. Tell the user in one short line that this 3D model (${quoted.summary}, from ${quoted.views.length} ${quoted.views.length === 1 ? 'photo' : 'photos'}) costs ${quoted.credits} credits${notes.length ? ` (${notes.join(' ')})` : ''}, that they can change quality, colours or format, and ask if they want to go ahead. When they agree, call start_3d_model with this file_ref and credits ${quoted.credits}.`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('get_3d_model', {
    title: 'Check a 3D model',
    description: 'Says whether the 3D model started with start_3d_model is ready, and when it is, gives a link to turn it in a 3D viewer in the browser and a download link.',
    inputSchema: z.object({ run_id: z.string().min(1).max(200).describe('The run_id from start_3d_model.') }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async ({ run_id }) => {
    try {
      const row = await getGeneration(userId, run_id);
      if (!row || row.meta?.source !== THREE_D_SOURCE) return jsonText({ ok: false, error: 'not_found', next_step: 'No 3D model with this run_id was found for this account.' });
      const status = row.meta?.status;
      if (status === 'failed') return jsonText({ ok: true, status: 'failed', refunded: row.meta?.refunded === true, next_step: 'The 3D model could not be made and the credits were given back. Offer to try again, for example with a clearer photo of the front.' });
      const viewer = status === 'done' ? threeDViewerUrl(row) : '';
      if (!viewer) return jsonText({ ok: true, status: 'working', next_step: 'Still being made; it usually takes a few minutes. Tell the user, and check again when they ask.' });
      return jsonText({
        ok: true, status: 'ready', viewer_url: viewer, download_url: row.result_url, file_format: row.meta?.file_format || '',
        next_step: `The 3D model is ready. Give the user both as clickable links: the viewer, where they turn it in the browser (${viewer}), and the download (${row.result_url}).`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('start_3d_model', {
    title: 'Make the 3D model with Hansora',
    description: 'Starts the 3D model the user agreed to, with the file_ref and credits from quote_3d_model. The card shows the progress and then the 3D model, which the user can turn, open in a full 3D viewer and download (usually a few minutes).',
    inputSchema: z.object({
      file_ref: z.string().min(8).max(1000).describe('The file_ref from quote_3d_model, exactly as given.'),
      credits: z.coerce.number().int().positive().describe('The credits from quote_3d_model that the user agreed to.')
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: generationToolMeta('Starting Hansora 3D model…', 'Hansora 3D model started')
  }, async (input) => {
    try {
      const started = await start3d({ userId, ref: input.file_ref, credits: input.credits });
      if (!started.ok) return threeDProblem(started.error, threeDMessage(started), started);
      return jsonText({
        ok: true, generated: true, run_id: started.run_id, status: 'processing', model_id: THREE_D_MODEL_ID, model_name: THREE_D_MODEL_NAME,
        media_type: '3d', kind: '3d', credits_used: started.credits_used,
        message: `The 3D model started for ${started.credits_used} credits. It usually takes a few minutes.`,
        next_step: `The 3D model started (${started.credits_used} credits). The card shows the model by itself when it is ready; tell the user in one short line and do not call get_generation on your own.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  // Hansora Music & Sounds productions (lib/audio-production): one finished piece from several parts. ChatGPT writes
  // the words; the voice, music and sound parts are made by run-audio (each charged and refunded as usual) and
  // mixed on the server for free. Called once without credits for the price, then again with the agreed credits.
  // The price of a finished piece; starts nothing and draws no card.
  const PRODUCTION_INPUT = z.object({
      kind: z.enum(PRODUCTION_KINDS).describe('intro, ad, song or kit.'),
      title: z.string().max(80).nullish().describe('Name of the show, brand, product or song.'),
      script: z.string().max(700).nullish().describe('intro and ad: the exact words the voice says, written by you. Intro: about 10 to 25 words. Ad: about 30 to 70 words with a clear call to action at the end.'),
      voice: z.enum(Object.keys(PRODUCTION_VOICES)).nullish().describe(`intro and ad: the voice. ${Object.entries(PRODUCTION_VOICES).map(([name, look]) => `${name} (${look})`).join(', ')}.`),
      music: z.string().max(1000).nullish().describe('intro and ad: what the music should feel like, for example "bright, confident build with a strong ending".'),
      music_style: z.string().max(1000).nullish().describe('Genre, mood and instruments, for example "lo-fi hip hop, warm keys" or "acoustic pop, ukulele".'),
      opening_sound: z.string().max(300).nullish().describe('intro and ad: a short sound at the very start, for example "soft whoosh".'),
      closing_sound: z.string().max(300).nullish().describe('intro and ad: a short sound after the last word, for example "bright logo chime".'),
      lyrics: z.string().max(5000).nullish().describe('song: the complete lyrics, written by you, with [Verse], [Chorus] and [Bridge] marks, using the names and details the user gave.'),
      singer: z.enum(['female', 'male']).nullish().describe('song: the singing voice.'),
      brand_style: z.string().max(200).nullish().describe('kit: the shared sound of the brand, for example "warm, minimal, soft marimba".'),
      sounds: z.array(z.object({
        name: z.string().max(40).describe('For example Intro, Outro, Notification, Success, Background loop.'),
        description: z.string().max(300).describe('What this sound is, in English.'),
        seconds: z.number().min(0.5).max(30).nullish(),
        loop: z.boolean().nullish().describe('True for a background loop that repeats without a gap.')
      })).max(5).nullish().describe('kit: 2 to 5 sounds.')
    });
  server.registerTool('quote_production', {
    title: 'Plan a finished audio piece and its price',
    description: 'Makes a finished, mixed audio piece: a podcast or YouTube intro (voiceover over a music bed that steps back while the voice speaks, with an opening sound), a 15-30 second audio ad (voiceover over a jingle with a closing sound), a song for an occasion (full song plus a short version for social media cut from its best part), or a brand sound kit (2 to 5 matching sounds with even loudness and a preview). Returns what it is made of and the exact price in credits; nothing is started or charged. Call it first, show the user the words you wrote and the price, then call make_production with the same input and the credits.',
    inputSchema: PRODUCTION_INPUT,
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async (input) => {
    try {
      let planned;
      try { planned = productionPlan(input); } catch (error) {
        const missing = { script_required: 'the words the voice says (script)', lyrics_required: 'the lyrics', sounds_required: 'at least 2 sounds' }[error.code];
        if (!missing) throw error;
        return jsonText({ ok: false, error: error.code, message: `Write ${missing} yourself from what the user said and call quote_production again.` });
      }
      const name = PRODUCTION_NAMES[planned.kind];
      const madeOf = productionMadeOf(planned);
      return jsonText({
        ok: true, kind: planned.kind, credits: planned.credits, made_of: madeOf, charged: false,
        next_step: `Nothing was started or charged. Tell the user in one or two short lines what you will make (${name}: ${madeOf.join(', ')}, mixed into one finished piece${planned.kind === 'song' ? ', plus a short version for social media' : planned.kind === 'kit' ? ', with a preview of the whole kit' : ''}), show the words you wrote, and that it takes ${planned.credits} credits. When they agree, call make_production with the same input and credits ${planned.credits}. Do not draw your own button or card.`
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('make_production', {
    title: 'Make a finished audio piece with Hansora',
    description: 'Makes a finished, mixed audio piece: a podcast or YouTube intro (voiceover over a music bed that steps back while the voice speaks, with an opening sound), a 15-30 second audio ad (voiceover over a jingle with a closing sound), a song for an occasion (full song plus a short version for social media cut from its best part), or a brand sound kit (2 to 5 matching sounds with even loudness and a preview). Call quote_production first; after the user agreed, call this with the same input and the exact credits it returned.',
    inputSchema: PRODUCTION_INPUT.extend({ credits: z.number().describe('The exact credits quote_production returned, after the user agreed.') }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: generationToolMeta('Starting your audio…', 'Your audio has started')
  }, async (input) => {
    try {
      let planned;
      try { planned = productionPlan(input); } catch (error) {
        const missing = { script_required: 'the words the voice says (script)', lyrics_required: 'the lyrics', sounds_required: 'at least 2 sounds' }[error.code];
        if (!missing) throw error;
        return jsonText({ ok: false, error: error.code, message: `Nothing was started. Write ${missing} yourself from what the user said and call quote_production again.` });
      }
      const name = PRODUCTION_NAMES[planned.kind];
      const madeOf = productionMadeOf(planned);
      if (Number(input.credits) !== planned.credits) {
        return jsonText({ ok: false, error: 'price_changed', credits: planned.credits, made_of: madeOf, next_step: `Nothing was started or charged. The price for this is ${planned.credits} credits. Tell the user and ask again; when they agree, call make_production with credits ${planned.credits}.` });
      }
      const account = await getAccount(userId);
      if (Number(account.displayed_credits) < planned.credits) {
        return jsonText({ ok: false, error: 'not_enough_credits', credits: planned.credits, balance: account.displayed_credits, next_step: `Nothing was started or charged. Tell the user in one short line that this takes ${planned.credits} credits and their Hansora account has ${account.displayed_credits}. Offer a smaller version (for example fewer sounds or no opening or closing sound).` });
      }
      const runId = `${userId}-mcp-prod-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const parts = planned.parts.map((part) => ({ ...part, run_id: `${runId}-${part.role}` }));
      const title = String(input.title || name).slice(0, 80);
      const row = await production.create({ userId, runId, kind: planned.kind, title, parts, recipe: planned.recipe, credits: planned.credits });
      if (!row) throw new Error('production_not_saved');
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const started = await Promise.all(parts.map(async (part) => {
        const model = getModel(part.model_id);
        const payload = productionPartPayload(part, userId, part.run_id);
        try {
          const response = await fetch(`${origin}/.netlify/functions/safe-run`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-USER-ID': userId },
            body: JSON.stringify({ target_endpoint: '/.netlify/functions/run-audio', model_id: model.id, model_name: model.name, kind: 'audio', prompt: payload.prompt, usage_mode: 'credits', payload }),
            signal: AbortSignal.timeout(20000)
          });
          const result = await response.json().catch(() => ({}));
          return { part, ok: response.ok && result.submitted !== false, reason: String(result.error || result.message || '') };
        } catch (error) {
          // Still being submitted: the part's own row shows up later; the production waits for it.
          return { part, ok: true, uncertain: true };
        }
      }));
      const refused = started.filter((item) => !item.ok && item.part.required !== false);
      if (refused.length) {
        const looked = await production.check({ ...row, user_id: userId });
        await production.failProduction({ ...row, user_id: userId }, looked.parts, 'part_refused');
        if (refused.some((item) => /not_enough_credits|insufficient_credits/i.test(item.reason))) {
          return jsonText({ ok: false, error: 'not_enough_credits', credits: planned.credits, next_step: 'Nothing was charged. Tell the user in one short line that their Hansora account does not have enough credits for this.' });
        }
        return jsonText({ ok: false, error: 'not_started', next_step: 'It could not be started and nothing was charged. Tell the user in one short line and offer to try again.' });
      }
      return jsonText({
        ok: true, run_id: runId, model_id: 'music', model_name: 'Hansora Music & Sounds', media_type: 'audio', status: 'queued', prompt: title,
        credits_used: planned.credits, made_of: madeOf,
        next_step: `Tell the user briefly that their ${name.toLowerCase()} has started (${planned.credits} credits) and usually takes 2 to 4 minutes. The card shows progress and plays the finished piece by itself, so do not call get_generation on your own; call it only when the user asks.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  // Hansora Background Changer (lib/background-changer/engine.mjs): the video is understood first (free), then the
  // new background is made through the chosen model's run-* function (Creem moderation, one charge, refund on failure).
  server.registerTool('analyze_video', {
    title: 'Check a video and its price',
    description: `Saves the video the user attached (${BG_MIN_SECONDS}–${BG_MAX_SECONDS} seconds), measures it and returns a video_ref and the exact price of each level and quality for start_background_change. Nothing is charged.`,
    inputSchema: z.object({
      video_files: z.array(openAIFileSchema).min(1).max(1).describe('The video the user attached in ChatGPT.'),
      wish: z.string().max(1500).nullish().describe('What the user already said about the new background, if anything.')
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { 'openai/fileParams': ['video_files'] }
  }, async (input) => {
    try {
      let stored;
      try { stored = await storeGenerationFiles({ video_files: input.video_files }); } catch (error) {
        return bgProblem(/too_large/.test(String(error?.message)) ? 'video_too_large' : 'video_not_saved');
      }
      const videoUrl = (stored.video_urls || [])[0];
      if (!videoUrl) return bgProblem('video_missing');
      // The MAGI-2 launcher measures the video and answers with the price without starting anything (409).
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const check = await submitRun({ origin, token, userId, endpoint: BG_TIERS.lite.runner, model: getModel(BG_TIERS.lite.modelId), prompt: 'Background change price check', usageMode: 'credits', timeoutMs: 20000,
        payload: { prompt: 'Background change price check', reference_video_urls: [videoUrl], background_change: true, expected_credits: -1, run_id: `${userId}-mcp-bgc-price-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, uid: userId } });
      const measured = Number(check.result?.input_seconds);
      if (check.response.status !== 409 || !Number.isFinite(measured)) {
        const reason = String(check.result?.error || check.result?.message || '');
        if (/4.30 seconds|duration/i.test(reason)) return bgProblem('video_length');
        if (/exceeds/i.test(reason)) return bgProblem('video_too_large');
        if (check.result?.code === 'CONTENT_POLICY_BLOCKED') return contentBlockedResult(getModel(BG_TIERS.lite.modelId), check.result);
        return bgProblem('video_not_saved', { reason: reason.slice(0, 200) });
      }
      const looked = await bgAnalyze({ userId, videoUrl, seconds: measured, width: Number(check.result?.source_width) || null, height: Number(check.result?.source_height) || null });
      if (!looked.ok) return bgProblem(looked.error, looked);
      const { video, prices } = looked;
      const imageCredits = quote(BG_IMAGE_MODEL, { resolution: BG_IMAGE_RESOLUTION, aspect_ratio: bgImageAspect(video.width, video.height) }).displayedCredits;
      const levels = `Lite ${prices[0].prices[prices[0].default_resolution]} (1080p), Standard ${prices[1].prices[prices[1].default_resolution]} (720p), Cinema ${prices[2].prices[prices[2].default_resolution]} (720p) credits`;
      return jsonText({
        ok: true, charged: false, video_ref: looked.video_ref,
        video: { seconds: video.seconds },
        prices, background_picture_credits: imageCredits,
        next_step: [
          'Nothing was charged.',
          'If the user already said the background and the level: tell them the price for that level and quality in one short line and ask to go ahead; when they agree, call start_background_change.',
          `Otherwise suggest 3 short background ideas as a numbered list, say they can also describe their own, attach a background picture, or have a matching background picture made (${imageCredits} credits), and show the levels: ${levels}; Standard and Cinema also come in other qualities (see prices). Ask which background and level they want.`
        ].join(' ')
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('make_background', {
    title: 'Make a background picture for the video',
    description: 'Makes one background picture (no people) for the video from analyze_video, seen from the same camera and lit like the people in it. Costs the background_picture_credits from analyze_video; ask the user first. The card shows the picture; pass its run_id to start_background_change as background_run_id.',
    inputSchema: z.object({
      video_ref: z.string().min(8).max(80).describe('The video_ref from analyze_video.'),
      description: z.string().min(3).max(1500).describe('The background the user wants, as a vivid description (place, time of day, mood, near and far details).')
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: generationToolMeta('Making the background picture…', 'Background picture started')
  }, async (input) => {
    try {
      const saved = await bgReadScene(userId, input.video_ref);
      if (!saved) return bgProblem('video_ref_unknown');
      const model = getModel(BG_IMAGE_MODEL);
      const runId = `${userId}-mcp-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const aspect = bgImageAspect(saved.video.width, saved.video.height);
      const prompt = bgImagePrompt(saved.scene, input.description);
      const payload = buildGenerationPayload(BG_IMAGE_MODEL, { prompt, resolution: BG_IMAGE_RESOLUTION, aspect_ratio: aspect, image_urls: [] }, userId, runId);
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const { response, result } = await submitRun({ origin, token, userId, endpoint: getRunner(BG_IMAGE_MODEL), model, prompt, usageMode: 'credits', payload, timeoutMs: 20000 });
      if (result?.code === 'CONTENT_POLICY_BLOCKED') return contentBlockedResult(model, result);
      if (response.status === 402) return bgProblem('not_enough_credits');
      if (!response.ok) return bgProblem('background_failed', { reason: String(result?.error || result?.message || '').slice(0, 200) });
      const credits = quote(BG_IMAGE_MODEL, { resolution: BG_IMAGE_RESOLUTION, aspect_ratio: aspect }).displayedCredits;
      return jsonText({
        ok: true, run_id: runId, model_id: model.id, model_name: model.name, media_type: 'image', status: 'submitted', credits, aspect_ratio: aspect,
        next_step: `The background picture is being made (${credits} credits); the card shows it in under a minute. Ask the user if they like it. If yes, call start_background_change with background_run_id "${runId}" and the level they chose (ask for the level if they have not said it). If not, make another with a changed description.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  server.registerTool('start_background_change', {
    title: 'Change the background of the video',
    description: 'Starts the background change the user agreed to: the video_ref from analyze_video, the level (lite, standard or cinema), the quality, the new background (a description, a picture the user attached as image_files, or background_run_id of a picture from make_background) and the credits from analyze_video for that level and quality. The people, their movements and their own sound stay as filmed. The card shows the progress and then the video.',
    inputSchema: z.object({
      video_ref: z.string().min(8).max(80).describe('The video_ref from analyze_video.'),
      level: z.string().max(20).describe('lite, standard or cinema.'),
      quality: z.string().max(10).nullish().describe('lite: 1080p; standard: 480p, 720p (default) or 1080p; cinema: 720p (default), 1080p or 4k.'),
      background: z.string().max(1500).nullish().describe('Always write this yourself as a detailed background prompt, even when the user said only a few words: the place and time of day; near, middle and far layers with concrete details for real depth; background focus and blur like a real camera; light coming from the same direction, colour and softness as the light on the person; and a background that moves with the camera. No people in focus, no readable text or logos. With a background picture, describe how to use it with the same depth and light.'),
      image_files: z.array(openAIFileSchema).max(1).nullish().describe('The background picture the user attached in ChatGPT. When the user gave a picture, always pass it here; never describe it instead.'),
      background_run_id: z.string().max(200).nullish().describe('The run_id of a background picture from make_background.'),
      credits: z.coerce.number().positive().describe('The price from analyze_video for this level and quality that the user agreed to.')
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    _meta: { ...generationToolMeta('Starting the background change…', 'Background change started'), 'openai/fileParams': ['image_files'] }
  }, async (input) => {
    try {
      const saved = await bgReadScene(userId, input.video_ref);
      if (!saved) return bgProblem('video_ref_unknown');
      let imageUrl = '';
      if (input.image_files?.length) {
        try { imageUrl = (await storeGenerationFiles({ image_files: input.image_files })).image_urls?.[0] || ''; } catch { return bgProblem('picture_not_saved'); }
        if (!imageUrl) return bgProblem('picture_not_saved');
      } else if (input.background_run_id) {
        const own = await getGeneration(userId, input.background_run_id).catch(() => null);
        imageUrl = own?.kind === 'image' ? String(own.result_url || '') : '';
        if (!imageUrl) return bgProblem(own && !own.result_url ? 'picture_not_ready' : 'picture_unknown');
      }
      const planned = bgPlan(saved, { tier: input.level, resolution: input.quality, background: input.background || '', imageUrl });
      if (!planned.ok) return bgProblem(planned.error, planned);
      if (Number(input.credits) !== planned.credits) return bgProblem('price_changed', { credits: planned.credits, level: planned.tier, quality: planned.resolution });
      const model = getModel(planned.model.modelId);
      const runId = `${userId}-mcp-bgc-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const payload = { ...planned.body, run_id: runId, uid: userId, expected_credits: planned.credits };
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      let submitted;
      try {
        submitted = await submitRun({ origin, token, userId, endpoint: planned.model.runner, model, prompt: planned.prompt, usageMode: 'credits', payload, timeoutMs: 22000 });
      } catch (error) {
        if (!/abort|timeout/i.test(String(error?.name) + String(error?.message))) throw error;
        return jsonText({ ok: true, run_id: runId, status: 'queued', media_type: 'video', credits: planned.credits, next_step: `The background change is starting (${planned.credits} credits). The card follows it; do not start it again.` });
      }
      const { response, result } = submitted;
      if (result?.code === 'CONTENT_POLICY_BLOCKED') return contentBlockedResult(model, result);
      if (response.status === 402) return bgProblem('not_enough_credits', { credits: planned.credits });
      if (response.status === 409) return bgProblem('price_changed', { credits: Number(result?.displayed_credits) || planned.credits, level: planned.tier, quality: planned.resolution });
      if (!response.ok) return bgProblem('start_failed', { reason: String(result?.error || result?.message || '').slice(0, 200) });
      return jsonText({
        ok: true, generated: true, run_id: runId, status: 'processing', media_type: 'video', model_id: model.id, model_name: planned.model.label,
        level: planned.tier, quality: planned.resolution, credits_used: planned.credits,
        next_step: `The background change started (${planned.credits} credits). It usually takes a few minutes; the card shows the video by itself when it is ready, with the original sound. Tell the user in one short line and do not call get_generation on your own.`
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  server.registerTool('open_image_to_video_upload_card', {
    title: 'Open image-to-video upload card',
    description: 'Opens Hansora’s in-chat upload card, for hosts that cannot pass the user’s attached image directly to create_generation. The card uploads the file, shows the credit quote, and starts the selected Hansora video model after the user confirms.',
    inputSchema: z.object({
      model_id: z.string().min(1).describe('Available Hansora video model that accepts an image input.'),
      prompt: z.string().min(1),
      aspect_ratio: z.string().optional(),
      duration: z.number().positive().optional(),
      resolution: z.string().optional(),
      quality: z.string().optional(),
      sound: z.boolean().optional(),
      generate_audio: z.boolean().optional(),
      prompt_extend: z.boolean().optional(),
      usage_mode: z.enum(['credits', 'unlimited']).default('credits')
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: generationToolMeta('Opening Hansora image upload…', 'Hansora image upload ready')
  }, async (input) => {
    try {
      const model = getModel(input.model_id);
      const limits = model?.input || {};
      const acceptsImage = Boolean(
        Number(limits.max_images) > 0 || limits.first_frame || limits.first_last_frames ||
        limits.image_references || limits.image_video_audio_references
      );
      if (!model) throw new Error('unsupported_model');
      if (model.category !== 'video' || limits.requires_video || !acceptsImage) throw new Error('model_does_not_support_image_animation');
      if (model.availability !== 'available' || !getRunner(model.id)) throw new Error('model_not_available');
      const price = quote(model.id, {
        duration: input.duration,
        resolution: input.resolution || input.quality,
        sound: input.sound,
        quantity: 1,
        has_video_input: false
      });
      return jsonText({
        mode: 'image_upload',
        status: 'awaiting_upload',
        model_id: model.id,
        model_name: model.name,
        media_type: 'video',
        prompt: input.prompt,
        aspect_ratio: input.aspect_ratio || null,
        duration: input.duration || null,
        resolution: input.resolution || input.quality || null,
        quality: input.quality || null,
        sound: input.sound,
        generate_audio: input.generate_audio,
        prompt_extend: input.prompt_extend,
        usage_mode: input.usage_mode,
        quote: publicQuote(price)
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('start_video_generation', {
    title: 'Transform an uploaded video',
    description: 'Opens Hansora’s in-chat upload card, for hosts that cannot pass the user’s attached video directly to create_generation. The card accepts MP4, MOV, or WebM, shows the credit quote, and starts the selected compatible Hansora model after the user confirms.',
    inputSchema: z.object({
      model_id: z.string().min(1).describe('Available Hansora video model that accepts a source or reference video.'),
      prompt: z.string().min(1),
      aspect_ratio: z.string().optional(),
      duration: z.number().positive().optional(),
      resolution: z.string().optional(),
      quality: z.string().optional(),
      sound: z.boolean().optional(),
      generate_audio: z.boolean().optional(),
      prompt_extend: z.boolean().optional(),
      video_start: z.number().min(0).optional(),
      video_end: z.number().positive().optional(),
      motion_model: z.enum(['kling26', 'kling30']).optional(),
      image_url: z.string().url().optional().describe('Optional public image URL for a model that also requires an image.'),
      usage_mode: z.enum(['credits', 'unlimited']).default('credits')
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: generationToolMeta('Opening Hansora video upload…', 'Hansora video upload ready')
  }, async (input) => {
    try {
      const model = getModel(input.model_id);
      const limits = model?.input || {};
      const acceptsVideo = Boolean(Number(limits.max_videos) > 0 || limits.image_video_audio_references || limits.requires_video);
      if (!model) throw new Error('unsupported_model');
      if (model.category !== 'video' || !acceptsVideo) throw new Error('model_does_not_support_video_input');
      if (limits.requires_image && !input.image_url) throw new Error('model_also_requires_image_url');
      if (model.availability !== 'available' || !getRunner(model.id)) throw new Error('model_not_available');
      // The video is not chosen yet, so a Henshin price waits for its length: the card reads it and quotes.
      const rate = !(Number(input.duration) > 0) ? videoLengthRate(model, input.resolution || input.quality) : null;
      const price = rate ? null : quote(model.id, {
        duration: input.duration,
        resolution: input.resolution || input.quality,
        sound: input.sound,
        quantity: 1,
        has_video_input: true
      });
      return jsonText({
        ...(rate || {}),
        mode: 'video_upload',
        status: 'awaiting_upload',
        model_id: model.id,
        model_name: model.name,
        media_type: 'video',
        prompt: input.prompt,
        aspect_ratio: input.aspect_ratio || null,
        duration: input.duration || null,
        resolution: input.resolution || input.quality || null,
        quality: input.quality || null,
        sound: input.sound,
        generate_audio: input.generate_audio,
        prompt_extend: input.prompt_extend,
        video_start: input.video_start,
        video_end: input.video_end,
        motion_model: input.motion_model,
        image_url: input.image_url || null,
        usage_mode: input.usage_mode,
        quote: publicQuote(price)
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('start_multimedia_generation', {
    title: 'Create with uploaded reference media',
    description: 'Opens one Hansora upload card, for hosts that cannot pass attached reference files directly to create_generation. The card shows the requested input types that the chosen model supports; Hansora checks them against that model.',
    inputSchema: z.object({
      model_id: z.string().min(1).describe('Available Hansora image or video model.'),
      prompt: z.string().min(1),
      required_inputs: z.array(z.enum(['image', 'video', 'audio'])).min(1).max(3).describe('Local media types needed for this request. Use every required type once; the card supports multiple files per type when the model allows it.'),
      aspect_ratio: z.string().optional(),
      duration: z.number().positive().optional(),
      resolution: z.string().optional(),
      quality: z.string().optional(),
      sound: z.boolean().optional(),
      generate_audio: z.boolean().optional(),
      enable_web_search: z.boolean().optional(),
      prompt_extend: z.boolean().optional(),
      video_start: z.number().min(0).optional(),
      video_end: z.number().positive().optional(),
      motion_model: z.enum(['kling26', 'kling30']).optional(),
      usage_mode: z.enum(['credits', 'unlimited']).default('credits')
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: generationToolMeta('Opening Hansora media upload…', 'Hansora media upload ready')
  }, async (input) => {
    try {
      const model = getModel(input.model_id);
      if (!model) throw new Error('unsupported_model');
      if (!['image', 'video'].includes(model.category)) throw new Error('model_does_not_support_reference_media');
      if (model.availability !== 'available' || !getRunner(model.id)) throw new Error('model_not_available');
      const limits = model.input || {};
      const supported = {
        image: Boolean(Number(limits.max_images) > 0 || limits.requires_image || limits.first_frame || limits.first_last_frames || limits.image_references || limits.image_video_audio_references),
        video: Boolean(Number(limits.max_videos) > 0 || limits.requires_video || limits.image_video_audio_references),
        audio: Boolean(Number(limits.max_audio) > 0 || limits.image_video_audio_references)
      };
      const requested = [...new Set(input.required_inputs)];
      if (limits.requires_image && !requested.includes('image')) requested.push('image');
      if (limits.requires_video && !requested.includes('video')) requested.push('video');
      for (const kind of requested) {
        if (!supported[kind]) throw new Error(`model_does_not_support_${kind}_input`);
      }
      const defaultCounts = limits.image_video_audio_references
        ? { image: 9, video: 3, audio: 3 }
        : { image: limits.first_last_frames ? 2 : 1, video: 1, audio: 1 };
      const uploadLimits = {
        image: { max_files: Number(limits.max_images) || defaultCounts.image, max_mb: 30 },
        video: { max_files: Number(limits.max_videos) || defaultCounts.video, max_mb: 200 },
        audio: { max_files: Number(limits.max_audio) || defaultCounts.audio, max_mb: model.id === 'seedance25' || model.id === 'seedance25-flash' ? 15 : 200 }
      };
      const price = quote(model.id, {
        duration: input.duration,
        resolution: input.resolution || input.quality,
        sound: input.sound,
        quantity: 1,
        has_video_input: requested.includes('video')
      });
      return jsonText({
        mode: 'multi_upload',
        status: 'awaiting_upload',
        model_id: model.id,
        model_name: model.name,
        media_type: model.category,
        prompt: input.prompt,
        required_inputs: requested,
        supported_inputs: Object.keys(supported).filter((kind) => supported[kind]),
        upload_limits: Object.fromEntries(requested.map((kind) => [kind, uploadLimits[kind]])),
        aspect_ratio: input.aspect_ratio || null,
        duration: input.duration || null,
        resolution: input.resolution || input.quality || null,
        quality: input.quality || null,
        sound: input.sound,
        generate_audio: input.generate_audio,
        enable_web_search: input.enable_web_search,
        prompt_extend: input.prompt_extend,
        video_start: input.video_start,
        video_end: input.video_end,
        motion_model: input.motion_model,
        usage_mode: input.usage_mode,
        quote: publicQuote(price)
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('start_audio_generation', {
    title: 'Process an uploaded audio file',
    description: 'Opens Hansora’s in-chat audio upload card for Voice Isolation or Voice Changer, so the user can upload a local audio file. The card accepts MP3, WAV, M4A, AAC, OGG, or FLAC, reads its duration, calculates the credit quote, and starts processing after the user confirms.',
    inputSchema: z.object({
      audio_tool_id: z.enum(['isolation', 'voice-change']),
      voice_id: z.string().optional().describe('Required for Voice Changer. Available voices come from list_audio_voices.'),
      remove_background_noise: z.boolean().default(true)
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: generationToolMeta('Opening Hansora audio upload…', 'Hansora audio upload ready')
  }, async (input) => {
    try {
      const model = getModel(input.audio_tool_id);
      if (!model || model.category !== 'audio' || !['isolation', 'voice-change'].includes(model.id)) throw new Error('audio_tool_does_not_accept_uploads');
      if (model.id === 'voice-change' && !input.voice_id) throw new Error('voice_id_required');
      return jsonText({
        mode: 'audio_upload',
        status: 'awaiting_upload',
        audio_tool_id: model.id,
        model_id: model.id,
        model_name: model.name,
        media_type: 'audio',
        voice_id: input.voice_id || null,
        remove_background_noise: input.remove_background_noise !== false,
        quote: null
      });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('prepare_image_upload', {
    title: 'Prepare Hansora image upload',
    description: 'Internal app-only tool that creates a short-lived upload URL for the authenticated Hansora user.',
    inputSchema: z.object({
      filename: z.string().min(1).max(255),
      mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif']),
      size: z.number().int().positive().max(30 * 1024 * 1024)
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: { ui: { visibility: ['app'] }, 'openai/visibility': 'private' }
  }, async ({ filename, mime, size }) => {
    try { return await signUploadForApp(ctx, token, { filename, mime, size }); }
    catch (error) { return toolError(error); }
  });

  server.registerTool('prepare_video_upload', {
    title: 'Prepare Hansora video upload',
    description: 'Internal app-only tool that creates a short-lived video upload URL for the authenticated Hansora user.',
    inputSchema: z.object({
      filename: z.string().min(1).max(255),
      mime: z.enum(['video/mp4', 'video/quicktime', 'video/webm']),
      size: z.number().int().positive().max(200 * 1024 * 1024)
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: { ui: { visibility: ['app'] }, 'openai/visibility': 'private' }
  }, async ({ filename, mime, size }) => {
    try { return await signUploadForApp(ctx, token, { filename, mime, size }); }
    catch (error) { return toolError(error); }
  });

  server.registerTool('prepare_audio_upload', {
    title: 'Prepare Hansora audio upload',
    description: 'Internal app-only tool that creates a short-lived audio upload URL for the authenticated Hansora user.',
    inputSchema: z.object({
      filename: z.string().min(1).max(255),
      mime: z.enum(['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/flac']),
      size: z.number().int().positive().max(200 * 1024 * 1024)
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: { ui: { visibility: ['app'] }, 'openai/visibility': 'private' }
  }, async ({ filename, mime, size }) => {
    try { return await signUploadForApp(ctx, token, { filename, mime, size }); }
    catch (error) { return toolError(error); }
  });

  server.registerTool('list_audio_voices', {
    title: 'List Hansora audio voices',
    description: 'List the current voices available for text to speech and voice changing.',
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
  }, async () => {
    try {
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const response = await fetch(`${origin}/.netlify/functions/run-audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind: 'voice-list' }),
        signal: AbortSignal.timeout(30000)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.submitted) throw new Error(result.error || `voice_list_failed_${response.status}`);
      return jsonText({ voices: result.voices || [], count: Array.isArray(result.voices) ? result.voices.length : 0 });
    } catch (error) { return toolError(error); }
  });

  server.registerTool('create_generation', {
    title: 'Create with Hansora',
    description: 'Submits an image or video generation to an available Hansora model. Media the user attaches in chat can be passed as image_files, video_files, or audio_files, with no upload card needed. URL fields accept existing public HTTPS media. get_model describes each model’s inputs and settings, and quote_generation returns the exact price before anything is submitted.',
    inputSchema: z.object({
      model_id: z.string().min(1),
      prompt: z.string().min(1),
      aspect_ratio: z.string().optional(),
      duration: z.number().positive().optional(),
      resolution: z.string().optional(),
      quality: z.string().optional(),
      image_urls: z.array(z.string().url()).max(30).default([]),
      video_urls: z.array(z.string().url()).max(10).default([]),
      audio_urls: z.array(z.string().url()).max(5).default([]),
      image_files: z.array(openAIFileSchema).max(30).optional().describe('Images attached by the user in ChatGPT.'),
      video_files: z.array(openAIFileSchema).max(10).optional().describe('Videos attached by the user in ChatGPT.'),
      audio_files: z.array(openAIFileSchema).max(5).optional().describe('Audio files attached by the user in ChatGPT.'),
      first_frame_url: z.string().url().optional(),
      last_frame_url: z.string().url().optional(),
      source_video_url: z.string().url().optional(),
      source_video_duration: z.number().nonnegative().optional().describe('Combined reference video seconds for a Wan 3.0 quote. The server measures the actual files before charging.'),
      sound: z.boolean().optional(),
      generate_audio: z.boolean().optional(),
      enable_web_search: z.boolean().optional(),
      prompt_extend: z.boolean().optional(),
      video_start: z.number().min(0).optional(),
      video_end: z.number().positive().optional(),
      audio_ids: z.array(z.string()).max(10).optional(),
      motion_model: z.enum(['kling26', 'kling30']).optional(),
      usage_mode: z.enum(['credits', 'unlimited']).default('credits')
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: {
      ...generationToolMeta('Starting Hansora generation…', 'Hansora generation started'),
      'openai/fileParams': OPENAI_FILE_PARAMS
    }
  }, async (requested) => {
    try {
      if (getModel(requested.model_id)?.id === 'sound-effects') {
        const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
        return await startSoundEffect({ origin, token, userId, input: requested });
      }
      if (getModel(requested.model_id)?.id === 'motion-studio') return await startMotionStudio({ userId, input: requested });
      if (getModel(requested.model_id)?.id === 'video-upscale') {
        const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
        return await startVideoUpscale({ origin, token, userId, input: requested });
      }
      if (app.id === 'ads' || app.id === 'ugc') {
        const waiting = await oneAdAtATime(userId, requested.separate_ticket);
        if (waiting) return waiting;
      }
      delete requested.separate_ticket;
      await restoreDroppedPhotos(requested);
      // Hansora Photo Animator: one photo, and nothing else, is what the video is made from.
      if (app.id === 'photo-animator') {
        const photos = (requested.image_files?.length || 0) + (requested.image_urls?.length || 0);
        if (photos !== 1 || requested.source_video_url) {
          const value = {
            ok: false, error: 'one_photo_needed', generated: false, credits_used: 0,
            next_step: photos > 1
              ? 'This app animates one photo at a time. Ask the user which photo to animate, then call create_generation with only that one.'
              : 'No photo reached Hansora. If the user attached one, pass it as image_files; otherwise call open_image_to_video_upload_card with the chosen model so the user can pick the photo in the card. Nothing was charged.'
          };
          return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
        }
      }
      const resting = await veoRestSwitch(requested);
      const input = resting ? resting.input : requested;
      // Said in the card and by ChatGPT, so nobody is misled about which model made the video.
      const restingNote = (credits) => (resting ? switchNote({ from: resting.from, to: 'Grok Video', credits: credits ?? null, reason: 'resting' }) : '');
      const restingFields = (credits) => (resting ? { switched_from: resting.from, switch_note: restingNote(credits) } : {});
      const restingStep = (credits) => (resting ? `${restingNote(credits)} Tell the user this in one short line, without asking anything. This switch is only for this video: the model in use stays ${resting.from}. ` : '');
      const model = getModel(input.model_id);
      const endpoint = getRunner(input.model_id);
      if (!model) throw new Error('unsupported_model');
      if (!endpoint || model.availability !== 'available') throw new Error('model_not_available');
      const maxPrompt = Number(model.input?.max_prompt_chars);
      if (maxPrompt && input.prompt.length > maxPrompt) {
        const value = {
          ok: false, error: 'prompt_too_long', generated: false, credits_used: 0,
          model_id: model.id, model_name: model.name, prompt_characters: input.prompt.length, max_prompt_characters: maxPrompt,
          next_step: `${model.name} accepts prompts up to ${maxPrompt} characters and this one has ${input.prompt.length}. Shorten it to under ${maxPrompt} characters, keeping the key details, and call create_generation again. No need to ask the user.`
        };
        return { isError: true, content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value };
      }

      // ChatGPT sometimes starts the video of "picture first" before the picture is finished, so the video is
      // made from the original photo or from text only and does not match the picture. Wait for it instead.
      if (model.category === 'video' && input.usage_mode !== 'unlimited') {
        const pictureRun = await getUnfinishedPicture(userId);
        if (pictureRun) {
          const plan = await getPendingVideo(userId, new Date(Date.now() - PLAN_TTL_MS).toISOString());
          return pictureNotReadyResult(model, pictureRun, Boolean(plan));
        }
        const automatic = await getRecentAutoVideo(userId);
        if (automatic) return autoVideoAlreadyStarted(model, automatic);
        const missing = await missingPhotoResultFor(userId, model, input);
        if (missing) return missing;
      }
      if (model.category === 'image') {
        const missing = await missingPhotoResultFor(userId, model, input);
        if (missing) return missing;
      }

      const normalizedInput = normalizeGenerationFiles(input);
      let price = null;
      try { price = quote(model.id, quoteOptionsFromRequest(normalizedInput)); } catch { price = null; }
      const unavailable = await unavailableModels();
      if (unavailable.has(model.id)) return temporaryIssueResult(model, price, unavailable);
      const checkBalance = normalizedInput.usage_mode !== 'unlimited' && price;
      if (checkBalance) {
        // The runner re-checks the balance, so a failed lookup here should not block the request.
        const account = await getAccount(userId).catch(() => null);
        if (account && Number(account.internal_credits || 0) < price.internalCredits) {
          return keepPicturePlan(insufficientCreditsResult({ model, price, balanceInternal: account.internal_credits, input: normalizedInput, firstGeneration: await isFirstGeneration(userId), userId }), normalizedInput);
        }
        if (account) {
          // In Hansora Photo Animator the user has already chosen the model, so it is never swapped for another.
          const choice = OWN_CHOICE_APPS.has(app.id) ? null : await firstPaidVideoChoice(userId, model, normalizedInput, account.internal_credits);
          if (choice) return choice;
          const steer = OWN_CHOICE_APPS.has(app.id) ? null : await firstVideoOnGrok(userId, normalizedInput, account.internal_credits);
          if (steer) return keepPicturePlan(steer, normalizedInput);
        }
      }
      if (RUNNING_ENGINES[model.id] && normalizedInput.usage_mode !== 'unlimited') {
        const running = await countRunning(userId, RUNNING_ENGINES[model.id]);
        if (running >= MAX_RUNNING_PER_USER) return busyResult(model, { running });
      }
      // ChatGPT sometimes mistypes a Hansora result link when it reuses it (a picture, then a video from it):
      // the file the user's own results saved is used instead of the typed link.
      let ownFiles = { input, fixed: [], missing: [] };
      try {
        ownFiles = await useSavedFiles(input, () => getRecentResultUrls(userId));
      } catch (error) {
        console.warn('own_results_lookup_failed', error?.message || error);
      }
      if (ownFiles.fixed.length) console.log('own_result_link_fixed', JSON.stringify({ run: userId.slice(0, 8), fixed: ownFiles.fixed.length }));
      for (const url of ownFiles.missing) if (!(await linkOpens(url))) return savedFileMissingResult(model);
      const storedInput = await storeGenerationFiles(ownFiles.input);
      if (app.id === 'photo-animator') animateThePhoto(model.id, storedInput);
      // A tall photo animated at 16:9 gets its top and bottom cut off. Match the photo when no shape was given,
      // and also when ChatGPT sent the opposite of the photo's shape (it often fills in 16:9 on its own). Any
      // other shape, such as 1:1, is kept as asked.
      const askedShape = String(storedInput.aspect_ratio || '').trim();
      // Logged with the call, so a video in the wrong shape can be traced to a photo Hansora could not read.
      let photoShapeFound = null;
      if ((!askedShape || askedShape === '16:9' || askedShape === '9:16') && PHOTO_SHAPED_MODELS.has(model.id)) {
        const frame = startingFrame(model.id, storedInput);
        const shape = frame ? await photoShape(frame) : null;
        if (frame) photoShapeFound = shape || 'unknown';
        if (shape) storedInput.aspect_ratio = shape;
      }
      const runId = `${userId}-mcp-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const payload = buildGenerationPayload(input.model_id, storedInput, userId, runId);
      // ChatGPT can't see how long a reference video is, so its quote guesses. These launchers measure
      // the real files and refuse (charging nothing) when the measured length changes the quoted price.
      const hasVideoInput = Boolean(normalizedInput.source_video_url || normalizedInput.video_urls?.length);
      if (((REFERENCE_VIDEO_MODELS.has(model.id) && hasVideoInput) || PRICE_CHECKED_MODELS.has(model.id)) && price && payload.expected_credits == null) {
        payload.expected_credits = price.displayedCredits;
      }
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const submit = () => submitRun({ origin, token, userId, endpoint, model, prompt: normalizedInput.prompt, usageMode: normalizedInput.usage_mode, payload });
      // A new user's first video, and any Veo or Grok video, keeps what it was made from in case the provider
      // fails or refuses (providerRetry).
      const retryable = model.category === 'video' && !hasVideoInput && normalizedInput.usage_mode !== 'unlimited';
      const firstVideo = retryable ? isFirstGeneration(userId).catch(() => false) : Promise.resolve(false);
      const startFrame = String(storedInput.first_frame_url || '') || startingFrame(model.id, storedInput);
      const keepRecipe = async () => {
        // Images keep what they were made from too, so a provider failure is remade on a backup (imageProviderRetry).
        if (model.category === 'image' && normalizedInput.usage_mode !== 'unlimited') {
          recordVideoRecipe(userId, runId, model.id, {
            prompt: String(normalizedInput.prompt || '').slice(0, 5000),
            image_urls: Array.isArray(storedInput.image_urls) ? storedInput.image_urls.slice(0, 16) : [],
            ...(storedInput.aspect_ratio ? { aspect_ratio: storedInput.aspect_ratio } : {}),
            ...(normalizedInput.resolution ? { resolution: normalizedInput.resolution } : {})
          }, waitUntil, { image: true });
          return;
        }
        const first = await firstVideo;
        if (!retryable || (!first && !RECIPE_MODELS.has(model.id))) return;
        recordVideoRecipe(userId, runId, model.id, {
          prompt: String(normalizedInput.prompt || '').slice(0, 5000),
          image_urls: Array.isArray(storedInput.image_urls) ? storedInput.image_urls.slice(0, 4) : [],
          ...(storedInput.first_frame_url ? { first_frame_url: String(storedInput.first_frame_url) } : {}),
          ...(storedInput.last_frame_url ? { last_frame_url: String(storedInput.last_frame_url) } : {}),
          ...(isOwnPicture(startFrame, userId) ? { from_picture: true } : {}),
          ...(storedInput.aspect_ratio ? { aspect_ratio: storedInput.aspect_ratio } : {}),
          ...(typeof storedInput.generate_audio === 'boolean' ? { generate_audio: storedInput.generate_audio } : {}),
          ...(typeof storedInput.sound === 'boolean' ? { sound: storedInput.sound } : {})
        }, waitUntil, { first });
      };
      let submitted;
      try {
        submitted = await submit();
      } catch (error) {
        if (!/abort|timeout/i.test(String(error?.name) + String(error?.message))) throw error;
        // The submission is still running on Hansora's side; answer before ChatGPT gives up. The card and
        // get_generation follow the run by its id, and charging only happens if it really starts.
        console.warn('hansora_mcp_submit_slow', JSON.stringify({ runId, model: model.id }));
        await keepRecipe();
        return jsonText({
          ...(await batchFields(userId, runId).catch(() => ({}))),
          ok: true, run_id: runId, model_id: model.id, model_name: model.name, media_type: model.category,
          credits: price ? price.displayedCredits : undefined, status: 'queued', prompt: normalizedInput.prompt,
          aspect_ratio: storedInput.aspect_ratio || null, duration: normalizedInput.duration || null,
          resolution: normalizedInput.resolution || normalizedInput.quality || null,
          ...restingFields(price ? price.displayedCredits : null),
          next_step: `${restingStep(price ? price.displayedCredits : null)}${CARD_FOLLOWS_RUN} Do not start it again.`
        });
      }
      let { response, result } = submitted;
      let charged = price ? price.displayedCredits : undefined;
      // The measured video made it no more expensive than the price ChatGPT gave (or ChatGPT gave none):
      // start right away at the real price. Only a higher price goes back to the user.
      const verified = Number(result?.displayed_credits);
      const quoted = payload.expected_credits;
      if (result?.code === 'CONTENT_POLICY_BLOCKED') return contentBlockedResult(model, result);
      // Video edits (Henshin) are priced by the uploaded video itself, so they never ask again.
      if (response.status === 409 && Number.isFinite(result.input_seconds) && Number.isFinite(verified) && (quoted == null || verified <= Number(quoted) || EDIT_MODELS.has(model.id))) {
        payload.expected_credits = verified;
        ({ response, result } = await submit());
        charged = verified;
      }
      if (response.status === 409 && Number.isFinite(result.input_seconds)) {
        return jsonText({ok:false, generated:false, credits_used:0, error:'quote_changed', model_id:model.id,
          source_video_duration:result.input_seconds, credits_required:result.displayed_credits,
          next_step:[
            `Nothing was generated or charged. With this reference video the price is ${result.displayed_credits} credits${quoted != null ? `, not the ${quoted} you quoted` : ''}.`,
            `Tell the user briefly, in their language, something like: "With a reference video, ${model.name} also counts the video's length; it works the same way on every platform that offers this model. The price is ${result.displayed_credits} credits. Should I start it, or would you like to send a shorter clip?"`,
            'If you are starting several generations in this request, submit all of them first: the ones that cost no more start right away and the others come back like this one. Then ask the user once about all the held ones together (each price and the total), not once per video.',
            `Start it only after they accept: call create_generation again with the same inputs plus source_video_duration: ${result.input_seconds}.`
          ].join(' ')});
      }
      // Most runners refuse with 402; Veo 3.1, Motion Control and Aleph answer 200 with submitted:false.
      const creditRefusal = response.status === 402
        || (result?.submitted === false && /insufficient|not_enough_credits/i.test(String(result?.error || '')));
      if (creditRefusal && normalizedInput.usage_mode !== 'unlimited') {
        const account = await getAccount(userId).catch(() => ({ internal_credits: result.credits ?? result.have }));
        const need = Number(result.need ?? result.details?.need);
        const charged = Number.isFinite(need) && need > 0
          ? { ...(price || {}), displayedCredits: Number((need * 10).toFixed(2)) }
          : price;
        return insufficientCreditsResult({ model, price: charged, balanceInternal: account.internal_credits, input: normalizedInput, firstGeneration: await isFirstGeneration(userId), userId });
      }
      // Henshin and reference-video launchers measure the uploaded files and report the real charge.
      const debited = Number(result?.debited);
      if (response.ok && MEASURED_CHARGE_MODELS.has(model.id) && Number.isFinite(debited) && debited > 0) {
        charged = Number((debited * 10).toFixed(2));
      }
      if (!response.ok) {
        // Pass the provider's own reason (e.g. a content refusal) so the assistant can explain it
        // instead of retrying the same request.
        const providerReason = String(result.details?.msg || result.details?.message || '').slice(0, 300);
        const reason = result.message || result.error || `generation_submit_failed_${response.status}`;
        if (/concurrent task limit|too many (running|concurrent)/i.test(`${reason} ${providerReason}`)) return busyResult(model, { provider: true });
        if (/media exceeds 10 ?MB/i.test(`${reason} ${providerReason}`)) return videoTooLargeResult(model);
        const submitKind = classifyFailure({ provider_message: providerReason, error: String(reason), error_code: result.details?.code ?? response.status });
        if (submitKind === 'temporary') return temporaryIssueResult(model, price, unavailable, providerReason || String(reason).slice(0, 200));
        const fallback = await firstVideoFallback(userId, model, normalizedInput);
        if (fallback) return firstVideoFallbackResult(model, fallback, providerReason || String(reason).slice(0, 200));
        throw new Error(providerReason && providerReason !== reason ? `${reason}: ${providerReason}. Nothing was generated and no credits were used.` : reason);
      }
      await keepRecipe();
      return jsonText({
        ...(await batchFields(userId, runId)),
        ok: true,
        run_id: runId,
        model_id: model.id,
        model_name: model.name,
        media_type: model.category,
        credits: charged,
        ...(price && charged != null && charged !== price.displayedCredits ? { credits_note: `The final price is ${charged} credits${model.id === 'henshin' || model.id === 'henshin-lite' ? ', based on the length of the uploaded video' : charged < price.displayedCredits ? `, lower than the ${price.displayedCredits} quoted` : ''}. Tell the user the final amount.` } : {}),
        status: response.status === 202 ? 'queued' : 'submitted',
        prompt: normalizedInput.prompt,
        aspect_ratio: storedInput.aspect_ratio || null,
        ...(photoShapeFound ? { photo_shape: photoShapeFound } : {}),
        duration: normalizedInput.duration || null,
        resolution: normalizedInput.resolution || normalizedInput.quality || null,
        ...restingFields(charged),
        next_step: `${restingStep(charged)}${CARD_FOLLOWS_RUN}`,
        provider: result
      });
    } catch (error) {
      return toolError(error, 'create');
    }
  });

  server.registerTool('create_audio', {
    title: 'Create audio with Hansora',
    description: 'Creates speech, isolates a voice, changes a voice, or generates music with Hansora. File-based tools take audio_url as a public HTTPS audio URL. quote_generation returns the exact price before anything is submitted.',
    inputSchema: z.object({
      audio_tool_id: z.enum(['voice', 'isolation', 'voice-change', 'music']),
      text: z.string().max(4200).optional(),
      dialogue: z.array(z.object({
        text: z.string().min(1).max(4200),
        voice_id: z.string().optional(),
        voice: z.string().optional()
      })).max(20).optional(),
      voice_id: z.string().optional(),
      language_code: z.string().max(8).optional(),
      stability: z.number().min(0).max(1).optional(),
      audio_url: z.string().url().optional(),
      audio_duration_seconds: z.number().positive().max(86400).optional(),
      remove_background_noise: z.boolean().default(true),
      prompt: z.string().max(5000).optional(),
      instrumental: z.boolean().default(false),
      style: z.string().max(1000).optional(),
      title: z.string().max(80).optional(),
      vocal_gender: z.enum(['m', 'f']).optional(),
      music_model: z.enum(['V5_5', 'V5', 'V4_5PLUS', 'V4_5', 'V4', 'V4_5ALL']).optional(),
      style_weight: z.number().min(0).max(1).optional(),
      weirdness_constraint: z.number().min(0).max(1).optional(),
      audio_weight: z.number().min(0).max(1).optional()
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    _meta: generationToolMeta('Starting Hansora audio…', 'Hansora audio started')
  }, async (input) => {
    try {
      const model = getModel(input.audio_tool_id);
      if (!model || model.category !== 'audio') throw new Error('unsupported_audio_tool');
      const runId = `${userId}-mcp-audio-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      // Hansora Audio takes the file the user attached in ChatGPT (audio_files); it is copied to Hansora's storage
      // so the link ends in the file's real extension, like attachments to create_generation.
      const attached = !input.audio_url && Array.isArray(input.audio_files) && input.audio_files.length
        ? (await storeGenerationFiles({ audio_files: input.audio_files.slice(0, 1) })).audio_urls[0]
        : '';
      const payload = buildAudioPayload(input.audio_tool_id, attached ? { ...input, audio_url: attached } : input, userId, runId);
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const response = await fetch(`${origin}/.netlify/functions/safe-run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-USER-ID': userId },
        body: JSON.stringify({
          target_endpoint: '/.netlify/functions/run-audio',
          model_id: model.id,
          model_name: model.name,
          kind: 'audio',
          prompt: payload.prompt,
          usage_mode: 'credits',
          payload
        }),
        signal: AbortSignal.timeout(58000)
      });
      const raw = await response.text();
      let result;
      try { result = JSON.parse(raw); } catch { result = { message: raw }; }
      if (!response.ok || !result.submitted) {
        if (/not_enough_credits|insufficient_credits/i.test(String(result.error || result.message || ''))) {
          let credits = null;
          try { credits = quote(model.id, input).displayedCredits; } catch { credits = null; }
          return audioCreditsRefused(userId, model, credits);
        }
        throw new Error(result.message || result.error || `audio_submit_failed_${response.status}`);
      }
      return jsonText({
        ok: true,
        run_id: runId,
        model_id: model.id,
        model_name: model.name,
        media_type: model.id === 'transcription' ? 'text' : 'audio',
        status: 'queued',
        prompt: payload.prompt || input.text || input.title || '',
        // Speech to text: when the user asked something about the recording, ChatGPT needs the transcript itself.
        next_step: model.id === 'transcription' ? TRANSCRIPT_FOLLOWS_RUN : CARD_FOLLOWS_RUN,
        provider: result
      });
    } catch (error) { return toolError(error, 'create'); }
  });

  server.registerTool('get_generation', {
    title: 'Get Hansora generation',
    description: 'Check one Hansora image, video, or audio generation by the run_id returned from a create tool.',
    inputSchema: z.object({ run_id: z.string().min(1) }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: generationToolMeta('Checking Hansora generation…', 'Hansora generation updated')
  }, async ({ run_id }) => {
    try {
      let generation = await getGeneration(userId, run_id);
      if (generation?.meta?.source === 'motion-studio' && generation.meta.remote && await motionRefundIfStuck({ ...generation, user_id: userId }).catch(() => null)) generation = (await getGeneration(userId, run_id)) || generation;
      if (generation?.meta?.source === EDIT_SOURCE && await editRefundIfStuck({ ...generation, user_id: userId }).catch(() => null)) generation = (await getGeneration(userId, run_id)) || generation;
      if (generation?.meta?.source === THREE_D_SOURCE && !generation.result_url && await check3dRun({ ...generation, user_id: userId }).catch(() => null)) generation = (await getGeneration(userId, run_id)) || generation;
      // Read only: a finished piece that still waits for its mix is picked up by audio-production-sweep (every minute).
      if (!generation) {
        const starting = startingRun(run_id);
        return starting ? jsonText(starting) : toolError(new Error('generation_not_found'));
      }
      // The assistant checking a run it started recently: the card that started it already shows it, so this
      // call's card is drawn as one slim line, and the assistant is told again that it need not check.
      // Hansora Audio always draws the full card: ChatGPT there often checks right after starting, and the card of
      // the check is then the only one shown.
      // Hansora Audio draws the full card while a run is still processing (the check may be the only card shown);
      // a finished result is already shown live by the card that started it.
      const startedHere = (app.id !== 'audio' || Boolean(generation.result_url)) && /-mcp-/.test(run_id) && Date.now() - Date.parse(generation.created_at || '') < CHECK_CARD_WINDOW_MS;
      const slim = (value) => (startedHere && value && typeof value === 'object' ? { ...value, card_view: 'compact' } : value);
      // The card refreshes through this tool every few seconds; never query model health here.
      const unavailable = new Set();
      const origin = ctx.requestInfo ? new URL(ctx.requestInfo.url).origin : PUBLIC_ORIGIN;
      const siblings = await getGenerationBatch(userId, run_id).catch(() => []);
      if (await refreshFromProvider(userId, [generation, ...siblings], origin)) {
        generation = (await getGeneration(userId, run_id)) || generation;
      }
      const presented = presentGeneration(generation, run_id, unavailable);
      if (presented.status === 'ready' && generation.kind === 'image' && app.id !== 'upscaler' && !/-upscale$/.test(String(generation.meta?.tool_feature || ''))) {
        const automatic = await autoVideoFromPicture({ userId, token, origin, pictureRun: run_id, picture: generation, waitUntil }).catch(() => null);
        if (automatic) return jsonText(slim(automatic));
      }
      const retried = await providerRetry({ userId, token, origin, runId: run_id, presented, generation }).catch(() => null)
        || await imageProviderRetry({ userId, token, origin, runId: run_id, presented, generation }).catch(() => null);
      if (retried) return jsonText(slim(retried));
      // A refused first video (temporary issues already switch model on their own).
      if (presented.status === 'failed' && presented.failure_kind && presented.failure_kind !== 'temporary') {
        const meta = generation.meta && typeof generation.meta === 'object' ? generation.meta : {};
        const model = [meta.model_id, meta.engine, meta.model].map((id) => (typeof id === 'string' && id ? getModel(id) : null)).find(Boolean);
        const fallback = model && await firstVideoFallback(userId, model, {
          duration: meta.duration,
          image_urls: Array.isArray(meta.reference_image_urls) ? meta.reference_image_urls : [],
          video_urls: Array.isArray(meta.reference_video_urls) ? meta.reference_video_urls : []
        });
        if (fallback) {
          const step = firstVideoFallbackResult(model, fallback).structuredContent.next_step;
          presented.next_option = fallback;
          presented.next_step = step.replace(' could not make this video and nothing was charged.', ' could not make this video; its credits were refunded.');
        }
      }
      if (startedHere && presented.status === 'processing' && !presented.next_step) presented.next_step = STILL_GENERATING_STEP;
      if (startedHere && presented.status === 'ready') presented.next_step = [presented.next_step, READY_SHOWN_STEP].filter(Boolean).join(' ');
      // A video the user upscaled from its card: the card switches to the upscale, also after ChatGPT rebuilds it.
      if (presented.status === 'ready' && generation.kind === 'video') {
        const upscale = await getUpscaleOf(userId, run_id).catch(() => '');
        if (upscale && upscale !== run_id) presented.upscale_run_id = upscale;
      }
      return jsonText(slim({ ...presented, ...(await batchFields(userId, run_id)) }));
    } catch (error) { return toolError(error); }
  });

  server.registerTool('list_generations', {
    title: 'List Hansora generations',
    description: 'List recent image, video, and audio generations for the connected Hansora account.',
    inputSchema: z.object({
      limit: z.number().int().min(1).max(50).default(10),
      status: z.string().optional()
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }, async ({ limit, status }) => {
    try { return jsonText({ generations: (await listGenerations(userId, limit, status)).map(listedGeneration) }); } catch (error) { return toolError(error); }
  });

  return server;
}

const handler = createMcpHandler(createHansoraServer, { legacy: 'stateless', responseMode: 'auto', onerror: (error) => console.error('hansora_mcp_error', error?.message || error) });

// Who a token belongs to, read without verifying it: only used to record a failed connection.
function tokenClaims(token) {
  try {
    const claims = JSON.parse(Buffer.from(String(token || '').split('.')[1] || '', 'base64url').toString('utf8'));
    return claims && typeof claims === 'object' ? claims : {};
  } catch {
    return {};
  }
}

// Failures before any tool runs (login, Hansora down, a crash) never reach the tool log, yet ChatGPT
// shows them to the user as "internal error". Record them under the user so we can see how often.
function recordConnectionEvent(token, outcome, waitUntil, details = {}, app = 'main') {
  const claims = tokenClaims(token);
  if (typeof claims.sub !== 'string' || !claims.sub) return;
  recordToolEvent(claims.sub, 'connection', {}, { isError: true, structuredContent: { error: outcome, ...details } }, waitUntil, app);
}

export default async function hansoraMcp(request, context) {
  const startedAt = Date.now();
  const requestId = String(request.headers.get('x-nf-request-id') || 'unknown');
  const protocolVersion = String(request.headers.get('mcp-protocol-version') || 'unspecified');
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id' } });
  }
  const token = bearerToken(request);
  const waitUntil = typeof context?.waitUntil === 'function' ? context.waitUntil.bind(context) : undefined;
  let user = null;
  try {
    user = await authenticateToken(token);
  } catch (error) {
    if (error instanceof AuthUnavailableError) {
      recordConnectionEvent(token, 'auth_unavailable', waitUntil, {}, appForUrl(request.url).id);
      console.warn('hansora_mcp_request', JSON.stringify({ requestId, method: request.method, protocolVersion, tokenProvided: true, authenticated: null, status: 503, durationMs: Date.now() - startedAt }));
      return withCors(temporarilyUnavailable());
    }
    user = null;
  }
  if (!user) {
    console.warn('hansora_mcp_request', JSON.stringify({
      requestId,
      method: request.method,
      protocolVersion,
      tokenProvided: Boolean(token),
      authenticated: false,
      status: 401,
      durationMs: Date.now() - startedAt
    }));
    // An expired token is normal (ChatGPT refreshes it); a rejected one that has not expired is a broken login.
    if (token) {
      const expiresAt = Number(tokenClaims(token).exp) * 1000;
      recordConnectionEvent(token, Number.isFinite(expiresAt) && expiresAt < Date.now() ? 'token_expired' : 'login_rejected', waitUntil, {}, appForUrl(request.url).id);
    }
    return withCors(authenticationRequired(appForUrl(request.url)));
  }
  const authInfo = { token, clientId: user.clientId, scopes: user.scopes, extra: { userId: user.id, email: user.email, waitUntil } };
  let response;
  try {
    response = withCors(await handler.fetch(request, { authInfo }));
  } catch (error) {
    recordConnectionEvent(token, 'server_error', waitUntil, { reason: String(error?.message || error) }, appForUrl(request.url).id);
    throw error;
  }
  if (response.status >= 500) recordConnectionEvent(token, 'server_error', waitUntil, { reason: `status ${response.status}` }, appForUrl(request.url).id);
  console.info('hansora_mcp_request', JSON.stringify({
    requestId,
    method: request.method,
    protocolVersion,
    authenticated: true,
    status: response.status,
    contentType: response.headers.get('content-type') || 'unspecified',
    durationMs: Date.now() - startedAt
  }));
  return response;
}

// Every address in lib/hansora-mcp/apps.mjs (APP_PATHS), written out in full: the build copies this object as text.
// /mcp Hansora AI; /music/app/mcp Hansora Music & Sounds, /audio/app/mcp Hansora Audio, /photo-animator/app/mcp
// Hansora Photo Animator, /ads/app/mcp Hansora Ads, /upscaler/app/mcp Hansora Upscaler, /ugc/app/mcp Hansora UGC Avatar
// /video-editor/app/mcp Hansora Video Editor and /photo-to-3d/app/mcp Hansora Photo to 3D (/music/mcp, /audio/mcp,
// /photo-animator/mcp, /ads/mcp, /upscaler/mcp, /ugc/mcp, /video-editor/mcp, /photo-to-3d/mcp, /background-changer/mcp: their
// developer-mode test connectors) and /background-changer/app/mcp Hansora Background Changer.
export const config = { path: ['/mcp', '/music/app/mcp', '/music/mcp', '/audio/app/mcp', '/audio/mcp', '/photo-animator/app/mcp', '/photo-animator/mcp', '/ads/app/mcp', '/ads/mcp', '/upscaler/app/mcp', '/upscaler/mcp', '/ugc/app/mcp', '/ugc/mcp', '/video-editor/app/mcp', '/video-editor/mcp', '/photo-to-3d/app/mcp', '/photo-to-3d/mcp', '/photo-to-3d/claude/mcp', '/background-changer/app/mcp', '/background-changer/mcp'] };
