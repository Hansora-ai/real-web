'use strict';
// Result checks for Background Change and Video Relight. New jobs start in lib/reapi/background-change-magi.cjs (MAGI-2) and video-relight-magi.cjs (MAGI-2.5).
const {auth,db,json}=require('../henshin/common.cjs');
function checker(id,legacy){
 return async event=>{
  // Older Kling jobs go to the signed Kling checker. Preserve old Gemini callbacks
  // and pending legacy jobs while routing authenticated feature polls correctly.
  if(event.httpMethod!=='GET')return legacy(event);
  try{
   const user=await auth(event),q=event.queryStringParameters||{};
   if(q.uid!==user.id)return json(403,{ok:false,error:'Account mismatch.'});
   const row=(await db(`user_generations?user_id=eq.${encodeURIComponent(user.id)}&meta->>run_id=eq.${encodeURIComponent(q.run_id||'')}&select=id,user_id,result_url,meta`))?.[0];
   if(row?.meta?.source==='kie-kling4'){
    if(row.meta.tool_feature!==id)return json(404,{ok:false,error:'Generation unavailable.'});
    return require('./check.cjs').handler(event);
   }
   // MAGI jobs: checked, and their sound restored, like Henshin.
   if(row?.meta?.source==='reapi'&&row.meta.tool_feature===id)return require('../../netlify/functions/henshin-check.js').handler(event);
   return legacy(event);
  }catch(error){return json(error.status||400,{ok:false,error:error.message});}
 };
}
module.exports={checker};
