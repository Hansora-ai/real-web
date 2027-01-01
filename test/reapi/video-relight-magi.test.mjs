import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {relightPrompt}=createRequire(import.meta.url)('../../lib/reapi/video-relight-magi.cjs');
test('the relight prompt keeps everything and only changes the light',()=>{
 const prompt=relightPrompt({prompt:'warmer',lighting_preset:'Golden hour',lighting_prompt:'low warm sun from the left',user_lighting_note:'warmer',image_urls:['a']});
 assert.match(prompt,/^Keep everything from the reference video exactly the same/);
 assert.match(prompt,/New lighting: Golden hour\. low warm sun from the left\. warmer\n/);
 assert.match(prompt,/Use reference image 1 only as lighting examples/);
 assert.match(prompt,/lip and mouth movements/);
 assert.doesNotMatch(relightPrompt({prompt:'x',image_urls:[]}),/reference image|@/);
});
