const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='test';process.env.KIE_API_KEY='test';process.env.REAPI_API_KEY='test';
const common=require('../../lib/henshin/common.cjs');
const url='https://example.supabase.co/storage/v1/object/public/generation-history/source.mp4';
const body={run_id:'fixture-run',resolution:'480p',source_video_duration:5.1,video_url:url,image_urls:[url.replace('.mp4','.png')],mode:'motion'};
test('All three resolutions round billing seconds upward and preserve decimal rates',()=>{for(const [resolution,expected]of [['480p',7.3],['720p',14.6],['1080p',29.2]])assert.equal(common.validate({...body,resolution}).cost,expected);});
test('Invalid resolution, duration, references and storage hosts are rejected',()=>{for(const patch of [{resolution:'780p'},{source_video_duration:NaN},{source_video_duration:3},{source_video_duration:31},{video_url:'http://127.0.0.1/video.mp4'},{image_urls:[]},{image_urls:Array(31).fill(url)},{mode:'bad'},{audio_url:'https://attacker.test/a.mp3'}])assert.throws(()=>common.validate({...body,...patch}));});
test('Prompt assigns images to identity and video to the camera and timing',()=>{const prompt=common.promptFor(body);assert.match(prompt,/Strictly keep these exactly as in @Video 1/);assert.match(prompt,/@Image 1/);assert.match(prompt,/Ignore the pose, camera angle/);assert.doesNotMatch(common.promptFor({...body,mode:'swap',audio_url:url}),/@Audio/);});
const response=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
test('Template publication and final result writes require the authenticated owner',async()=>{const original=global.fetch;global.fetch=async()=>response({id:'user',email:'someone@example.com',email_confirmed_at:'today'});try{const templates=require('../../netlify/functions/henshin-templates');const res=await templates.handler({httpMethod:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({video_url:url,duration:5})});assert.equal(res.statusCode,403);const result=require('../../netlify/functions/henshin-result');global.fetch=async u=>String(u).includes('/auth/')?response({id:'user'}):response([]);assert.equal((await result.handler({httpMethod:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',result_url:url})})).statusCode,404);}finally{global.fetch=original;}});
test('Server ffprobe uses actual video duration',async()=>{const original=global.fetch;global.fetch=async()=>new Response(fs.readFileSync('test/henshin/fixtures/source.mp4'));try{const result=await require('../../lib/henshin/inspect.cjs').inspect(url);assert.ok(Math.abs(result.seconds-5)<.1);assert.equal(result.hasAudio,true);}finally{global.fetch=original;}});
function mockServices({credits=100,reject=false}={}){
 let record=null,submits=0,providerInput=null;const media=new Map();
 return {state:()=>({record,credits,submits,providerInput,media}),fetch:async(raw,options={})=>{
  const u=new URL(raw);
  if(u.pathname.includes('/storage/')){if(options.method==='POST'){media.set(String(raw).replace('/storage/v1/object/','/storage/v1/object/public/'),Buffer.from(options.body));return response({ok:true});}return new Response(media.get(String(raw))||fs.readFileSync('test/henshin/fixtures/source.mp4'));}
  const b=options.body?JSON.parse(options.body):null;
  if(u.pathname.includes('/auth/'))return response({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'});
  if(u.pathname.endsWith('/profiles')){
   if(options.method==='PATCH'){if(Number(u.searchParams.get('credits').slice(3))!==credits)return response([]);credits=b.credits;}return response([{credits}]);
  }
  if(u.pathname.endsWith('/user_generations')){
   if(options.method==='POST'){record=b;return response([b]);}
   if(options.method==='PATCH'){record={...record,...b};return response([record]);}return response(record?[record]:[]);
  }
  if(u.pathname.endsWith('/rpc/reapi_generation_transition')){
   const action=b.p_action,p=b.p_payload;
   if(action==='reserve'){
    if(record)return response({created:false,row:record});
    if(credits<p.meta.refund_amount)return new Response(JSON.stringify({message:'not_enough_credits'}),{status:400});
    credits-=p.meta.refund_amount;record={id:b.p_id,user_id:b.p_user,prompt:p.prompt,result_url:null,meta:{...p.meta,charged:true,charged_cost:p.meta.refund_amount}};
    return response({created:true,row:record,credits});
   }
   if(action==='attach')record.meta={...record.meta,...p,status:'processing'};
   if(action==='uncertain')record.meta={...record.meta,submission_uncertain:true};
   if(action==='fail'&&!record.meta.refunded){credits+=record.meta.refund_amount;record.meta={...record.meta,status:'failed',refunded:true};}
   return response({changed:true,row:record,credits});
  }
  if(u.pathname.endsWith('/videos/generations')){submits++;providerInput=b;return reject?new Response(JSON.stringify({error:{message:'Provider rejected input'}}),{status:400}):response({id:'fixture-task',model:b.model,status:'processing'});}
  throw Error('Unexpected test request: '+u.pathname);
 }};
}
const event=patch=>({httpMethod:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({...body,...patch})});
const videoOf=input=>input.media.find(item=>item.type==='reference_video').url;
test('Standard Henshin charges verified duration, sends the uploaded video with its sound and saves the original soundtrack',async()=>{
 const original=global.fetch,services=mockServices();global.fetch=services.fetch;
 try{const {handler}=require('../../netlify/functions/run-henshin');let result=await handler(event({audio_url:url,generate_audio:true}));assert.equal(result.statusCode,201);assert.equal(JSON.parse(result.body).debited,6.1);assert.equal(services.state().credits,93.9);assert.equal(services.state().providerInput.duration,-1);assert.equal(services.state().providerInput.model,'happywan');assert.equal(services.state().providerInput.reference_task_type,'edit');assert.equal(services.state().providerInput.ratio,'adaptive');assert.equal(services.state().providerInput.audio,false);assert.equal(Object.hasOwn(services.state().providerInput,'audio_urls'),false);assert.deepEqual(services.state().record.meta.reference_audio_urls,[]);assert.doesNotMatch(services.state().providerInput.prompt,/@Audio/);assert.match(services.state().record.meta.source_audio_url,/source-audio\.m4a$/);assert.match(videoOf(services.state().providerInput),/generation-history\/source\.mp4$/);assert.equal(services.state().media.size,1);assert.equal(services.state().record.meta.finish_video,true);assert.equal(services.state().record.meta.generate_audio,false);assert.equal(services.state().record.meta.refund_amount,6.1);result=await handler(event());assert.equal(result.statusCode,200);assert.equal(services.state().submits,1);assert.equal(services.state().credits,93.9);}finally{global.fetch=original;}
});
test('Built-in instructions go only to the provider; the saved row keeps just the user text',async()=>{
 for(const [patch,saved] of [[{mode:'swap',prompt:'',keep_audio:true,audio_url:url},'Henshin · Object swap'],[{mode:'edit',prompt:'Make the jacket red.',keep_audio:false,audio_url:url},'Make the jacket red.']]){
  const original=global.fetch,services=mockServices();global.fetch=services.fetch;
  try{const result=await require('../../netlify/functions/run-henshin').handler(event(patch));assert.equal(result.statusCode,201);
   const {record,providerInput,media:objects}=services.state();assert.match(providerInput.prompt,/camera angle, camera position, camera movement/);
   assert.equal(Object.hasOwn(providerInput,'audio_urls'),false);assert.doesNotMatch(providerInput.prompt,/@Audio/);
   assert.equal(providerInput.audio,false);assert.match(providerInput.prompt,/Video 1/);assert.doesNotMatch(providerInput.prompt,/@(Video|Image)/);if(patch.keep_audio)assert.match(record.meta.source_audio_url,/source-audio\.m4a$/);else assert.equal(record.meta.source_audio_url,null);assert.equal(objects.size,patch.keep_audio?1:0);
   const media=require('../../lib/henshin/server-media.cjs');await media.withCore(async core=>{
    core.FS.writeFile('provider-video.mp4',objects.get(videoOf(providerInput)));
    assert.deepEqual(media.probe(core,'provider-video.mp4').streams.map(s=>s.codec_type),['video']);
   });
   assert.equal(record.prompt,saved);assert.equal(record.meta.user_prompt,patch.prompt);assert.doesNotMatch(JSON.stringify(record),/camera angle, camera position/);
  }finally{global.fetch=original;}
 }
 assert.ok(!fs.existsSync('public/henshin-prompts.js'));
});
test('Insufficient balance never launches a provider task',async()=>{const original=global.fetch,services=mockServices({credits:1});global.fetch=services.fetch;try{const result=await require('../../netlify/functions/run-henshin').handler(event());assert.equal(result.statusCode,402);assert.equal(services.state().submits,0);assert.equal(services.state().credits,1);}finally{global.fetch=original;}});
test('Explicit provider rejection restores the debit and records a refund',async()=>{const original=global.fetch,services=mockServices({reject:true});global.fetch=services.fetch;try{await require('../../netlify/functions/run-henshin').handler(event());assert.equal(services.state().credits,100);assert.equal(services.state().record.meta.status,'failed');assert.equal(services.state().record.meta.refunded,true);}finally{global.fetch=original;}});
test('An older app that still shows the higher price pays the new lower one; a price below it is refused',async()=>{
 for(const [expected_credits,status,credits]of [[88,201,93.9],[61,201,93.9],[60,409,100]]){
  const original=global.fetch,services=mockServices();global.fetch=services.fetch;
  try{const result=await require('../../netlify/functions/run-henshin').handler(event({expected_credits}));assert.equal(result.statusCode,status);assert.equal(services.state().credits,credits);assert.equal(services.state().submits,status===201?1:0);}finally{global.fetch=original;}
 }
});
test('Ambiguous provider timeout retains the reserved charge for callback reconciliation',async()=>{const original=global.fetch,services=mockServices();global.fetch=(url,options)=>String(url).includes('/videos/generations')?Promise.reject(Error('Timed out')):services.fetch(url,options);try{const result=await require('../../netlify/functions/run-henshin').handler(event());assert.equal(result.statusCode,202);assert.equal(JSON.parse(result.body).submission_uncertain,true);assert.equal(services.state().credits,93.9);assert.equal(services.state().record.meta.status,'pending');assert.equal(services.state().record.meta.submission_uncertain,true);}finally{global.fetch=original;}});
test('Templates preserve the complete recreation recipe and reject invalid modes/hosts',()=>{
 const {templateInput,templatePublic}=require('../../lib/henshin/templates.cjs');
 const input=templateInput({video_url:url,source_video_url:url,image_urls:body.image_urls,prompt:'Change the jacket',mode:'edit',resolution:'1080p',keep_audio:false});
 assert.equal(input.mode,'edit');assert.equal(input.keep_audio,false);
 const item=templatePublic({id:'template',prompt:'Wardrobe',result_url:url,meta:{...input,duration:5}});
 assert.equal(item.prompt,'Change the jacket');assert.deepEqual(item.image_urls,body.image_urls);assert.equal(item.source_video_url,url);
 for(const patch of [{mode:'unknown'},{source_video_url:'http://localhost/source.mp4'},{image_urls:[]},{poster_url:'https://attacker.test/image.jpg'}])assert.throws(()=>templateInput({video_url:url,image_urls:body.image_urls,...patch}));
});
test('Dedicated checker rejects another account and forged callbacks before provider reconciliation',async()=>{
 const original=global.fetch;const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let dbReads=0;
 global.fetch=async u=>{if(String(u).includes('/auth/'))return response({id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'});dbReads++;return response([{id:uid,user_id:uid,meta:{source_feature:'henshin',run_id:'fixture-run',callback_token:'a'.repeat(48)}}]);};
 try{const {handler}=require('../../netlify/functions/henshin-check');const queryStringParameters={uid,run_id:'fixture-run'};
 assert.equal((await handler({httpMethod:'GET',headers:{authorization:'Bearer test'},queryStringParameters})).statusCode,403);assert.equal(dbReads,0);
 assert.equal((await handler({httpMethod:'POST',queryStringParameters:{...queryStringParameters,token:'forged'}})).statusCode,403);
 }finally{global.fetch=original;}
});
test('Dedicated checker keeps an intermediate video pending until server audio completion',async()=>{
 const original=global.fetch,uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';global.fetch=async u=>String(u).includes('/auth/')?response({id:uid}):response([{id:uid,user_id:uid,result_url:url,meta:{source_feature:'henshin',run_id:'fixture-run',source_audio_url:url}}]);
 try{const result=await require('../../netlify/functions/henshin-check').handler({httpMethod:'GET',headers:{authorization:'Bearer test'},queryStringParameters:{uid,run_id:'fixture-run'}});assert.equal(result.statusCode,200);assert.equal(JSON.parse(result.body).status,'restoring_audio');assert.equal(JSON.parse(result.body).result_url,undefined);}finally{global.fetch=original;}
});
test('Signed callback recovers a timed-out task by polling the provider rather than trusting callback results',async()=>{
 const original=global.fetch,uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',shared=require('../../netlify/functions/kie-check'),savedHandler=shared.handler;let row={id:uid,user_id:uid,meta:{source_feature:'henshin',run_id:'fixture-run',status:'pending',charged:true,callback_token:'a'.repeat(48)}},delegated;
 global.fetch=async(u,options={})=>{assert.ok(String(u).includes('/rest/'));if(options.method==='PATCH')row={...row,...JSON.parse(options.body)};return response([row]);};
 shared.handler=async e=>{delegated=e;return {body:JSON.stringify({ok:false,status:'pending'})};};
 try{const result=await require('../../netlify/functions/henshin-check').handler({httpMethod:'POST',queryStringParameters:{uid,run_id:'fixture-run',token:'a'.repeat(48)},body:JSON.stringify({data:{taskId:'callback-task'},result_url:'https://attacker.test/fake.mp4'})});assert.equal(result.statusCode,200);assert.equal(row.meta.task_id,'callback-task');assert.equal(row.meta.charged,true);assert.equal(delegated.httpMethod,'GET');assert.equal(delegated.queryStringParameters.taskId,'callback-task');assert.equal(JSON.parse(result.body).result_url,undefined);}finally{global.fetch=original;shared.handler=savedHandler;}
});
test('Henshin polls only the Market record endpoint and archives a successful result',async()=>{
 const original=global.fetch,uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',providerCalls=[];
 let row={id:uid,user_id:uid,provider:'Hansora Henshin',kind:'video',result_url:null,meta:{source_feature:'henshin',run_id:'fixture-run',task_id:'fixture-task',status:'processing',video_url:url}};
 global.fetch=async(raw,options={})=>{const u=new URL(raw);
  if(u.pathname.includes('/auth/'))return response({id:uid});
  if(u.hostname==='api.kie.ai'){providerCalls.push(u.pathname);return response({code:200,data:{taskId:'fixture-task',state:'success',resultJson:JSON.stringify({resultUrls:['https://results.example/generated.mp4']})}});}
  if(u.hostname==='results.example')return new Response(fs.readFileSync('test/henshin/fixtures/source.mp4'),{headers:{'Content-Type':'video/mp4'}});
  if(u.pathname.includes('/storage/'))return response({ok:true});
  if(u.pathname.endsWith('/user_generations')){if(options.method==='PATCH')row={...row,...JSON.parse(options.body)};return response([row]);}
  if(u.pathname.endsWith('/nb_results'))return response([]);
  throw Error('Unexpected mock URL: '+u.pathname);
 };
 try{const res=await require('../../netlify/functions/henshin-check').handler({httpMethod:'GET',headers:{authorization:'Bearer test'},queryStringParameters:{uid,run_id:'fixture-run'}});assert.equal(JSON.parse(res.body).status,'done');assert.match(JSON.parse(res.body).result_url,/generation-history/);assert.deepEqual(providerCalls,['/api/v1/jobs/recordInfo']);assert.equal(row.meta.status,'done');}finally{global.fetch=original;}
});
test('A temporary Market HTTP error stays pending and never refunds or saves input URLs',async()=>{
 const original=global.fetch,uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let writes=0;
 const row={id:uid,user_id:uid,result_url:null,meta:{source_feature:'henshin',run_id:'fixture-run',task_id:'fixture-task',status:'processing',video_url:url,charged:true,refund_amount:10}};
 global.fetch=async(raw,options={})=>{if(options.method)writes++;if(String(raw).includes('/auth/'))return response({id:uid});if(String(raw).includes('api.kie.ai'))return new Response(JSON.stringify({code:429,msg:'Rate limited'}),{status:429});return response([row]);};
 try{const result=JSON.parse((await require('../../netlify/functions/henshin-check').handler({httpMethod:'GET',headers:{authorization:'Bearer test'},queryStringParameters:{uid,run_id:'fixture-run'}})).body);assert.equal(result.status,'pending');assert.equal(result.failed,undefined);assert.equal(writes,0);}finally{global.fetch=original;}
});
test('Provider timeout does not overwrite a result already saved by the callback',async()=>{
 const original=global.fetch,services=mockServices();global.fetch=(raw,options)=>{if(String(raw).includes('/videos/generations')){const record=services.state().record;record.meta={...record.meta,task_id:'callback-task',status:'done'};record.result_url='https://results.example/generated.mp4';return Promise.reject(Error('Timed out'));}return services.fetch(raw,options);};
 try{const result=await require('../../netlify/functions/run-henshin').handler(event());assert.equal(result.statusCode,202);assert.equal(JSON.parse(result.body).taskId,'callback-task');assert.equal(services.state().record.meta.status,'done');assert.equal(services.state().credits,93.9);}finally{global.fetch=original;}
});

test('Every mode keeps its detailed built-in instructions; the user text is only added as an extra request',()=>{
 const prompts=require('../../lib/henshin/prompts.cjs'),{templateInput}=require('../../lib/henshin/templates.cjs');
 const firsts={motion:/Replace the main character or characters in @Video 1/,swap:/Replace the main object or objects in @Video 1/,edit:/Edit the main subject or subjects in @Video 1/};
 for(const mode of ['motion','swap','edit'])for(const prompt of ['', '   ',...prompts.legacy]){
  const text=common.promptFor({...body,mode,prompt});assert.match(text,firsts[mode]);assert.match(text,/camera angle, camera position, camera movement/);assert.match(text,/No flicker, morphing or identity drift/);assert.doesNotMatch(text,/User's prompt/);
  assert.equal(templateInput({video_url:url,image_urls:body.image_urls,mode,prompt}).transformation_prompt,'');
 }
 const custom='Make the jacket red.',text=common.promptFor({...body,mode:'swap',prompt:custom});
 assert.match(text,/Replace the main object or objects in @Video 1/);assert.match(text,/^Most important: follow @Video 1 frame by frame\./);assert.match(text,/Extra request from the user: Make the jacket red\.\nApply it to the look/);assert.match(text,/It never changes the movements, lip movements, positions, camera or timing of @Video 1\./);assert.match(text,/Only the look of what is replaced changes\.$/);
});
test('Source preparation uploads a silent video and saves the original soundtrack on the server',async()=>{
 const original=global.fetch,services=mockServices();global.fetch=services.fetch;
 try{
  const media=require('../../lib/henshin/server-media.cjs');
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'fixture',keepAudio:true});
  assert.equal(prepared.seconds,5);assert.ok(prepared.audioURL);assert.equal(Object.hasOwn(prepared,'timingAudioURL'),false);assert.equal(services.state().media.size,2);
  await media.withCore(async core=>{
   core.FS.writeFile('silent.mp4',services.state().media.get(prepared.videoURL));
   assert.deepEqual(media.probe(core,'silent.mp4').streams.map(s=>s.codec_type),['video']);
   core.FS.writeFile('audio.m4a',services.state().media.get(prepared.audioURL));
   assert.deepEqual(media.probe(core,'audio.m4a').streams.map(s=>s.codec_type),['audio']);
  });
 }finally{global.fetch=original;}
});
const streamsOf=(media,bytes)=>media.withCore(async core=>{core.FS.writeFile('sent.mp4',bytes);const report=media.probe(core,'sent.mp4');return {types:report.streams.map(s=>s.codec_type).sort(),seconds:Number(report.format.duration)};});
test('With sound: the uploaded video goes to the model untouched, and its sound is also saved',async()=>{
 const original=global.fetch,services=mockServices();global.fetch=services.fetch;
 try{
  const media=require('../../lib/henshin/server-media.cjs');
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'with-sound',keepAudio:true,maxVideoMB:48,withSound:true});
  assert.equal(prepared.videoURL,url);assert.equal(prepared.seconds,5);assert.equal(services.state().media.size,1);
  assert.deepEqual((await streamsOf(media,services.state().media.get(prepared.audioURL))).types,['audio']);
  const without=await media.prepareSource(url,{uid:'fixture',id:'with-sound-2',keepAudio:false,withSound:true});
  assert.equal(without.videoURL,url);assert.equal(without.audioURL,null);
 }finally{global.fetch=original;}
});
test('With sound: a file over the limit is made smaller and still has its sound',async()=>{
 const original=global.fetch,services=mockServices();
 const padding=Buffer.alloc(11*1024*1024);padding.writeUInt32BE(padding.length);padding.write('free',4);
 const large=Buffer.concat([fs.readFileSync('test/henshin/fixtures/source.mp4'),padding]);
 global.fetch=(raw,options={})=>String(raw).endsWith('/source.mp4')&&!options.method?Promise.resolve(new Response(large)):services.fetch(raw,options);
 try{
  const media=require('../../lib/henshin/server-media.cjs');
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'large-sound',keepAudio:true,maxVideoMB:9.5,withSound:true});
  assert.match(prepared.videoURL,/source-with-sound\.mp4$/);assert.ok(prepared.audioURL);
  const sent=services.state().media.get(prepared.videoURL),info=await streamsOf(media,sent);
  assert.ok(sent.length<9.5*1024*1024);assert.deepEqual(info.types,['audio','video']);assert.ok(Math.abs(info.seconds-5)<.15);
 }finally{global.fetch=original;}
});
test('With sound: unusual frame rates, MKV files and silent videos still work',async()=>{
 const media=require('../../lib/henshin/server-media.cjs'),original=global.fetch;
 const make=(...args)=>media.withCore(async core=>{core.FS.writeFile('in.mp4',fs.readFileSync('test/henshin/fixtures/source.mp4'));core.reset();assert.equal(core.exec('-i','in.mp4',...args),0);return Buffer.from(core.FS.readFile(args.at(-1)));});
 const cases=[[await make('-r','15','-c:a','copy','slow.mp4'),['audio','video']],[await make('-c','copy','box.mkv'),['audio','video']],[await make('-an','-c:v','copy','quiet.mp4'),null]];
 try{for(const [index,[bytes,types]] of cases.entries()){
  const services=mockServices();global.fetch=(raw,options={})=>String(raw)===url&&!options.method?Promise.resolve(new Response(bytes)):services.fetch(raw,options);
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'odd-'+index,keepAudio:true,maxVideoMB:48,withSound:true});
  if(!types){assert.equal(prepared.videoURL,url);assert.equal(prepared.audioURL,null);assert.equal(prepared.hasAudio,false);continue;}
  const info=await streamsOf(media,services.state().media.get(prepared.videoURL));assert.deepEqual(info.types,types);assert.ok(Math.abs(info.seconds-5)<.15);assert.ok(prepared.audioURL);
 }}finally{global.fetch=original;}
});
test('Former Lite flow accepts a source above 10 MB and submits a smaller silent file while saving original audio',async()=>{
 const original=global.fetch,services=mockServices();
 const padding=Buffer.alloc(11*1024*1024);padding.writeUInt32BE(padding.length);padding.write('free',4);
 const large=Buffer.concat([fs.readFileSync('test/henshin/fixtures/source.mp4'),padding]);
 global.fetch=(url,options={})=>String(url).endsWith('/source.mp4')&&!options.method?Promise.resolve(new Response(large)):services.fetch(url,options);
 try{
  const media=require('../../lib/henshin/server-media.cjs');
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'large-lite',keepAudio:true,maxMB:100,maxVideoMB:9.5});
  assert.ok(large.length>10*1024*1024);assert.ok(prepared.audioURL);assert.equal(prepared.seconds,5);
  const bytes=services.state().media.get(prepared.videoURL);assert.ok(bytes.length<9.5*1024*1024);
  await media.withCore(async core=>{core.FS.writeFile('submitted.mp4',bytes);assert.deepEqual(media.probe(core,'submitted.mp4').streams.map(s=>s.codec_type),['video']);});
 }finally{global.fetch=original;}
});
test('Silent footage exceeding its byte budget is re-encoded below the limit without cutting its duration',async()=>{
 const media=require('../../lib/henshin/server-media.cjs');let bytes;
 await media.withCore(async core=>{core.reset();assert.equal(core.exec('-f','lavfi','-i','testsrc2=size=320x180:rate=24','-t','5','-an','-c:v','libx264','-crf','10','large.mp4'),0);bytes=Buffer.from(core.FS.readFile('large.mp4'));});
 const original=global.fetch,services=mockServices(),budget=.06;
 assert.ok(bytes.length>budget*1024*1024);
 global.fetch=(raw,options={})=>String(raw)===url&&!options.method?Promise.resolve(new Response(bytes)):services.fetch(raw,options);
 try{
  const prepared=await media.prepareSource(url,{uid:'fixture',id:'compressed-lite',keepAudio:true,maxVideoMB:budget});
  const fitted=services.state().media.get(prepared.videoURL);assert.ok(fitted.length<=budget*1024*1024);assert.equal(prepared.audioURL,null);
  await media.withCore(async core=>{core.FS.writeFile('fitted.mp4',fitted);const report=media.probe(core,'fitted.mp4');assert.ok(Math.abs(Number(report.format.duration)-5)<.1);assert.deepEqual(report.streams.map(s=>s.codec_type),['video']);});
 }finally{global.fetch=original;}
});
function finishServices({status='processing',duration=5,downloadFailure=false}={}){
 const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 const bytes=fs.readFileSync('test/henshin/fixtures/source.mp4'),objects=new Map([[url,bytes]]),jobs=[];
 let row={id:uid,user_id:uid,provider:'Hansora Henshin',kind:'video',result_url:null,meta:{source_feature:'henshin',run_id:'fixture-run',task_id:'fixture-task',status,source_audio_url:url,source_video_duration:duration,charged:true,callback_token:'a'.repeat(48)}};
 if(status==='restoring_audio'){row.meta.generated_video_url=url;}
 return {get row(){return row;},set row(value){row=value;},objects,jobs,fetch:async(raw,options={})=>{
  const u=new URL(raw);
  if(u.pathname.includes('/auth/'))return response({id:uid});
  if(u.pathname.includes('henshin-finish-background')){assert.equal(options.headers['x-henshin-internal'],require('../../lib/henshin/jobs.cjs').internalToken());jobs.push(JSON.parse(options.body));return new Response(null,{status:202});}
  if(u.hostname==='api.kie.ai')return response({code:200,data:{taskId:'fixture-task',state:'success',resultJson:JSON.stringify({resultUrls:['https://results.example/generated.mp4']})}});
  if(u.hostname==='results.example')return new Response(bytes,{headers:{'Content-Type':'video/mp4'}});
  if(u.pathname.includes('/storage/')){
   if(options.method==='POST'){objects.set(String(raw).replace('/storage/v1/object/','/storage/v1/object/public/'),Buffer.from(options.body));return response({ok:true});}
   if(downloadFailure)throw Error('Temporary storage outage');
   return new Response(objects.get(String(raw))||bytes);
  }
  if(u.pathname.endsWith('/user_generations')){
   if(options.method==='PATCH'){
    const lease=u.searchParams.get('meta->>audio_lease');
    if(lease&&(lease==='is.null'?!!row.meta.audio_lease:lease!=='eq.'+row.meta.audio_lease))return response([]);
    const expected=u.searchParams.get('meta->>status');
    if(expected?.startsWith('eq.')&&expected.slice(3)!==row.meta.status)return response([]);
    if(expected==='in.(processing,pending)'&&!['processing','pending'].includes(row.meta.status))return response([]);
    if(u.searchParams.has('or')&&row.meta.audio_restored)return response([]);
    row={...row,...JSON.parse(options.body)};
   }
   return response([row]);
  }
  if(u.pathname.endsWith('/nb_results'))return response([]);
  throw Error('Unexpected finish mock request: '+u.pathname);
 }};
}
const backgroundEvent=id=>({httpMethod:'POST',headers:{'x-henshin-internal':require('../../lib/henshin/jobs.cjs').internalToken()},body:JSON.stringify({id})});
test('Original-audio Lite leaves silent sources silent even when Kling returns a generated soundtrack',async()=>{
 const original=global.fetch,services=finishServices({status:'restoring_audio'});
 services.row.meta={...services.row.meta,source:'kie-kling4',henshin_model:'lite',audio_strategy:'original',finish_video:true,duration:5,source_audio_url:null,generated_video_url:url};
 global.fetch=services.fetch;
 try{
  const result=await require('../../netlify/functions/henshin-finish-background').handler(backgroundEvent(services.row.id));
  assert.equal(JSON.parse(result.body).ok,true,result.body);assert.equal(services.row.meta.audio_restored,true);
  const bytes=services.objects.get(services.row.result_url),media=require('../../lib/henshin/server-media.cjs');
  await media.withCore(async core=>{core.FS.writeFile('silent-final.mp4',bytes);assert.deepEqual(media.probe(core,'silent-final.mp4').streams.map(s=>s.codec_type),['video']);});
 }finally{global.fetch=original;}
});
test('A signed callback and server worker finish a video with audio without any browser call',async()=>{
 const original=global.fetch,services=finishServices();global.fetch=services.fetch;
 try{
  const check=require('../../netlify/functions/henshin-check');
  const callback=await check.handler({httpMethod:'POST',queryStringParameters:{uid:services.row.user_id,run_id:'fixture-run',token:'a'.repeat(48)},body:'{}'});
  assert.equal(JSON.parse(callback.body).status,'restoring_audio');assert.equal(JSON.parse(callback.body).result_url,undefined);assert.equal(services.row.result_url,null);assert.equal(services.jobs.length,1);
  const worker=require('../../netlify/functions/henshin-finish-background');
  const result=await worker.handler(backgroundEvent(services.row.id));assert.equal(JSON.parse(result.body).ok,true);
  assert.equal(services.row.meta.audio_restored,true);assert.equal(services.row.meta.status,'done');assert.match(services.row.result_url,/henshin-final.mp4$/);assert.equal(services.row.meta.charged,true);
  const media=require('../../lib/henshin/server-media.cjs');await media.withCore(async core=>{
   core.FS.writeFile('finished',services.objects.get(services.row.result_url));const data=media.probe(core,'finished');assert.equal(Number(data.format.duration),5);assert.deepEqual(data.streams.map(s=>s.codec_type),['video','audio']);
  });
  const finalURL=services.row.result_url;await worker.handler(backgroundEvent(services.row.id));assert.equal(services.row.result_url,finalURL);assert.equal(services.row.meta.audio_attempts,1);
 }finally{global.fetch=original;}
});
test('Concurrent server finishers claim the soundtrack only once',async()=>{
 const original=global.fetch,services=finishServices({status:'restoring_audio'});global.fetch=services.fetch;
 try{const worker=require('../../netlify/functions/henshin-finish-background');await Promise.all([worker.handler(backgroundEvent(services.row.id)),worker.handler(backgroundEvent(services.row.id))]);assert.equal(services.row.meta.audio_attempts,1);assert.equal(services.row.meta.audio_restored,true);}finally{global.fetch=original;}
});
test('Duration mismatch never publishes an out-of-sync final video: the user gets the generated video without the original sound',async()=>{
 const original=global.fetch,services=finishServices({status:'restoring_audio',duration:7});global.fetch=services.fetch;
 const generated=services.row.meta.generated_video_url||services.row.result_url;
 try{
  await require('../../netlify/functions/henshin-finish-background').handler(backgroundEvent(services.row.id));
  assert.ok(require('../../lib/henshin/common.cjs').mediaURL(generated));
  assert.equal(services.row.meta.status,'done');
  assert.equal(services.row.result_url,generated);
  assert.doesNotMatch(services.row.result_url,/henshin-final\.mp4$/);
  assert.equal(services.row.meta.audio_fallback,true);
  assert.equal(services.row.meta.audio_restored,true);
  assert.match(services.row.meta.audio_error,/duration differs/);
  assert.equal(services.row.meta.refunded,undefined);
 }finally{global.fetch=original;}
});
test('Transient finishing errors persist a retry job rather than relying on the user page',async()=>{
 const original=global.fetch,services=finishServices({status:'restoring_audio',downloadFailure:true});global.fetch=services.fetch;
 try{await require('../../netlify/functions/henshin-finish-background').handler(backgroundEvent(services.row.id));assert.equal(services.row.meta.status,'audio_retry');assert.equal(services.row.meta.audio_lease_until,0);assert.ok(Date.parse(services.row.meta.audio_retry_at)>Date.now());assert.equal(services.row.result_url,null);}finally{global.fetch=original;}
});
test('Finishing endpoint rejects visitor tokens before reading generation rows',async()=>{
 const original=global.fetch;let calls=0;global.fetch=async()=>{calls++;throw Error('Unexpected read');};
 try{const res=await require('../../netlify/functions/henshin-finish-background').handler({...backgroundEvent('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),headers:{authorization:'Bearer visitor'}});assert.equal(res.statusCode,401);assert.equal(calls,0);}finally{global.fetch=original;}
});
test('Visitor retry requests cannot supply their own finished video URL',async()=>{
 const original=global.fetch,services=finishServices({status:'restoring_audio'});global.fetch=services.fetch;
 try{const res=await require('../../netlify/functions/henshin-result').handler({httpMethod:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({id:services.row.id,result_url:'https://attacker.test/fake.mp4'})});assert.equal(res.statusCode,202);assert.equal(services.row.result_url,null);assert.equal(services.row.meta.audio_restored,undefined);assert.equal(services.jobs.length,1);}finally{global.fetch=original;}
});
test('Scheduled recovery polls and finishes missed callbacks without browser polling',async()=>{
 const original=global.fetch,services=finishServices();global.fetch=services.fetch;
 try{const sweep=await import('../../netlify/functions/henshin-sweep.mjs');const res=await sweep.default(new Request('https://hansora.co/scheduled',{method:'POST',body:JSON.stringify({next_run:new Date().toISOString()})}));assert.equal((await res.json()).dispatched,1);assert.equal(services.jobs.length,1);await require('../../netlify/functions/henshin-finish-background').handler(backgroundEvent(services.jobs[0].id));assert.equal(services.row.meta.audio_restored,true);assert.match(services.row.result_url,/henshin-final.mp4$/);}finally{global.fetch=original;}
});

test('Library deletion rejects visitors, unconfirmed owners and non-template rows',async()=>{
 const original=global.fetch,handler=require('../../netlify/functions/henshin-templates').handler,id='aaaaaaaa-1111-2222-3333-aaaaaaaaaaaa';let reads=0;
 try{
  for(const user of [{id:'owner',email:'visitor@example.com',email_confirmed_at:'today'},{id:'owner',email:common.OWNER}]){
   global.fetch=async raw=>{if(String(raw).includes('/auth/'))return response(user);reads++;throw Error('Unauthorized database access');};
   const result=await handler({httpMethod:'DELETE',headers:{authorization:'Bearer test'},body:JSON.stringify({id})});assert.equal(result.statusCode,403);
  }
  assert.equal(reads,0);
  global.fetch=async raw=>String(raw).includes('/auth/')?response({id:'owner',email:common.OWNER,email_confirmed_at:'today'}):response([]);
  assert.equal((await handler({httpMethod:'DELETE',headers:{authorization:'Bearer test'},body:JSON.stringify({id})})).statusCode,404);
  assert.equal((await handler({httpMethod:'DELETE',headers:{authorization:'Bearer test'},body:'{"id":"malformed"}'})).statusCode,400);
  assert.equal((await handler({httpMethod:'DELETE',headers:{},body:JSON.stringify({id})})).statusCode,401);
 }finally{global.fetch=original;}
});
test('Confirmed owner deletion removes the requested template files and database row',async()=>{
 const original=global.fetch,id='aaaaaaaa-1111-2222-3333-aaaaaaaaaaaa',meta={source_feature:'henshin-template',published:true,source_video_url:url,reference_image_urls:body.image_urls,transformation_prompt:'Change the jacket',mode:'swap',resolution:'1080p'};let saved,deleted=false,files;
 global.fetch=async(raw,options={})=>{
  const u=new URL(raw);if(u.pathname.includes('/auth/'))return response({id:'owner',email:common.OWNER,email_confirmed_at:'today'});
  if(u.pathname.includes('/storage/')){assert.equal(options.method,'DELETE');files=JSON.parse(options.body).prefixes;return response([]);}
  assert.equal(u.searchParams.get('id'),'eq.'+id);assert.equal(u.searchParams.get('user_id'),'eq.owner');assert.equal(u.searchParams.get('provider'),'eq.Henshin Template');assert.equal(u.searchParams.get('meta->>source_feature'),'eq.henshin-template');
  if(options.method==='PATCH'){saved=JSON.parse(options.body);return response([{id,meta:saved.meta}]);}
  if(options.method==='DELETE'){deleted=true;return response([{id}]);}
  return response([{id,meta}]);
 };
 try{const result=await require('../../netlify/functions/henshin-templates').handler({httpMethod:'DELETE',headers:{authorization:'Bearer test'},body:JSON.stringify({id})});assert.equal(result.statusCode,200);assert.equal(saved.meta.published,false);assert.equal(saved.meta.deleting,true);assert.deepEqual(files,['source.mp4','source.png']);assert.equal(deleted,true);}finally{global.fetch=original;}
});

test('The public library lists only published templates and does not retain deleted entries in shared caches',async()=>{
 const original=global.fetch;global.fetch=async raw=>{const u=new URL(raw);assert.equal(u.searchParams.get('provider'),'eq.Henshin Template');assert.equal(u.searchParams.get('meta->>published'),'eq.true');return response([{id:'template',prompt:'Example',result_url:url,meta:{poster_url:body.image_urls[0],aspect_ratio:9/16,source_video_url:url,reference_image_urls:body.image_urls}}]);};
 try{const result=await require('../../netlify/functions/henshin-templates').handler({httpMethod:'GET',headers:{}});assert.equal(result.statusCode,200);assert.equal(result.headers['Cache-Control'],'no-store');const item=JSON.parse(result.body).templates[0];assert.equal(item.poster_url,body.image_urls[0]);assert.equal(item.aspect_ratio,9/16);}finally{global.fetch=original;}
});


test('Video edit accepts no images without inventing an image reference, including templates and provider submission',async()=>{
 const original=global.fetch,services=mockServices();global.fetch=services.fetch;
 try{
  const input={...body,mode:'edit',image_urls:[],prompt:'Make the background blue.',keep_audio:true};
  assert.equal(common.validate(input).cost,7.3);assert.doesNotMatch(common.promptFor(input),/@Image|@Audio/);assert.match(common.promptFor(input),/Make the background blue/);
  for(const mode of ['motion','swap'])assert.throws(()=>common.validate({...input,mode}),/1–30/);
  const {templateInput}=require('../../lib/henshin/templates.cjs');assert.deepEqual(templateInput(input).reference_image_urls,[]);
  const response=await require('../../netlify/functions/run-henshin').handler(event(input));assert.equal(response.statusCode,201);
  assert.deepEqual(services.state().providerInput.media.map(item=>item.type),['reference_video']);assert.doesNotMatch(services.state().providerInput.prompt,/@Image|@Audio/);assert.match(services.state().record.meta.source_audio_url,/source-audio\.m4a$/);
 }finally{global.fetch=original;}
});
test('Library pages return 24 recipes and an explicit next offset, with a separate playback preview',async()=>{
 const original=global.fetch;let observed;
 const rows=Array.from({length:25},(_,i)=>({id:String(i),prompt:'Example',result_url:url,meta:{preview_url:url,source_video_url:url,reference_image_urls:[]}}));
 global.fetch=async raw=>{observed=new URL(raw);return response(rows);};
 try{
  const handler=require('../../netlify/functions/henshin-templates').handler;
  const page=JSON.parse((await handler({httpMethod:'GET',queryStringParameters:{offset:'24'}})).body);
  assert.equal(observed.searchParams.get('offset'),'24');assert.equal(observed.searchParams.get('limit'),'25');assert.equal(page.templates.length,24);assert.equal(page.next_offset,48);assert.equal(page.templates[0].preview_url,url);
  global.fetch=async()=>response(rows.slice(0,2));assert.equal(JSON.parse((await handler({httpMethod:'GET'})).body).next_offset,null);
  assert.equal((await handler({httpMethod:'GET',queryStringParameters:{offset:'-1'}})).statusCode,400);
  assert.throws(()=>require('../../lib/henshin/templates.cjs').templateInput({...body,preview_url:'https://attacker.test/preview.mp4'}));
 }finally{global.fetch=original;}
});

// Lite asks for whole seconds upstream, but delivers the real source length.
test('Lite finishing trims fractional source lengths with and without reconnecting original audio',async()=>{
 for(const keepAudio of [true,false]){
  const original=global.fetch,services=finishServices({status:'restoring_audio',duration:4.5});
  services.row.meta={...services.row.meta,finish_video:true,duration:5,source_audio_url:keepAudio?url:null};global.fetch=services.fetch;
  try{
   const res=await require('../../netlify/functions/henshin-finish-background').handler(backgroundEvent(services.row.id));
   assert.equal(JSON.parse(res.body).ok,true);assert.equal(services.row.meta.status,'done');assert.equal(services.row.meta.audio_restored,true);
   const bytes=services.objects.get(services.row.result_url);assert.ok(bytes);
   await require('../../lib/henshin/server-media.cjs').withCore(async core=>{core.FS.writeFile('finished.mp4',bytes);const report=require('../../lib/henshin/server-media.cjs').probe(core,'finished.mp4');assert.ok(Math.abs(Number(report.format.duration)-4.5)<.15);assert.ok(report.streams.some(s=>s.codec_type==='audio'));});
  }finally{global.fetch=original;}
 }
});
test('A HappyWan result a few frames short is stretched back to the source length, so the lips stay with the original sound',async()=>{
 const media=require('../../lib/henshin/server-media.cjs'),source=fs.readFileSync('test/henshin/fixtures/source.mp4'),original=global.fetch;
 const [short,seconds]=await media.withCore(async core=>{core.FS.writeFile('source',source);const full=Number(media.probe(core,'source').streams.find(s=>s.codec_type==='video').duration);assert.equal(core.exec('-i','source','-an','-t',String(full-.125),'-c:v','libx264','-preset','ultrafast','short.mp4'),0);return [Buffer.from(core.FS.readFile('short.mp4')),full];});
 let saved;const at=name=>url.replace(/[^/]+$/,name);
 global.fetch=async(raw,options={})=>{const path=String(raw);if(options.method==='POST'){saved=Buffer.from(options.body);return response({});}return new Response(path.endsWith('short.mp4')?short:source);};
 try{
  for(const [model,stretched]of [['happywan',true],['doubao-seedance-2.5-face',false]]){
   await media.restoreSoundtrack({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',user_id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',meta:{model,generated_video_url:at('short.mp4'),source_audio_url:at('audio.mp4'),source_video_duration:seconds,duration:Math.ceil(seconds),finish_video:true}});
   await media.withCore(async core=>{core.FS.writeFile('final.mp4',saved);const streams=media.probe(core,'final.mp4').streams,video=Number(streams.find(s=>s.codec_type==='video').duration);assert.ok(streams.some(s=>s.codec_type==='audio'));assert.equal(Math.abs(video-seconds)<.05,stretched,`${model} ${video} of ${seconds}`);});
  }
 }finally{global.fetch=original;}
});
