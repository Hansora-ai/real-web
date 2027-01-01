import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {backgroundPrompt,relightPrompt,closestAspect}=createRequire(import.meta.url)('../../lib/reapi/video-tools-magi.cjs');
test('the prompt keeps the character first and last, and only changes the background',()=>{
 const prompt=backgroundPrompt({prompt:' a beach at sunset ',image_urls:['a','b']});
 assert.match(prompt,/^Keep every person and character from the reference video exactly the same\. Only change the background\./);
 assert.match(prompt,/New background: a beach at sunset\n/);
 assert.match(prompt,/lip and mouth movements/);
 assert.match(prompt,/Use reference image 1, reference image 2 only to see what the new background looks like/);
 assert.match(prompt,/Only the background is new\.$/);
 assert.doesNotMatch(backgroundPrompt({prompt:'x'}),/reference image/);
 assert.ok(backgroundPrompt({prompt:'x'.repeat(1200),image_urls:Array(10).fill('a')}).length<5000);
});
test('the video keeps the closest shape MAGI-2.5 supports',()=>{
 for(const [w,h,aspect] of [[1920,1080,'16:9'],[1080,1920,'9:16'],[720,1280,'9:16'],[1080,1080,'1:1'],[1080,1350,'3:4'],[2560,1080,'21:9'],[0,0,'16:9']])assert.equal(closestAspect(w,h),aspect,`${w}x${h}`);
});
test('the relight prompt keeps everything and only changes the light',()=>{
 const prompt=relightPrompt({prompt:'warmer',lighting_preset:'Golden hour',lighting_prompt:'low warm sun from the left',user_lighting_note:'warmer',image_urls:['a']});
 assert.match(prompt,/^Keep everything from the reference video exactly the same/);
 assert.match(prompt,/New lighting: Golden hour\. low warm sun from the left\. warmer\n/);
 assert.match(prompt,/Use reference image 1 only as lighting examples/);
 assert.match(prompt,/lip and mouth movements/);
 assert.doesNotMatch(relightPrompt({prompt:'x',image_urls:[]}),/reference image|@/);
});
