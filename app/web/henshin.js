(() => {
 'use strict';
 const i18n=window.HenshinI18n,t=i18n?.t||((key,values={})=>key.replace(/\{([a-z]+)\}/g,(m,k)=>Object.hasOwn(values,k)?String(values[k]):m));
 const $=id=>document.getElementById(id), config=window.HenshinConfig;
 const sb=window.__HANSORA_SB__||window.supabase.createClient(config.url,config.key);window.__HANSORA_SB__=sb;
 const OWNER='hansora.ai.bot@gmail.com';
 let source=null,seconds=0,sourceURL='',images=[],resolution='1080p',mode='motion',filter='all',busy=false,rows=[],refreshing=false,sessionUser='',uploadingTemplate=false;
 let sourceSelection=0,sourcePending=false,imagePending=0,imageChain=Promise.resolve(),activePreview=null,submission=null,submissionId=null,libraryOwner=false,libraryObserver=null,templatePromise=null,libraryEpoch=0;
 let henshinModel='lite';const activeDownloads=new Set();
 let copyReset=null;
 function resetCopy(){clearTimeout(copyReset);copyReset=null;$('previewCopy').textContent=t('Copy prompt');}
 const CACHE_KEY='hansora:henshin-templates:v2';let templateCache=null,libraryMoreBusy=false;
 try{templateCache=JSON.parse(sessionStorage.getItem(CACHE_KEY)||'null');if(!Array.isArray(templateCache?.templates))templateCache=null;}catch{}
 function cacheTemplates(templates,nextOffset=null){templateCache={templates,nextOffset,at:Date.now()};try{sessionStorage.setItem(CACHE_KEY,JSON.stringify(templateCache));}catch{}}
 function libraryChanged(){libraryEpoch++;templateCache=null;try{sessionStorage.removeItem(CACHE_KEY);}catch{}Promise.resolve(templatePromise).catch(()=>{}).then(()=>{if(!$('libraryView').hidden)loadTemplates();});}
 window.addEventListener('storage',e=>{if(e.key==='hansora:henshin-templates-changed')libraryChanged();});
 window.addEventListener('pageshow',e=>{if(e.persisted)libraryChanged();});
 async function templatePage(offset=0){
  const s=await session(),isOwner=owner(s);
  const r=await fetch('/.netlify/functions/henshin-templates?offset='+offset+(isOwner?'&pending=1':''),{cache:'no-store',signal:AbortSignal.timeout(12000),headers:isOwner?{Authorization:'Bearer '+s.access_token}:{}}),data=await r.json();
  if(!r.ok||!data.ok||!Array.isArray(data.templates))throw Error(data.error||t('Could not load the trendy examples.'));return data;
 }
 function fetchTemplates(){
  if(templatePromise)return templatePromise;const epoch=++libraryEpoch;
  templatePromise=templatePage().then(data=>{if(epoch===libraryEpoch)cacheTemplates(data.templates,data.next_offset??null);return templateCache?.templates||data.templates;}).finally(()=>{templatePromise=null;});return templatePromise;
 }
 // Actual viewport visibility controls playback; nearby videos only load metadata.
 function viewportPlayback(container,view){
  const visible=new Set(),nearby=new Set();
  function sync(){
   const enabled=!document.hidden&&!view.hidden&&!$('previewDialog').open;
   const animate=enabled&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   container.querySelectorAll('video').forEach(video=>{
    const onscreen=visible.has(video),near=nearby.has(video)||onscreen;
    if(enabled&&near){
     video.preload=onscreen?'auto':'metadata';
     if(!video.getAttribute('src'))video.src=video.dataset.src;
     if(animate&&onscreen){if(video.paused)video.play().catch(()=>{});}else video.pause();
    }else if(video.getAttribute('src')){video.pause();video.removeAttribute('src');video.load();}
   });
  }
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){if(entry.isIntersecting&&entry.intersectionRatio>0)visible.add(entry.target);else visible.delete(entry.target);}sync();
  },{threshold:0});
  const preloadObserver=new IntersectionObserver(entries=>{
   for(const entry of entries){if(entry.isIntersecting)nearby.add(entry.target);else nearby.delete(entry.target);}sync();
  },{root:matchMedia('(max-width:740px)').matches?null:view,rootMargin:'300px 0px',threshold:0});
  return {sync,observe(video){observer.observe(video);preloadObserver.observe(video);},unobserve(video){observer.unobserve(video);preloadObserver.unobserve(video);visible.delete(video);nearby.delete(video);},disconnect(){observer.disconnect();preloadObserver.disconnect();visible.clear();nearby.clear();}};
 }
 const historyPlayback=viewportPlayback($('resultsList'),$('historyView'));
 function syncLibraryPlayback(){libraryObserver?.sync();historyPlayback.sync();}
 const resultRatios=new Map();let resultLayoutFrame=0;
 function layoutResults(){
  const list=$('resultsList');if(!list.clientWidth||$('historyView').hidden)return;
  const gap=parseFloat(getComputedStyle(list).getPropertyValue('--result-gap'))||16;
  const sizes=Array.from(list.children,card=>[card,Math.ceil(card.getBoundingClientRect().height+gap)]);
  for(const [card,span]of sizes){const value=String(span);if(card.style.getPropertyValue('--result-span')!==value)card.style.setProperty('--result-span',value);}
 }
 function scheduleResultLayout(){if(resultLayoutFrame)return;resultLayoutFrame=requestAnimationFrame(()=>{resultLayoutFrame=0;layoutResults();});}
 const resultResizeObserver=new ResizeObserver(scheduleResultLayout);resultResizeObserver.observe($('resultsList'));
 async function loadMoreTemplates(){
  if(libraryMoreBusy||templateCache?.nextOffset==null)return;
  libraryMoreBusy=true;$('libraryMore').disabled=true;const epoch=libraryEpoch,offset=templateCache.nextOffset;
  try{
   const data=await templatePage(offset);if(epoch!==libraryEpoch)return;
   const seen=new Set(templateCache.templates.map(t=>t.id)),added=data.templates.filter(t=>!seen.has(t.id));
   cacheTemplates([...templateCache.templates,...added],data.next_offset??null);renderTemplates(added,true);$('templateStatus').textContent='';
  }catch(e){$('templateStatus').textContent=t('Could not load more templates. Please try again.');}
  finally{libraryMoreBusy=false;$('libraryMore').disabled=false;}
 }
 const closeIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
 const owner=s=>!!(s?.user.email_confirmed_at&&s.user.email?.toLowerCase()===OWNER);
 const hero=$('heroVideo');hero.src=config.heroVideoURL;
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)hero.play().catch(()=>{});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){hero.pause();syncLibraryPlayback();}else{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)hero.play().catch(()=>{});syncLibraryPlayback();}});
 const rates=window.HappyWanPricing.rates;
 function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
 function quote(duration=seconds,quality=resolution,model=henshinModel){return model==='lite'?window.Magi25Pricing.quoteLite({inputSeconds:duration}):window.HappyWanPricing.quote({resolution:quality,inputSeconds:duration,edit:true});}
 function cost(){return seconds?quote().displayedCredits:0;}
 function imageLimit(){return henshinModel==='lite'?10:30;}
 function selectHenshinModel(model){if(busy)return;const before=henshinModel;henshinModel=model==='standard'?'standard':'lite';$('henshinModelLabel').textContent=henshinModel==='lite'?'Henshin Lite':'Henshin';$('prompt').maxLength=henshinModel==='lite'?8000:18000;for(const quality of ['480p','720p'])document.querySelector(`[data-resolution="${quality}"]`).hidden=henshinModel==='lite';if(henshinModel==='lite')document.querySelector('[data-resolution="1080p"]').click();else if(before==='lite')document.querySelector('[data-resolution="720p"]').click();if(images.length>imageLimit())$('imageStatus').textContent=t('Remove extra images to use Henshin Lite (up to 10).');else if($('imageStatus').textContent===t('Remove extra images to use Henshin Lite (up to 10).'))$('imageStatus').textContent='';document.querySelectorAll('[data-henshin-model]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.henshinModel===henshinModel)));renderImages();update();}
 $('henshinModelButton').onclick=()=>{if(!busy)$('henshinModelDialog').showModal();};$('henshinModelClose').onclick=()=>$('henshinModelDialog').close();for(const button of document.querySelectorAll('[data-henshin-model]'))button.onclick=()=>{selectHenshinModel(button.dataset.henshinModel);$('henshinModelDialog').close();};
 function update(){ $('cost').hidden=!seconds; $('cost').textContent=seconds?(i18n?.credits(cost())||`${cost()} credits`):'';$('generate').disabled=busy||sourcePending||imagePending>0||!source||!seconds||(mode!=='edit'&&!images.length)||images.length>imageLimit();$('imagesAddEmpty').querySelector('small').textContent=mode==='edit'?t('Optional · up to {n} reference images',{n:imageLimit()}):t('Up to {n} reference images',{n:imageLimit()}); }
 async function session(){return (await sb.auth.getSession()).data.session;}
 function submissionTiming(s,runId,model,bytes,started=performance.now()){
  let phase='preparing',phaseStarted=started,finished=false;
  // Operational timings share the existing authenticated event store. Never
  // include prompts, media URLs, filenames or tokens in the recorded details.
  function report(outcome,extra={}){
   try{
    if(localStorage.getItem('hansora.analytics.consent.v1')==='rejected')return;
    const now=performance.now(),details={outcome,phase,elapsed_ms:Math.round(now-started),phase_ms:Math.round(now-phaseStarted),model,source_bytes:bytes,...extra};
    void fetch(config.url+'/rest/v1/click_events',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',apikey:config.key,Authorization:'Bearer '+s.access_token,Prefer:'return=minimal'},body:JSON.stringify({user_id:s.user.id,event_name:'click',element_type:'henshin_submission',element_id:runId,element_label:JSON.stringify(details),page_path:location.pathname,device_type:matchMedia('(max-width: 900px)').matches?'mobile':'desktop'})}).catch(()=>{});
   }catch{}
  }
  const timers=[60000,180000].map(ms=>setTimeout(()=>{if(!finished)report('slow',{threshold_ms:ms});},ms));
  const left=()=>{if(!finished)report('page_left');};window.addEventListener('pagehide',left);
  report('started');
  return {
   next(next,extra={}){if(finished)return;report('phase_complete',extra);phase=next;phaseStarted=performance.now();},
   finish(outcome,extra={}){if(finished)return;finished=true;timers.forEach(clearTimeout);window.removeEventListener('pagehide',left);report(outcome,extra);}
  };
 }
 async function request(route,body,method='POST'){
  const s=await session();if(!s) throw Error(t('Sign in first.'));
  const r=await fetch('/.netlify/functions/'+route,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token},body:JSON.stringify(body)});
  let data;try{data=await r.json();}catch{throw Error(t('The server took too long to answer. Check History in a minute. If the video is not there, nothing was charged; please try again.'));}if(!r.ok||!data.ok){if(route==='run-henshin'&&r.status===409&&Number.isFinite(data.input_seconds)){seconds=data.input_seconds;update();}throw Error(data.error||t('Request failed.'));}return data;
 }
 async function upload(file){try{const result=await window.kieUploadBridge.upload(file,{bucket:'video',timeoutMs:300000});if(!result.publicUrl)throw Error(t('Upload returned no file URL.'));return result.publicUrl;}catch(e){throw Error(t('Could not upload “{name}”. {error}',{name:file.name,error:t(/timeout|network|aborted|failed_0/.test(e.message)?t('Check your connection and try again.'):e.message||t('Please try again.'))}));}}
 async function setSource(file){
  if(busy) return;
  if(!file)return;
  const selection=++sourceSelection;sourcePending=true;$('videoStatus').textContent=t('Reading video…');update();
  try {
   const prepared=await window.HenshinMedia.prepareVideo(file),d=prepared.seconds;
   if(selection!==sourceSelection)return;
   if(sourceURL) URL.revokeObjectURL(sourceURL);
   source=prepared.file;seconds=d;sourceURL=URL.createObjectURL(source);$('sourceVideo').src=sourceURL;
   $('sourceName').textContent=`${file.name} · ${i18n?.seconds(d)||d.toFixed(2)+'s'}`;$('sourcePreview').hidden=false;$('videoDrop').hidden=true;$('videoStatus').textContent='';status('');return true;
  }catch(e){if(selection===sourceSelection)$('videoStatus').textContent=t(e.message);return false;}finally{if(selection===sourceSelection)sourcePending=false;update();}
 }
 function clearSource(){if(busy)return;sourceSelection++;sourcePending=false;source=null;seconds=0;if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL='';$('sourceVideo').removeAttribute('src');$('sourceVideo').load();$('videoInput').value='';$('sourcePreview').hidden=true;$('videoDrop').hidden=false;$('videoStatus').textContent='';update();}
 function addImages(files){
  if(busy)return;
  imagePending++;update();
  imageChain=imageChain.then(async()=>{
   const errors=[];$('imageStatus').textContent=t('Preparing reference images…');
   for(const input of files){if(images.length>=imageLimit()){errors.push(t('You can add up to {n} references. Remove one to add another.',{n:imageLimit()}));break;}try{const file=await window.HenshinMedia.prepareImage(input);images.push({file,url:URL.createObjectURL(file)});renderImages();}catch(e){errors.push(`“${input.name}”: ${t(e.message)||t('Could not read this image.')}`);}}
   $('imageStatus').textContent=errors.join(' ');
  }).catch(e=>{$('imageStatus').textContent=t(e.message);}).finally(()=>{imagePending--;renderImages();update();});return imageChain;
 }
 function renderImages(){
  const grid=$('imageGrid');grid.replaceChildren();grid.hidden=!images.length;$('imagesAddEmpty').hidden=!!images.length;
  $('imagesDrop').classList.toggle('has-images',!!images.length);
  if(!images.length)return;
  const add=document.createElement('button');add.type='button';add.className='image-add-tile';add.setAttribute('aria-label',t('Add reference images'));add.title=t('Add reference images');add.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';add.disabled=busy||images.length>=imageLimit();add.onclick=()=>{if(!busy&&images.length<imageLimit())$('imagesInput').click();};grid.append(add);
  images.forEach((item,index)=>{const tile=document.createElement('div'),img=document.createElement('img'),remove=document.createElement('button');tile.className='image-reference-tile';img.src=item.url;img.alt=t('Reference {n}',{n:index+1});remove.type='button';remove.innerHTML=closeIcon;remove.setAttribute('aria-label',t('Remove reference {n}',{n:index+1}));remove.onclick=()=>{if(busy)return;URL.revokeObjectURL(item.url);images.splice(index,1);if(images.length<=imageLimit()&&$('imageStatus').textContent===t('Remove extra images to use Henshin Lite (up to 10).'))$('imageStatus').textContent='';renderImages();update();};tile.append(img,remove);grid.append(tile);});
 }
 function drop(id,input,handle){
  const el=$(id);if(el.tagName==='BUTTON')el.onclick=()=>$(input).click();$(input).onchange=e=>{const files=Array.from(e.target.files);e.target.value='';handle(files);};
  for(const name of ['dragenter','dragover'])el.addEventListener(name,e=>{e.preventDefault();el.classList.add('drag');});
  for(const name of ['dragleave','drop'])el.addEventListener(name,e=>{e.preventDefault();el.classList.remove('drag');});
  el.addEventListener('drop',e=>handle(Array.from(e.dataTransfer.files)));
 }
 drop('videoDrop','videoInput',files=>setSource(files[0]));drop('imagesDrop','imagesInput',addImages);$('clearVideo').onclick=clearSource;$('imagesAddEmpty').onclick=()=>{if(!busy)$('imagesInput').click();};
 for(const button of document.querySelectorAll('[data-resolution]'))button.onclick=()=>{if(busy||(henshinModel==='lite'&&button.dataset.resolution!=='1080p'))return;resolution=button.dataset.resolution;document.querySelectorAll('[data-resolution]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});update();};
 for(const button of document.querySelectorAll('[data-mode]'))button.onclick=()=>{if(busy)return;mode=button.dataset.mode;document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});update();};
 {const wanted=new URLSearchParams(location.search).get('mode');if(['motion','swap','edit'].includes(wanted))document.querySelector(`[data-mode="${wanted}"]`).click();}
 for(const button of document.querySelectorAll('[data-filter]'))button.onclick=()=>{filter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});renderResults();};
 const modeName=value=>({motion:t('Motion transfer'),swap:t('Object replace'),edit:t('Video edit')}[value]||t('Motion transfer'));
 const iconPaths={preview:'<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3"/>',recreate:'<path d="M4 10a8 8 0 0 1 13.7-4.7L20 7.5M20 3v4.5h-4.5M20 14a8 8 0 0 1-13.7 4.7L4 16.5M4 21v-4.5h4.5"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M5 21h14"/>'};
 function decorate(button,kind,label){button.dataset.action=kind;button.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[kind]}</svg>`;button.setAttribute('aria-label',label);button.title=label;return button;}
 function preview(item){
  resetCopy();
  $('templatesList').querySelectorAll('video').forEach(v=>v.pause());$('resultsList').querySelectorAll('video').forEach(v=>v.pause());
  activePreview=typeof item==='string'?{video_url:item,title:t('Video preview')}:item;
  const data=activePreview;$('previewVideo').setAttribute('aria-label',t('Result video'));$('previewVideo').src=data.video_url;$('previewTitle').textContent=t(data.title)||'Henshin';
  $('previewPrompt').textContent=data.prompt||t('No additional prompt.');$('previewModel').textContent=data.model_label||'Henshin · '+modeName(data.mode);$('previewQuality').textContent=data.resolution||'—';
  $('previewStatus').textContent='';$('previewAssets').replaceChildren();
  if(data.source_video_url){
   const box=document.createElement('div'),button=document.createElement('button'),v=document.createElement('video'),label=document.createElement('span');
   button.type='button';button.className='source-asset-button';button.setAttribute('aria-label',t('Preview source video'));button.setAttribute('aria-pressed','false');
   v.src=data.source_video_url;v.muted=true;v.playsInline=true;v.preload='metadata';v.setAttribute('aria-hidden','true');
   const play=document.createElement('span');play.className='source-asset-play';play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 11 7-11 7z"/></svg>';
   button.append(v,play);label.textContent=t('Source video');button.onclick=()=>{
    const showing=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(showing));
    button.setAttribute('aria-label',showing?t('Return to result video'):t('Preview source video'));label.textContent=showing?t('View result'):t('Source video');
    $('previewVideo').src=showing?data.source_video_url:data.video_url;$('previewVideo').setAttribute('aria-label',showing?t('Original source video'):t('Result video'));$('previewVideo').play().catch(()=>{});
   };
   box.append(button,label);$('previewAssets').append(box);
  }
  for(const [i,url] of (data.image_urls||[]).entries()){const box=document.createElement('div'),img=document.createElement('img'),label=document.createElement('span');img.src=url;img.alt=t('Reference {n}',{n:i+1});label.textContent=t('Image {n}',{n:i+1});box.append(img,label);$('previewAssets').append(box);}
  $('previewRecreate').hidden=!data.source_video_url;$('previewDialog').showModal();syncLibraryPlayback();$('previewVideo').play().catch(()=>{});
 }
 $('previewClose').onclick=()=>$('previewDialog').close();
 $('previewDialog').addEventListener('close',()=>{resetCopy();$('previewDialog').querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});activePreview=null;syncLibraryPlayback();});
 $('previewCopy').onclick=async()=>{const item=activePreview;if(!item)return;try{await navigator.clipboard.writeText(item.prompt||'');if(activePreview!==item)return;clearTimeout(copyReset);$('previewCopy').textContent=t('Copied');$('previewStatus').textContent=t('Prompt copied.');copyReset=setTimeout(resetCopy,2500);}catch{if(activePreview===item)$('previewStatus').textContent=t('Select the prompt text to copy it.');}};
 $('previewRecreate').onclick=async()=>{const button=$('previewRecreate');button.disabled=true;try{await recreate(activePreview);$('previewDialog').close();}catch(e){$('previewStatus').textContent=t(e.message);}finally{button.disabled=false;}};
 $('previewDownload').onclick=()=>activePreview&&download(activePreview.video_url,$('previewDownload'));
 for(const [id,kind,label]of [['previewRecreate','recreate',t('Recreate')],['previewDownload','download',t('Download')]]){const b=$(id);decorate(b,kind,label);const span=document.createElement('span');span.textContent=label;b.append(span);}
 function resultState(row){
  const m=row.meta||{},lite=isHenshin(row)&&m.henshin_model==='lite'&&m.audio_strategy!=='original';
  const recovered=lite&&!m.refunded&&['restoring_audio','audio_retry','audio_failed'].includes(m.status)?m.generated_video_url:null;
  const videoURL=row.result_url||recovered,finishRequired=!lite&&isHenshin(row)&&(m.source_audio_url||m.finish_video)&&!m.audio_restored;
  const audioPending=!!(finishRequired&&(m.generated_video_url||row.result_url));
  const failed=/fail|error|reject|cancel/.test(m.status||'')&&!recovered,ready=!!videoURL&&!finishRequired&&!failed;
  const stage=/queued/.test(m.status||'')?'queued':!m.task_id||/requesting|uploading|preparing/.test(m.status||'')?'requesting':'generating';
  return {videoURL,ready,failed,audioPending,audioFailed:!lite&&m.status==='audio_failed',stage,label:t(stage==='queued'?'In Queue':stage==='requesting'?'Processing request…':'Generating')};
 }
 function rowDetails(row){
  const m=row.meta||{},input=m.request_input||m.diagnostic?.request_input||m.diagnostic?.client||{};
  const name=m.henshin_model==='lite'?'Henshin Lite':'Henshin';
  return {henshin_model:isHenshin(row)?m.henshin_model||'standard':undefined,title:isHenshin(row)?name+' · '+modeName(m.mode):'Seedance 2.5',model_label:isHenshin(row)?name+' · '+modeName(m.mode):'Seedance 2.5',video_url:resultState(row).videoURL,
   source_video_url:m.video_url||m.reference_video_urls?.[0]||input.reference_video_urls?.[0],image_urls:m.reference_image_urls||input.reference_image_urls||[],
   prompt:isHenshin(row)?m.user_prompt||'':m.user_prompt??row.prompt??'',mode:m.mode||'motion',resolution:m.resolution||input.resolution||'720p',keep_audio:m.keep_audio!==false};
 }
 function orient(card,ratio){
  const r=Number(ratio);card.classList.toggle('result-landscape',r>1.1);card.classList.toggle('result-square',r>=.9&&r<=1.1);card.classList.toggle('result-portrait',!r||r<.9);
 }
 function savedRatio(meta){
  const value=meta.aspect_ratio||meta.request_input?.aspect_ratio||meta.diagnostic?.client?.aspect_ratio||'';
  const parts=String(value).match(/^(\d+(?:\.\d+)?)[:x/]([\d.]+)$/);return parts?Number(parts[1])/Number(parts[2]):0;
 }
 function generationStage(stage,label){const box=document.createElement('div');box.className='generation-stage';box.dataset.stage=stage;box.innerHTML='<div class="generation-stage-icon" aria-hidden="true"><span class="request-loading-spinner"></span><span class="generation-stage-core"></span></div><div class="generation-stage-label"></div>';box.querySelector('.generation-stage-label').textContent=label;return box;}
 function isHenshin(row){return row.meta?.source_feature==='henshin'&&!row.meta?.tool_feature;}
 function isSeedance(row){return row.meta?.engine==='seedance-2.5'||row.provider==='Seedance 2.5';}
 function action(label,fn){const button=document.createElement('button');button.textContent=label;button.onclick=fn;return button;}
 function downloadAction(url){const button=decorate(action('',event=>download(url,event.currentTarget)),'download',t('Download'));if(activeDownloads.has(url)){button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML='<svg class="download-spinner" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>';}return button;}
 async function download(url,button){if(button?.disabled||activeDownloads.has(url))return;activeDownloads.add(url);const original=button?.innerHTML,start=Date.now();if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML='<svg class="download-spinner" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>';}try{const r=await fetch(url);if(!r.ok)throw Error();const blobURL=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=blobURL;a.download='hansora-henshin.mp4';a.click();setTimeout(()=>URL.revokeObjectURL(blobURL),1000);}catch{window.open(url,'_blank','noopener');}finally{await new Promise(resolve=>setTimeout(resolve,Math.max(0,500-(Date.now()-start))));activeDownloads.delete(url);if(button){button.innerHTML=original;button.disabled=false;button.removeAttribute('aria-busy');}renderResults();}}
 function renderResults(){
  historyPlayback.disconnect();resultResizeObserver.disconnect();
  $('resultsList').querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});
  $('resultsList').replaceChildren();const visible=rows.filter(row=>filter==='all'||(filter==='henshin'?isHenshin(row):isSeedance(row)));$('empty').hidden=visible.length>0||!!submission;
  if(submission&&!visible.some(row=>row.id===submissionId)){const card=document.createElement('article');card.className='result result-portrait';card.append(generationStage(submission,t(submission==='generating'?'Generating':'Processing request…')));$('resultsList').append(card);}
  for(const row of visible){
   const meta=row.meta||{},{videoURL,ready,failed,audioPending,audioFailed,stage,label}=resultState(row),card=document.createElement('article'),details=rowDetails(row);card.className='result';card.dataset.generationId=row.id;orient(card,resultRatios.get(row.id)||savedRatio(meta));
   const media=document.createElement('div');media.className='result-media';card.append(media);
   const chip=document.createElement('span');chip.className='result-status-chip'+(ready?' ready':failed?' failed':'');chip.textContent=ready?t('Ready'):failed?t('Failed'):audioPending?t(meta.source_audio_url?'Restoring audio':'Finishing video…'):label;media.append(chip);
   if(ready){
    const video=document.createElement('video');video.dataset.src=videoURL;const tapPreview=matchMedia('(max-width:740px),(hover:none)').matches;video.controls=!tapPreview;video.muted=true;video.loop=true;video.playsInline=true;video.preload='none';if(tapPreview){video.tabIndex=0;video.setAttribute('role','button');video.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();video.pause();preview(details);}};}video.setAttribute('aria-label',t('{title} result',{title:details.title}));
    video.addEventListener('loadedmetadata',()=>{if(video.videoWidth&&video.videoHeight){const ratio=video.videoWidth/video.videoHeight;resultRatios.set(row.id,ratio);orient(card,ratio);scheduleResultLayout();}});
    video.onclick=event=>{if(!tapPreview&&event.clientY>=video.getBoundingClientRect().bottom-52)return;event.preventDefault();video.pause();preview(details);};
    media.append(video);const open=action(t('Open preview'),()=>{video.pause();preview(details);});open.className='result-preview-open';media.append(open);
   }
   else if(failed){const box=document.createElement('div');box.className='result-failed-state';const symbol=document.createElement('span');symbol.className='result-failed-icon';symbol.innerHTML=closeIcon;const label=document.createElement('strong');label.textContent=t('Generation failed');box.append(symbol,label);media.append(box);}
   else{const audio=audioPending&&(meta.generated_video_url||row.result_url);media.append(generationStage(audio?'requesting':stage,audio?t(meta.source_audio_url?'Restoring original audio…':'Finishing video…'):label));}
   const body=document.createElement('div');body.className='result-body';const head=document.createElement('div');head.className='result-head';const title=document.createElement('strong');title.textContent=details.title;const kind=document.createElement('span');kind.textContent=t('VIDEO');head.append(title,kind);
   const prompt=document.createElement('p');prompt.className='result-prompt';prompt.textContent=details.prompt||t('Character transformation using your references');prompt.title=details.prompt||'';
   const bottom=document.createElement('div');bottom.className='result-bottom';const state=document.createElement('span');state.className='result-state'+(ready?' ready':failed?' failed':'');state.textContent=chip.textContent;state.title=new Date(row.created_at||Date.now()).toLocaleString(i18n?.language||'en');const actions=document.createElement('div');actions.className='result-actions';bottom.append(state,actions);body.append(head,prompt,bottom);card.append(body);
   if(ready){actions.append(decorate(action('',()=>preview(details)),'preview',t('Preview')));if(details.source_video_url)actions.append(decorate(action('',async()=>{try{await recreate(details);}catch(e){status(t(e.message),true);}}),'recreate',t('Recreate')));actions.append(downloadAction(videoURL));}
   if(audioFailed)actions.append(action(t('Retry audio'),async()=>{try{await request('henshin-result',{id:row.id});await refresh();}catch(e){status(t(e.message),true);}}),action(t('Preview generated video'),()=>preview({...details,video_url:meta.generated_video_url||row.result_url})));
   $('resultsList').append(card);
  }
  resultResizeObserver.observe($('resultsList'));$('resultsList').querySelectorAll('.result').forEach(card=>resultResizeObserver.observe(card));
  layoutResults();$('resultsList').querySelectorAll('video').forEach(video=>historyPlayback.observe(video));
 }
 // First visit with no history: show the template library instead of an empty list. Decided once; a tab click wins.
 const startParams=new URLSearchParams(location.search);let autoView=!startParams.has('template')&&startParams.get('preset')!=='1';
 function autoPickView(){if(!autoView||busy||submission)return;autoView=false;if(!rows.length&&!$('historyView').hidden)openLibrary();}
 async function refresh(){
  if(refreshing)return;refreshing=true;
  try{
   const s=await session();
   if(!s){rows=[];sessionUser='';renderResults();autoPickView();return;}
   if(sessionUser!==s.user.id){rows=[];sessionUser=s.user.id;}
   const {data,error}=await sb.from('user_generations').select('id,provider,prompt,result_url,meta,created_at').eq('user_id',s.user.id).eq('kind','video').order('created_at',{ascending:false}).limit(100);
   if(error)throw error;rows=(data||[]).filter(row=>isHenshin(row)||isSeedance(row));
   // Resume shared KIE checking after navigation or a browser reload.
   await Promise.allSettled(rows.filter(row=>!row.result_url&&row.meta?.task_id&&(!/fail|reject|cancel/.test(row.meta?.status||'')||(row.meta.henshin_model==='lite'&&row.meta.status==='audio_failed'))).map(async row=>{
    const qs=new URLSearchParams({uid:s.user.id,run_id:row.meta.run_id,taskId:row.meta.task_id});const checker=isHenshin(row)?'henshin-check':(row.meta.source==='reapi'?'reapi-check':'kie-check');const r=await fetch('/.netlify/functions/'+checker+'?'+qs,{cache:'no-store',headers:{Authorization:'Bearer '+s.access_token}});const data=await r.json();const url=data.result_url||data.video_url||data.urls?.[0];if(url)row.result_url=url;if(data.meta)row.meta=data.meta;if(data.failed)row.meta.status='failed';
   }));renderResults();autoPickView();
  }catch(e){status(t('Could not load recent generations.')+' '+t(e.message),true);}finally{refreshing=false;}
 }
 $('generate').onclick=async()=>{
  if(busy||sourcePending||imagePending>0||!source||(mode!=='edit'&&!images.length)||!seconds)return;
  const clickedAt=performance.now();
  const s=await session();if(!s){status(t('Sign in to generate.'),true);window.HansoraHeader?.openAuth?.();return;}
  busy=true;setView('history');submission='requesting';submissionId=null;renderResults();update();
  const input=source,refs=images.map(i=>i.file),duration=seconds,quality=resolution,selectedModel=henshinModel,chosenMode=mode,prompt=$('prompt').value,preserve=$('keepAudio').checked;
  const runId=crypto.randomUUID(),timing=submissionTiming(s,runId,selectedModel,input.size,clickedAt);
  try{
   status(t('Processing request…'));const prepared=await window.HenshinMedia.compress(input,{maxMB:selectedModel==='lite'?48:100,passthrough:selectedModel==='lite'});
   timing.next('uploading',{prepared_bytes:prepared.size});
   const videoURL=await upload(prepared),imageURLs=[];for(const file of refs) imageURLs.push(await upload(file));
   timing.next('submitting');
   setView('history');
   const data=await request('run-henshin',{run_id:runId,henshin_model:selectedModel,video_url:videoURL,image_urls:imageURLs,keep_audio:preserve,source_video_duration:duration,resolution:quality,mode:chosenMode,prompt,expected_credits:quote(duration,quality,selectedModel).displayedCredits});
   timing.finish(data.taskId?'accepted':'confirmation_pending',{row_id:data.row_id||null});
   if(data.credits!==undefined)window.HansoraHeader?.setCredits?.(data.credits);
   submissionId=data.row_id||null;submission=data.taskId?'generating':'requesting';renderResults();
   window.HansoraHeader?.startCreditsPolling?.(90000,1500);status(t(data.taskId?'Generating':'Processing request…'));await refresh();
  }catch(e){timing.finish('failed');status(t(e.message),true);}finally{busy=false;submission=null;submissionId=null;renderResults();update();}
 };
 async function recreate(item){
  if(busy||sourcePending||imagePending>0)throw Error(t('Wait for the current upload or request to finish.'));
  if(!item?.source_video_url)throw Error(t('This video has no saved source.'));
  const selection=++sourceSelection;
  const fetchFile=async(url,name,type)=>{const r=await fetch(url);if(!r.ok)throw Error(t('Could not load a saved reference.'));const blob=await r.blob();return new File([blob],name,{type:blob.type||type});};
  const input=await fetchFile(item.source_video_url,(item.title||'Template')+'.mp4','video/mp4');
  if((item.image_urls||[]).length>30)throw Error(t('Too many reference images.'));
  const refs=[];for(const [i,url]of (item.image_urls||[]).entries())refs.push(await window.HenshinMedia.prepareImage(await fetchFile(url,'reference-'+(i+1)+'.png','image/png')));
  if(busy||selection!==sourceSelection)throw Error(t('Source selection changed. Try Recreate again.'));
  if(!await setSource(input))throw Error($('videoStatus').textContent||t('Could not load the source video.'));
  images.forEach(i=>URL.revokeObjectURL(i.url));images=refs.map(file=>({file,url:URL.createObjectURL(file)}));renderImages();
  selectHenshinModel(item.henshin_model||'lite');$('prompt').value=item.prompt||'';document.querySelector(`[data-mode="${['motion','swap','edit'].includes(item.mode)?item.mode:'motion'}"]`).click();document.querySelector(`[data-resolution="${Object.hasOwn(rates,item.resolution)?item.resolution:'720p'}"]`).click();$('keepAudio').checked=item.keep_audio!==false;
  setView('history');status(refs.length||mode==='edit'?t('Loaded. Your video and prompt are ready.'):t('Motion loaded. Add your references to continue.'));update();
  $('composerScroll').scrollTop=0;if(matchMedia('(max-width:740px)').matches)$('sourcePreview').scrollIntoView({behavior:'smooth',block:'center'});
 }
 function setView(view){
  const library=view==='library',wasLibrary=!$('libraryView').hidden;
  $('libraryView').hidden=!library;$('historyView').hidden=library;
  for(const [id,active] of [['templatesOpen',library],['historyOpen',!library]]){$(id).classList.toggle('active',active);$(id).setAttribute('aria-selected',String(active));$(id).tabIndex=active?0:-1;}
  if(!library&&wasLibrary){layoutResults();scheduleResultLayout();}
  syncLibraryPlayback();
 }
 function openLibrary(){
  setView('library');const loading=loadTemplates();
  session().then(s=>{const isOwner=owner(s),changed=isOwner!==libraryOwner;libraryOwner=isOwner;$('ownerControls').hidden=!isOwner;if(changed&&templateCache&&!$('libraryView').hidden)renderTemplates(templateCache.templates);}).catch(()=>{$('ownerControls').hidden=true;});
  return loading;
 }
 function libraryEmpty(title,description){
  const box=document.createElement('div');box.className='library-empty';
  const heading=document.createElement('h3');heading.textContent=title;
  const p=document.createElement('p');p.textContent=description;box.append(heading,p);$('templatesList').replaceChildren(box);
 }
 async function loadTemplates(){
  if(templateCache)renderTemplates(templateCache.templates);
  else if(!$('templatesList').children.length)$('templatesList').innerHTML='<div class="library-loading" role="status"><span class="request-loading-spinner"></span>'+t('Loading trendy examples…')+'</div>';
  if(templateCache&&Date.now()-templateCache.at<30000)return;
  try{const templates=await fetchTemplates();renderTemplates(templates);$('templateStatus').textContent='';}
  catch(e){if(templateCache)$('templateStatus').textContent=t('Showing saved templates. Could not refresh the library.');else libraryEmpty(t('Trendy examples unavailable'),t('Please try opening the library again.'));}
 }
 function renderTemplates(templates,append=false){
  if(!append){
   libraryObserver?.disconnect();$('templatesList').querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});$('templatesList').replaceChildren();
   libraryObserver=viewportPlayback($('templatesList'),$('libraryView'));
  }
  $('libraryMore').hidden=templateCache?.nextOffset==null;
  if(!templates.length&&!append){libraryEmpty(t('No templates yet'),t('Videos added by Hansora will appear here. Choose one to recreate its motion with your own references.'));return;}
   for(const template of templates){
    if(template.deleting&&!libraryOwner)continue;
    const card=document.createElement('article');card.className='template';
    const v=document.createElement('video');v.dataset.src=template.preview_url||template.video_url;v.muted=true;v.loop=true;v.playsInline=true;v.preload='none';
    if(template.poster_url&&!template.deleting)v.poster=template.poster_url;v.style.aspectRatio=Number(template.aspect_ratio)||9/16;v.setAttribute('aria-label',t('{title} motion preview',{title:t(template.title)}));
    v.addEventListener('loadedmetadata',()=>{if(v.videoWidth&&v.videoHeight)v.style.aspectRatio=v.videoWidth/v.videoHeight;});
    if(template.deleting)v.dataset.src='';
    const duration=document.createElement('span');duration.className='template-duration';duration.textContent=(i18n?.seconds(Math.round(Number(template.duration)))||Number(template.duration).toFixed(0)+'s');
    const meta=document.createElement('div');meta.className='template-meta';
    const title=document.createElement('h3');title.textContent=t(template.title);
    const button=action(t('Recreate'),async()=>{
     button.disabled=true;
     try{await recreate(template);}
     catch(e){$('templateStatus').textContent=t(e.message);}
     finally{button.disabled=false;}
    });
    button.className='template-recreate';
    if(template.deleting){button.disabled=true;title.textContent=t('Deletion pending. Retry using the delete button.');}
    const open=action('',()=>preview(template));open.disabled=!!template.deleting;open.className='template-open';open.setAttribute('aria-label',t('View {title}',{title:t(template.title)}));card.append(open);meta.append(title,button);card.append(v,duration,meta);
    if(libraryOwner){
     const edit=document.createElement('a');edit.className='template-edit';edit.href=(i18n?.href('/henshin-template.html')||'/henshin-template.html')+'?id='+encodeURIComponent(template.id);edit.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>';edit.setAttribute('aria-label',t('Edit template'));edit.title=t('Edit template');if(!template.deleting)card.append(edit);
     const remove=action('',async()=>{
      remove.disabled=true;
      try{await request('henshin-templates',{id:template.id},'DELETE');libraryEpoch++;cacheTemplates((templateCache?.templates||templates).filter(t=>t.id!==template.id),templateCache?.nextOffset==null?null:Math.max(0,templateCache.nextOffset-1));try{localStorage.setItem('hansora:henshin-templates-changed',String(Date.now()));}catch{}libraryObserver.unobserve(v);v.pause();v.removeAttribute('src');v.load();card.remove();syncLibraryPlayback();$('templateStatus').textContent=t('Template and its files deleted.');if(!$('templatesList').children.length)libraryEmpty(t('No templates yet'),t('Videos added by Hansora will appear here.'));}
      catch(e){$('templateStatus').textContent=t(e.message);remove.disabled=false;}
     });
     remove.className='template-delete';remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';remove.setAttribute('aria-label',t('Delete {title}',{title:t(template.title)}));remove.title=t('Delete template');card.append(remove);
    }
    $('templatesList').append(card);if(!template.deleting)libraryObserver.observe(v);
   }
 }
 $('libraryMore').onclick=loadMoreTemplates;
 $('templatesOpen').onclick=()=>{autoView=false;openLibrary();};$('emptyLibrary').onclick=()=>{autoView=false;openLibrary();};$('historyOpen').onclick=()=>{autoView=false;setView('history');};
 for(const tab of [$('historyOpen'),$('templatesOpen')])tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const target=event.key==='Home'?$('historyOpen'):event.key==='End'?$('templatesOpen'):tab===$('historyOpen')?$('templatesOpen'):$('historyOpen');target.click();target.focus();});
 fetchTemplates().catch(()=>{});
 selectHenshinModel('lite');update();refresh();setInterval(()=>{if(document.visibilityState==='visible'&&!busy&&$('libraryView').hidden&&!$('previewDialog').open)refresh();},12000);sb.auth.onAuthStateChange((_event,s)=>{ $('ownerControls').hidden=!(s?.user.email_confirmed_at&&s.user.email?.toLowerCase()===OWNER);const changed=libraryOwner!==owner(s);libraryOwner=owner(s);if(changed&&templateCache&&!$('libraryView').hidden)renderTemplates(templateCache.templates);setTimeout(refresh,0);});
 async function openTrendingTemplate(id){
  setView('library');
  try{
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Template not found.');
   $('templateStatus').textContent=t('Loading template…');
   const response=await fetch('/.netlify/functions/henshin-templates?public_id='+encodeURIComponent(id),{cache:'no-store',signal:AbortSignal.timeout(15000)}),data=await response.json();
   if(!response.ok||!data.ok||!data.template||data.template.deleting)throw Error('Template not found.');
   await openLibrary();$('templateStatus').textContent='';preview(data.template);
  }catch(e){$('templateStatus').textContent=t(e.message);libraryEmpty(t('Trendy examples unavailable'),t('This template is no longer available.'));}
 }
 const trendingTemplate=new URLSearchParams(location.search).get('template');
 if(trendingTemplate)openTrendingTemplate(trendingTemplate);
 else if(new URLSearchParams(location.search).get('preset')==='1'){
  let preset=null;try{preset=JSON.parse(sessionStorage.getItem('hansora:henshin-preset')||'null');sessionStorage.removeItem('hansora:henshin-preset');}catch{}
  history.replaceState(null,'',location.pathname);
  if(preset)recreate(preset).catch(e=>status(t(e.message),true));
 }
})();
