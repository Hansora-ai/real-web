'use strict';
const crypto = require('node:crypto');
const { BASE, KEY, auth, db, json, validate, promptFor } = require('../henshin/common.cjs');
const { transition, callbackToken } = require('./billing.cjs');
const client = require('./client.cjs');
const { build, urls, FLASH_MODEL } = require('./request.cjs');
function generationId(uid, run) {
  const hash = crypto.createHash('sha256').update(`reapi:${uid}:${run}`).digest('hex');
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;
}
async function inspectReferences(videos, audio, version, uid) {
  if (!videos.length && !audio.length) return 0;
  const media = require('../henshin/server-media.cjs');
  const m25 = version === 'magi-2-5', magi = version === 'magi-2' || m25, happy = version === 'happywan', s26 = /^seedance-2-6/.test(version), muse = version === 'muse-video-2';
  const max = happy ? 45 : version === '2.5' || magi || s26 || muse ? 30 : 15;
  const wan = version === 'wan-3';
  let total = 0, audioTotal = 0;
  await media.withCore(async core => {
    for (const [type, list] of [['video', videos], ['audio', audio]]) {
      for (const [index, url] of list.entries()) {
        // Only our public object storage is fetched server-side (no redirects).
        core.FS.writeFile('reference', await media.readMedia(url, 10000, type === 'audio' ? 15 : muse ? 40 : wan ? 100 : m25 ? 50 : version === '2.5' || magi || happy || s26 ? 200 : 50));
        const report = media.probe(core, 'reference');
        const seconds = Number(report.format?.duration);
        if (!report.streams?.some(s => s.codec_type === type) || !Number.isFinite(seconds) || seconds <= 0 || seconds > max + .0001 || ((version === '2.5' || magi || happy || s26 || muse) && seconds < 2) || (wan && seconds < 1)) throw Error(`Invalid ${wan ? 'Wan 3.0' : magi ? (m25 ? 'MAGI-2.5' : 'MAGI-2') : happy ? 'HappyWan' : muse ? 'Muse Video 2' : 'Seedance'} ${type} duration.`);
        if (type === 'video') {
          media.assertHonestLength(core, 'reference', report, seconds);
          videos[index] = await media.normalizedURL(core, report, url, uid, muse ? 40 : wan ? 100 : m25 ? 50 : version === '2.5' || magi || happy || s26 ? 200 : 50);
        }
        if (type === 'video') total += seconds; else audioTotal += seconds;
        core.FS.unlink('reference');
      }
    }
  });
  if (total > max + .0001 || audioTotal > max + .0001) throw Error(`Reference videos and audio may each total at most ${max} seconds.`);
  return total;
}
// Models the Background Changer may run (the cheap, middle and top choices).
const BACKGROUND_MODELS = new Set(['magi-2', 'happywan', 'seedance-2-6']);
function responseFor(row, extra = {}) {
  const m = row.meta;
  return { ok: m.status !== 'failed', submitted: true, already_submitted: true, taskId: m.task_id, checker:m.checker || (m.source === 'reapi' ? 'reapi-check' : 'kie-check'), run_id: m.run_id, row_id: row.id, status: m.status, result_url: row.result_url, debited: m.charged_cost, refunded: !!m.refunded, ...extra };
}
function handler(version, henshin = false) {
 const wan = version === 'wan-3', m25 = version === 'magi-2-5', magi = version === 'magi-2' || m25, magiName = m25 ? 'MAGI-2.5' : 'MAGI-2', happy = version === 'happywan', muse = version === 'muse-video-2';
 // Seedance 2.6 and 2.6 Flash (seedance26-request.cjs): own request shape, price and names.
 const s26 = require('./seedance26-request.cjs').MODELS[version];
 const buildRequest = henshin ? henshinRequest : wan ? require('./wan-request.cjs').build : m25 ? require('./magi25-request.cjs').build : magi ? require('./magi-request.cjs').build : happy ? require('./happywan-request.cjs').build : muse ? require('./muse2-request.cjs').build : s26 ? require('./seedance26-request.cjs').build : build;
 return async event => {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { ok:false, error:'Use POST.' });
  let id, user, reserved, acceptedTask, submissionStarted = false;
  try {
    if (!BASE || !KEY || !process.env.REAPI_API_KEY) throw Object.assign(Error('reAPI service is not configured.'), {status:503});
    user = await auth(event);
    const body = JSON.parse(event.body || '{}');
    if ((body.uid && body.uid !== user.id) || (body.user_id && body.user_id !== user.id)) throw Object.assign(Error('Account mismatch.'), {status:403});
    if (typeof body.run_id !== 'string' || body.run_id.length < 8 || body.run_id.length > 160) throw Error('Invalid run identifier.');
    id = generationId(user.id, body.run_id);
    let existing = (await db(`user_generations?id=eq.${id}&user_id=eq.${user.id}&select=id,meta,result_url`))?.[0];
    if (!existing && wan) existing = (await db(`user_generations?user_id=eq.${user.id}&meta->>run_id=eq.${encodeURIComponent(body.run_id)}&select=id,meta,result_url`))?.[0];
    if (existing) return json(200, responseFor(existing));
    let inputSeconds, sourceMeta = {}, sourceShape = {};
    if (henshin) {
      validate(body);
      // The uploaded video goes to the model as it is, with its sound. The same sound is also saved, and the
      // completion worker puts it on the finished video. Lite has its own launcher (henshin-lite-magi.cjs).
      const inspected = await require('../henshin/server-media.cjs').prepareSource(body.video_url,{uid:user.id,id:id+'-'+crypto.randomUUID(),keepAudio:body.keep_audio!==false,withSound:true});
      inputSeconds = inspected.seconds;
      const originalPrompt = require('../henshin/prompts.cjs').extra(body.prompt);
      const composed = promptFor(body);
      sourceMeta = {source_feature:'henshin',mode:body.mode,user_prompt:originalPrompt,keep_audio:body.keep_audio!==false,video_url:body.video_url,source_audio_url:inspected.audioURL,source_video_duration:inputSeconds,generate_audio:false,finish_video:true};
      body.prompt = composed; body.duration = -1; body.generate_audio = false;
      body.reference_video_urls = [inspected.videoURL]; body.reference_image_urls = body.image_urls;
      body.reference_audio_urls = []; delete body.audio_url;
    } else {
      // Validate shapes before downloading media. Billable lengths come from the
      // actual files, never from client-provided source_video_duration.
      const videos = urls(body, 'reference_video_urls', 'video_urls');
      const audio = urls(body, 'reference_audio_urls', 'audio_urls');
      buildRequest(body, version, {inputSeconds: wan || happy ? 0 : videos.length ? Math.min(version === '2.5' || s26 ? 30 : 15, Number(body.source_video_duration) || 5) : 0});
      if (body.background_change === true) {
        // Hansora Background Changer (lib/background-changer): one video whose background is replaced. The original
        // video, with its sound, goes to the model as it is; there is no second step. The length is the measured one.
        if (!BACKGROUND_MODELS.has(version) || videos.length !== 1 || audio.length) throw Error('A background change takes exactly one video.');
        const prepared = await require('../henshin/server-media.cjs').prepareSource(videos[0], {uid:user.id, id, stripAudio:false});
        inputSeconds = prepared.seconds;
        sourceShape = {source_width:prepared.width||null,source_height:prepared.height||null};
        body.reference_video_urls = videos; delete body.video_urls;
        body.duration = Math.min(30, Math.max(4, Math.ceil(inputSeconds - 1e-6)));
        body.generate_audio = true;
        // MAGI-2 has no "same as the video" shape: the nearest of its shapes to the measured video.
        if (version === 'magi-2' && prepared.width && prepared.height) {
          const ratio = prepared.width / prepared.height;
          body.aspect_ratio = [['16:9',16/9],['9:16',9/16],['1:1',1],['4:3',4/3],['3:4',3/4],['21:9',21/9]].reduce((best, shape) => Math.abs(Math.log(shape[1]/ratio)) < Math.abs(Math.log(best[1]/ratio)) ? shape : best)[0];
        }
        sourceMeta = {source_feature:'background-change',video_url:videos[0],source_video_duration:inputSeconds,background_tier:String(body.background_tier || '')};
      } else inputSeconds = await inspectReferences(videos, audio, version, user.id);
    }
    const {payload, quote, edit, media = payload} = buildRequest(body, version, {inputSeconds, henshin});
    const flash = payload.model === FLASH_MODEL;
    // Older phone apps and open pages still show Henshin's higher price from before: they get today's lower one.
    if ((wan && inputSeconds > 0 && body.expected_credits == null) || ((magi || happy || muse || s26) && body.expected_credits == null) || (body.expected_credits != null && (henshin ? !(Number(body.expected_credits) >= quote.displayedCredits) : Number(body.expected_credits) !== quote.displayedCredits))) return json(409,{ok:false,error:'The verified media duration changed the price. Review the new quote before submitting.',displayed_credits:quote.displayedCredits,input_seconds:inputSeconds,need:quote.internalCredits,...sourceShape});
    const token = callbackToken(user.id,id);
    const checker = henshin ? 'henshin-check' : 'reapi-check';
    const meta = {source:'reapi',engine:henshin?'henshin':wan?'wan-3':magi?version:happy?'happywan':muse?'muse-video-2':s26?version:`seedance-${version}`,model_id:wan?'wan-3':magi?version:happy?'happywan':muse?'muse-video-2':s26?s26.id:flash?'seedance25-flash':undefined,model:payload.model,variant:body.variant||'standard',run_id:body.run_id,status:'pending',checker,
      resolution:henshin||wan||magi||happy||muse||s26?quote.resolution:payload.resolution,...(wan?{aspect_ratio:payload.size,generate_audio:payload.audio,prompt_extend:payload.prompt_extend,seed:payload.seed}:{}),...(magi?{aspect_ratio:payload.aspect_ratio||'auto',generate_audio:payload.generate_audio,seed:payload.seed}:{}),...(happy?{aspect_ratio:payload.ratio,generate_audio:payload.audio}:{}),...(muse?{aspect_ratio:payload.aspect_ratio,generate_audio:true}:{}),...(s26?{aspect_ratio:payload.size,generate_audio:payload.generate_audio}:{}),duration:quote.duration,source_video_duration:inputSeconds,video_edit_mode:edit,charged_duration:quote.duration,billed_seconds:quote.billedSeconds,refund_amount:quote.internalCredits,
      reference_video_urls:media.video_urls||[],reference_image_urls:media.image_urls||[],reference_audio_urls:media.audio_urls||[],first_frame_url:body.first_frame_url,last_frame_url:body.last_frame_url,...sourceMeta};
    if (payload.draft) Object.assign(meta,{draft:true,draft_expires_at:new Date(Date.now()+7*86400000).toISOString()});
    reserved = await transition('reserve',id,user.id,{provider:henshin?'Hansora Henshin':wan?'Wan 3.0':magi?magiName:happy?'HappyWan':muse?'Muse Video 2':s26?s26.name:flash?'Seedance 2.5 Flash':`Seedance ${version}`,prompt:henshin?(sourceMeta.user_prompt || `Henshin · ${body.mode==='swap'?'Object swap':body.mode==='edit'?'Video edit':'Motion transfer'}`):(flash?payload.content[0].text:magi?(payload.prompt||`${magiName} video`):happy?(payload.prompt||'HappyWan video'):payload.prompt),meta});
    if (!reserved.created) return json(200,responseFor(reserved.row));
    const site = (process.env.DEPLOY_PRIME_URL || process.env.SITE_BASE || process.env.URL || 'https://hansora.co').replace(/\/+$/,'');
    payload.webhook_url = `${site}/.netlify/functions/${checker}?uid=${encodeURIComponent(user.id)}&run_id=${encodeURIComponent(body.run_id)}&token=${token}`;
    submissionStarted = true;
    const task = await client.submit(payload);
    acceptedTask = task.id;
    const saved = await transition('attach',id,user.id,{task_id:task.id});
    return json(201,responseFor(saved.row,{already_submitted:false,credits:reserved.credits}));
  } catch (error) {
    if (reserved?.created) {
      if (submissionStarted && !error.rejected) {
        // Keep the run reserved. Webhook/sweep can recover it; a browser retry
        // with the same run id never makes a second paid POST.
        const latest = await transition(acceptedTask?'attach':'uncertain',id,user.id,acceptedTask?{task_id:acceptedTask}:{}).catch(()=>null);
        return json(202,responseFor(latest?.row || reserved.row,{...(acceptedTask?{taskId:acceptedTask}:{}),already_submitted:false,submission_uncertain:!latest?.row?.meta?.task_id,message:'Submission is being confirmed. Check this generation before submitting another request.'}));
      }
      await transition('fail',id,user.id,{error:error.message}).catch(()=>{});
    }
    return json(error.status || 400,{ok:false,error:error.message});
  }
}; }
// Henshin runs on HappyWan's video edit (owner, 31 Dec 2026; Seedance 2.5 before): the video keeps its shape and length.
// Henshin's built-in instructions say "@Video 1" / "@Image 1"; HappyWan calls them "Video 1" / "Image 1".
function henshinRequest(body, version, options) {
  const prompt = String(body.prompt || '').replace(/@(Video|Image)\s+(\d+)/gi, '$1 $2');
  return require('./happywan-request.cjs').build({...body, prompt}, version, options);
}
module.exports = { handler, generationId, inspectReferences };
