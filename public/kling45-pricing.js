/* Kling 4.5 Preview on KIE: $0.044 / $0.177 per second of output at 480p / 1080p (KIE's listed price, Dec 2026;
   KIE calls it a limited-time offer). Sound is always generated and costs nothing extra. 3-45 seconds.
   30% margin: displayed credits = cost / 0.7 × 100, rounded up to a whole credit. 1 stored credit = 10 displayed. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Kling45Pricing=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const RATES=Object.freeze({'480p':.044,'1080p':.177}),MARGIN=.3,MIN=3,MAX=45;
 function quote({duration=5,resolution='1080p'}={}){
  const quality=String(resolution).toLowerCase(),seconds=Number(duration);
  if(!Object.hasOwn(RATES,quality))throw Error('Choose 480p or 1080p.');
  if(!Number.isInteger(seconds)||seconds<MIN||seconds>MAX)throw Error('Kling 4.5 videos are 3–45 seconds.');
  const providerCostUSD=RATES[quality]*seconds;
  const displayedCredits=Math.ceil(Math.round(providerCostUSD/(1-MARGIN)*100*1e6)/1e6-1e-9);
  return {displayedCredits,internalCredits:displayedCredits/10,providerCostUSD,duration:seconds,resolution:quality};
 }
 return {quote,rates:RATES,margin:MARGIN,minSeconds:MIN,maxSeconds:MAX};
});
