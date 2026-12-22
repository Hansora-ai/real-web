/* Muse Video 2 (Meta) on reAPI: $0.012 per output second, 720p only (4–30 s, sound always on); photos cost nothing.
   Source: https://reapi.ai/docs/muse-video-2 (checked 2026-12-17).
   30% margin: displayed credits = cost / 0.7 × 100, rounded up to a whole credit. 1 stored credit = 10 displayed. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Muse2Pricing=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const RATE=.012,MARGIN=.3,MIN=4,MAX=30;
 function quote({duration=10,resolution='720p'}={}){
  const seconds=Number(duration);
  if(String(resolution).toLowerCase()!=='720p')throw Error('Muse Video 2 makes 720p videos.');
  if(!Number.isInteger(seconds)||seconds<MIN||seconds>MAX)throw Error('Muse Video 2 videos are 4–30 seconds.');
  const providerCostUSD=RATE*seconds;
  const displayedCredits=Math.ceil(Math.round(providerCostUSD/(1-MARGIN)*100*1e6)/1e6-1e-9);
  return {displayedCredits,internalCredits:displayedCredits/10,providerCostUSD,duration:seconds,billedSeconds:seconds,resolution:'720p'};
 }
 return {quote,rate:RATE,margin:MARGIN,minSeconds:MIN,maxSeconds:MAX};
});
