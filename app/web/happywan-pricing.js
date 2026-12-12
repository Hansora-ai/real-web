/* HappyWan on reAPI: $0.0425 / $0.085 / $0.17 per second at 480p / 720p / 1080p. Billed seconds are the output
   length plus the reference videos' total length (rounded up to whole seconds); images and audio cost nothing.
   30% margin: displayed credits = cost / 0.7 × 100, rounded up to a whole credit. 1 stored credit = 10 displayed.
   Video edit (a video was uploaded): HappyWan keeps the video's length, so the output is billed as long as the video
   (rounded up): billed seconds = 2 × the video's seconds. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.HappyWanPricing=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const RATES=Object.freeze({'480p':.0425,'720p':.085,'1080p':.17}),MARGIN=.3,MAX=45;
 function quote({duration=5,resolution='720p',inputSeconds=0,edit=false}={}){
  const source=Number(inputSeconds);
  const quality=String(resolution).toLowerCase(),seconds=edit?Math.max(2,Math.min(MAX,Math.ceil(source-1e-6))):Number(duration);
  if(!Object.hasOwn(RATES,quality))throw Error('Choose 480p, 720p or 1080p.');
  if(!Number.isInteger(seconds)||seconds<2||seconds>MAX)throw Error('HappyWan videos are 2–45 seconds.');
  if(!Number.isFinite(source)||source<0||source>MAX+.0001)throw Error('HappyWan reference videos can total no more than 45 seconds.');
  const billedSeconds=seconds+Math.min(MAX,Math.ceil(source-1e-6));
  const providerCostUSD=RATES[quality]*billedSeconds;
  const displayedCredits=Math.ceil(Math.round(providerCostUSD/(1-MARGIN)*100*1e6)/1e6-1e-9);
  return {displayedCredits,internalCredits:displayedCredits/10,providerCostUSD,duration:seconds,inputSeconds:source,billedSeconds,resolution:quality,edit:!!edit};
 }
 return {quote,rates:RATES,margin:MARGIN,maxSeconds:MAX};
});
