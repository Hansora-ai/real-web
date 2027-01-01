const standard=require('../../lib/reapi/launch.cjs').handler('2.5',true);
// Henshin Lite runs only on MAGI-2.5 (reAPI), for every length: owner's decision, 2027-01-01. 1080p, 30% margin.
const lite=require('../../lib/reapi/henshin-lite-magi.cjs').handler();
exports.handler=event=>{let body;try{body=JSON.parse(event.body||'{}');}catch{return standard(event);}
 return body.henshin_model==='lite'?lite(event):standard(event);
};
