/* MAGI-2.5 on reAPI (https://reapi.ai/models/magi-2-5, checked 2027-01-01): $0.08 per output second at 1080p (4–30 s),
   plus $0.05 per second of reference video. Reference images and audio cost nothing extra.
   30% margin: displayed credits = cost / 0.7 × 100, rounded up to a whole credit. 1 stored credit = 10 displayed. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Magi25Pricing=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const RATE=.08,VIDEO_RATE=.05,MARGIN=.3;
 function quote({duration=5,resolution='1080p',inputSeconds=0}={}){
  const seconds=Number(duration);
  if(String(resolution).toLowerCase()!=='1080p')throw Error('MAGI-2.5 makes 1080p videos.');
  if(!Number.isInteger(seconds)||seconds<4||seconds>30)throw Error('MAGI-2.5 videos are 4–30 seconds.');
  const input=Math.ceil(Math.max(0,Number(inputSeconds)||0)-1e-3);
  if(input>30)throw Error('MAGI-2.5 reference videos can total no more than 30 seconds.');
  const providerCostUSD=RATE*seconds+VIDEO_RATE*input;
  const displayedCredits=Math.ceil(Math.round(providerCostUSD/(1-MARGIN)*100*1e6)/1e6-1e-9);
  return {displayedCredits,internalCredits:displayedCredits/10,providerCostUSD,duration:seconds,inputSeconds:input,billedSeconds:seconds+input,resolution:'1080p'};
 }
 return {quote,rate:RATE,videoRate:VIDEO_RATE,margin:MARGIN};
});
