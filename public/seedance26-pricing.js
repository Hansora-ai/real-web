/* Seedance 2.6 and Seedance 2.6 Flash on reAPI (rate cards checked 2026-12-21, 1 reAPI credit = $0.001).
   "text" rate: no reference video. "ref" rate: with reference videos, billed on output + max(output, input seconds),
   the rule reAPI documents for Seedance 2.5 Flash (2.6 does not document its own, so we use this, never less).
   Reference images and audio cost nothing extra.
   25% margin: displayed credits = cost / 0.75 × 100, rounded up to a whole credit. 1 stored credit = 10 displayed. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Seedance26Pricing=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const MARGIN=.25;
 const RATES={
  'seedance26':{name:'Seedance 2.6',text:{'720p':.241,'1080p':.591,'4k':.961},ref:{'720p':.144,'1080p':.356,'4k':.591}},
  'seedance26-flash':{name:'Seedance 2.6 Flash',text:{'720p':.102,'1080p':.205},ref:{'720p':.061,'1080p':.122}}
 };
 function quote({model='seedance26',duration=5,resolution='720p',inputSeconds=0}={}){
  const card=RATES[model];
  if(!card)throw Error('Unknown Seedance 2.6 model.');
  const res=String(resolution||'720p').toLowerCase();
  if(!card.text[res])throw Error(card.name+' makes '+Object.keys(card.text).join(', ')+' videos.');
  const seconds=Number(duration);
  if(!Number.isInteger(seconds)||seconds<4||seconds>30)throw Error(card.name+' videos are 4–30 seconds.');
  const input=Math.max(0,Number(inputSeconds)||0);
  const video=input>0;
  const billedSeconds=video?seconds+Math.max(seconds,Math.ceil(input-1e-6)):seconds;
  const providerCostUSD=(video?card.ref:card.text)[res]*billedSeconds;
  const displayedCredits=Math.ceil(Math.round(providerCostUSD/(1-MARGIN)*100*1e6)/1e6-1e-9);
  return {displayedCredits,internalCredits:displayedCredits/10,providerCostUSD,duration:seconds,billedSeconds,resolution:res,videoInput:video};
 }
 return {quote,rates:RATES,margin:MARGIN};
});
