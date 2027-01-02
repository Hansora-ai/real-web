const fs=require('node:fs');
const path=require('node:path');
const {BASE,KEY,mediaURL}=require('./common.cjs');
if(!globalThis.self)globalThis.self={location:{href:'file:///henshin/ffmpeg-core.js'}};
const createCore=require('../../public/vendor/henshin/ffmpeg-core.js');
const BUCKET=process.env.KIE_HISTORY_BUCKET||'generation-history';
async function readMedia(url,timeout=20000,maxMB=100){
 if(!mediaURL(url))throw Error('Invalid stored media.');
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(timeout)});
 if(!res.ok)throw Error('Could not read stored media.');
 const limit=maxMB*1024*1024;
 if(Number(res.headers.get('content-length'))>limit)throw Error(`Media exceeds ${maxMB} MB.`);
 const reader=res.body.getReader(),parts=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error(`Media exceeds ${maxMB} MB.`);}parts.push(Buffer.from(value));}
 if(!size)throw Error('Stored media is empty.');
 return Buffer.concat(parts);
}
async function withCore(work){
 const core=await createCore({wasmBinary:fs.readFileSync(path.join(process.cwd(),'public/vendor/henshin/ffmpeg-core.wasm'))});
 try{return await work(core);}finally{for(const file of core.FS.readdir('/')){if(!['.','..','tmp','home','dev','proc'].includes(file)){try{core.FS.unlink('/'+file);}catch{}}}}
}
function probe(core,file){
 core.reset();
 try{core.FS.unlink('probe.json');}catch{}
 // This core's ffprobe leaves its return register at -1 even on success;
 // require a fresh valid JSON report instead of interpreting that register.
 core.ffprobe('-v','error','-show_entries','format=duration:stream=codec_type,duration,width,height,avg_frame_rate','-of','json',file,'-o','probe.json');
 return JSON.parse(new TextDecoder().decode(core.FS.readFile('probe.json')));
}
// The length written in a file can be forged: a 13 second video labelled "1 second" was priced as 1 second. So the
// frames themselves are checked. Trimmed phone clips keep up to about a second of hidden frames, which is fine.
const LENGTH_SLACK_SECONDS = 1;
function assertHonestLength(core, file, report, seconds) {
 const head = Buffer.from(core.FS.readFile(file).subarray(4, 8)).toString('latin1');
 // MP4/MOV only: also count the frames that the file tells players to skip.
 const all = ['ftyp','moov','mdat','wide','free','skip'].includes(head) ? ['-ignore_editlist','1'] : [];
 const tracks = (report.streams || []).filter(s => s.codec_type === 'video').length;
 for (let track = 0; track < tracks; track++) {
  core.reset();
  try{core.FS.unlink('frames.csv');}catch{}
  core.ffprobe('-v','error',...all,'-select_streams','v:'+track,'-show_entries','packet=pts_time,dts_time','-of','csv=p=0',file,'-o','frames.csv');
  let min = Infinity, max = -Infinity;
  for (const line of new TextDecoder().decode(core.FS.readFile('frames.csv')).split('\n')) {
   const [pts, dts] = line.split(',').map(value => value.trim() === '' ? NaN : Number(value));
   const time = Number.isFinite(pts) ? pts : dts;
   if (Number.isFinite(time)) { if (time < min) min = time; if (time > max) max = time; }
  }
  core.FS.unlink('frames.csv');
  if (max - min > seconds + LENGTH_SLACK_SECONDS) throw Error("This video's length does not match its content. Please export it again and retry.");
 }
}
function averageFps(report) {
 const video = report.streams?.find(s => s.codec_type === 'video');
 const [n, d = 1] = String(video?.avg_frame_rate).split('/').map(Number);
 return n / d;
}

// Shared upload policy. Keep ordinary rates (including 29.97 and 59.94)
// and indeterminate metadata unchanged. Never change playback speed.
function convertInput(core, file, report, maxMB, silent = false) {
 const fps = averageFps(report);
 if (!Number.isFinite(fps) || fps <= 0 || (fps >= 24 && fps <= 60)) return null;
 const output = 'normalized-30.mp4';
 const audio = silent ? ['-an'] : ['-map','0:a:0?','-c:a','aac','-b:a','192k'];
 const seconds = Number(report.format?.duration || report.streams.find(s=>s.codec_type==='video')?.duration);
 const limit = maxMB * 1024 * 1024;
 const rate = Math.floor(limit * 8 * .90 / seconds / 1000) - (silent ? 0 : 192);
 const cap = Number.isFinite(rate) && rate > 0 ? ['-maxrate',rate+'k','-bufsize',rate+'k'] : [];
 core.reset();
 core.setTimeout(40000);
 if (core.exec('-y','-i',file,'-map','0:v:0',...audio,
   '-vf','fps=30,pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264',
   '-preset','ultrafast','-crf','18',...cap,'-pix_fmt','yuv420p','-movflags','+faststart',output)) {
   throw Error('Could not convert this video. Please export it at 30 FPS and retry.');
 }
 const converted = probe(core, output);
 const duration = Number(converted.format?.duration);
 if (averageFps(converted) !== 30 || !(duration > 0) ||
     Math.abs(duration - seconds) > 0.1 ||
     (!silent && report.streams.some(s => s.codec_type === 'audio') && !converted.streams.some(s => s.codec_type === 'audio'))) {
   throw Error('Could not verify the converted video. Please export it at 30 FPS and retry.');
 }
 if (core.FS.stat(output).size > limit) throw Error('Converted video exceeds '+maxMB+' MB.');
 const bytes = core.FS.readFile(output);
 core.FS.unlink(output);
 return bytes;
}
async function normalizedURL(core, report, url, uid, maxMB) {
 const bytes = convertInput(core, 'reference', report, maxMB);
 return bytes ? store(uid, require('node:crypto').randomUUID(), 'normalized.mp4', bytes, 'video/mp4') : url;
}
async function normalizeUpload(url, uid, maxMB = 200) {
 // Preserve external provider links. Never fetch arbitrary user-supplied hosts.
 if (!mediaURL(url)) return url;
 const bytes = await readMedia(url, 10000, maxMB);
 return withCore(core => {
  core.FS.writeFile('reference',bytes);
  return normalizedURL(core, probe(core,'reference'),url,uid,maxMB);
 });
}
async function normalizeUploads(urls, uid) {
 const result = [];
 for (const url of urls) result.push(await normalizeUpload(url, uid));
 return result;
}
function execFor(core,timeout,...args){core.reset();core.setTimeout(timeout);if(core.exec(...args))throw Error('Could not process the soundtrack.');}
function exec(core,...args){execFor(core,120000,...args);}
// Putting the original soundtrack back runs in a background function (15 min limit). Re-encoding a 15-30 s
// result in this single-threaded core can take over 2 minutes on Netlify, which used to stop it and leave the
// video undelivered: allow 10 minutes, and use the fast x264 preset (about 4x faster, still high quality).
const RESTORE_TIMEOUT_MS=10*60*1000;
async function store(uid,id,name,bytes,type,timeout=20000){
 const encoded=[uid,id,name].map(encodeURIComponent).join('/');
 const res=await fetch(`${BASE}/storage/v1/object/${encodeURIComponent(BUCKET)}/${encoded}`,{method:'POST',signal:AbortSignal.timeout(timeout),headers:{apikey:KEY,Authorization:`Bearer ${KEY}`,'Content-Type':type,'x-upsert':'true'},body:Buffer.from(bytes)});
 if(!res.ok)throw Error('Could not save processed media.');
 return `${BASE}/storage/v1/object/public/${encodeURIComponent(BUCKET)}/${encoded}`;
}
function fitSilentVideo(core,file,seconds,maxMB){
 const limit=Math.floor(maxMB*1024*1024);
 let bytes=Buffer.from(core.FS.readFile(file));
 if(bytes.length<=limit)return bytes;
 let bitrate=Math.floor(limit*8/seconds*.85/1000);
 for(let attempt=0;attempt<3;attempt++){
  const filter="scale=w='trunc(sqrt(min(921600,iw*ih)*iw/ih)/2)*2':h='trunc(sqrt(min(921600,iw*ih)*ih/iw)/2)*2',setsar=1";
  exec(core,'-y','-i',file,'-map','0:v:0','-an','-vf',filter,'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-b:v',bitrate+'k','-maxrate',bitrate+'k','-bufsize',2*bitrate+'k','-movflags','+faststart','fitted.mp4');
  bytes=Buffer.from(core.FS.readFile('fitted.mp4'));
  if(bytes.length<=limit)return bytes;
  bitrate=Math.floor(bitrate*.7);
 }
 throw Error('Could not compress the video below the provider file-size limit.');
}
// The source video with its own sound, for models that take it as it is: the uploaded file itself, unless its frame
// rate, container or size is not accepted. Then an MP4 copy is made, and the sound stays in it.
function videoWithSound(core,data,bytes,seconds,hasAudio,maxVideoMB){
 const converted=convertInput(core,'source',data,maxVideoMB);
 if(converted)return converted;
 const small=bytes.length<=maxVideoMB*1024*1024;
 if(small&&bytes.subarray(4,8).toString('latin1')==='ftyp')return null;
 exec(core,'-y','-i','source','-map','0:v:0','-c:v','copy','-an','-movflags','+faststart','silent.mp4');
 core.FS.writeFile('picture.mp4',fitSilentVideo(core,'silent.mp4',seconds,maxVideoMB-2));
 if(!hasAudio)return Buffer.from(core.FS.readFile('picture.mp4'));
 exec(core,'-y','-i','picture.mp4','-i','source','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','192k','-t',String(seconds),'-movflags','+faststart','with-sound.mp4');
 return Buffer.from(core.FS.readFile('with-sound.mp4'));
}
async function prepareSource(url,{uid,id,keepAudio,maxMB=100,snapshot=false,stripAudio=true,maxVideoMB=null,withSound=false}){
 const bytes=await readMedia(url,10000,maxMB);
 return withCore(async core=>{
  core.FS.writeFile('source',bytes);
  const data=probe(core,'source'),video=data.streams?.find(s=>s.codec_type==='video'),seconds=Number(video?.duration||data.format?.duration),hasAudio=data.streams?.some(s=>s.codec_type==='audio');
  if(!data.streams?.some(s=>s.codec_type==='video')||!Number.isFinite(seconds)||seconds<4||seconds>30)throw Error('Source video must be 4–30 seconds.');
  assertHonestLength(core,'source',data,seconds);
  if(withSound){
   const copy=videoWithSound(core,data,bytes,seconds,hasAudio,maxVideoMB||maxMB);
   const uploads=[copy?store(uid,id,'source-with-sound.mp4',copy,'video/mp4',10000):url];
   if(hasAudio&&keepAudio){
    exec(core,'-i','source','-map','0:a:0','-vn','-c:a','copy','audio.m4a');
    uploads.push(store(uid,id,'source-audio.m4a',Buffer.from(core.FS.readFile('audio.m4a')),'audio/mp4',10000));
   }
   const [videoURL,audioURL=null]=await Promise.all(uploads);
   return {seconds,hasAudio:!!hasAudio,videoURL,audioURL,width:video.width,height:video.height};
  }
  const converted=stripAudio ? convertInput(core,'source',data,maxVideoMB||maxMB,true) : null;
  if(!converted && (!stripAudio||(!hasAudio&&!maxVideoMB)))return {seconds,hasAudio,videoURL:snapshot?await store(uid,id,'verified-source.mp4',bytes,'video/mp4',10000):url,audioURL:null,width:video.width,height:video.height};
  if(!converted)exec(core,'-i','source','-map','0:v:0','-c:v','copy','-an','-movflags','+faststart','silent.mp4');
  const videoBytes=converted || (maxVideoMB?fitSilentVideo(core,'silent.mp4',seconds,maxVideoMB):core.FS.readFile('silent.mp4'));
  const uploads=[store(uid,id,'silent-source.mp4',videoBytes,'video/mp4',10000)];
  if(hasAudio&&keepAudio){
   // Save the original compressed audio stream without re-encoding it.
   exec(core,'-i','source','-map','0:a:0','-vn','-c:a','copy','audio.m4a');
   const audioBytes=Buffer.from(core.FS.readFile('audio.m4a'));
   uploads.push(store(uid,id,'source-audio.m4a',audioBytes,'audio/mp4',10000));
  }
  const [videoURL,audioURL=null]=await Promise.all(uploads);
  return {seconds,hasAudio:!!hasAudio,videoURL,audioURL,width:video.width,height:video.height};
 });
}
async function restoreSoundtrack(row){
 const m=row.meta||{},video=m.generated_video_url||row.result_url;
 // The worker reads only server-archived media from this Supabase project.
 const [generated,audio]=await Promise.all([readMedia(video),m.source_audio_url?readMedia(m.source_audio_url):null]);
 return withCore(async core=>{
  core.FS.writeFile('result.mp4',generated);if(audio)core.FS.writeFile('audio',audio);
  const duration=Number(probe(core,'result.mp4').format?.duration),seconds=Number(m.source_video_duration);
  if(!Number.isFinite(seconds)||!Number.isFinite(duration)||(m.finish_video ? duration<seconds-.3||duration>Number(m.duration)+.3 : Math.abs(duration-seconds)>.3))throw Object.assign(Error('The generated duration differs from the source. The original soundtrack could not be synchronized.'),{permanent:true});
  // HappyWan returns up to 3 frames less, spread over the whole video: stretched back to the source's length, the lips
  // stay with the original sound until the end.
  const missing=m.model==='happywan'?seconds-Number(probe(core,'result.mp4').streams?.find(s=>s.codec_type==='video')?.duration||duration):0;
  const stretch=missing>.02&&missing<=.3?['-vf',`setpts=PTS*${(seconds/(seconds-missing)).toFixed(6)}`]:[];
  const videoArgs=stretch.length?[...stretch,'-c:v','libx264','-preset','ultrafast','-crf','18','-pix_fmt','yuv420p']:m.finish_video&&Math.abs(duration-seconds)>.05?['-c:v','libx264','-preset','ultrafast','-crf','20','-pix_fmt','yuv420p']:['-c:v','copy'];
  if(audio)execFor(core,RESTORE_TIMEOUT_MS,'-i','result.mp4','-i','audio','-map','0:v:0','-map','1:a:0',...videoArgs,'-c:a','aac','-b:a','192k','-af','apad','-t',String(seconds),'-movflags','+faststart','final.mp4');
  else execFor(core,RESTORE_TIMEOUT_MS,'-i','result.mp4','-map','0:v:0',...(m.audio_strategy==='original'?['-an',...videoArgs]:['-map','0:a:0?',...videoArgs,'-c:a','copy']),'-t',String(seconds),'-movflags','+faststart','final.mp4');
  const final=probe(core,'final.mp4');
  if(!final.streams?.some(s=>s.codec_type==='video')||(audio&&!final.streams?.some(s=>s.codec_type==='audio'))||Math.abs(Number(final.format?.duration)-seconds)>.3)throw Error('The finished video could not be verified.');
  return store(row.user_id,row.id,'henshin-final.mp4',core.FS.readFile('final.mp4'),'video/mp4');
 });
}
async function inspectVideo(url,{maxMB=100,min=2,max=30.0001,normalizeFor}={}){const bytes=await readMedia(url,10000,maxMB);return withCore(async core=>{core.FS.writeFile('reference',bytes);const data=probe(core,'reference'),video=data.streams?.find(s=>s.codec_type==='video'),seconds=Number(video?.duration||data.format?.duration);if(!video||!Number.isFinite(seconds)||seconds<min||seconds>max)throw Error('Video duration is outside the supported range.');assertHonestLength(core,'reference',data,seconds);return {seconds,width:video.width,height:video.height,...(normalizeFor?{url:await normalizedURL(core,data,url,normalizeFor,maxMB)}:{})};});}
module.exports={assertHonestLength,store,convertInput,normalizedURL,normalizeUpload,normalizeUploads,inspectVideo,prepareSource,restoreSoundtrack,readMedia,withCore,probe};
