import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {magiPrompt,closestAspect,outputSeconds}=createRequire(import.meta.url)('../../lib/reapi/background-change-magi.cjs');
test('the prompt keeps the character first and last, and only changes the background',()=>{
 const prompt=magiPrompt({prompt:' a beach at sunset ',imageCount:2});
 assert.match(prompt,/^Keep every person and character from the reference video exactly the same\. Only change the background\./);
 assert.match(prompt,/New background: a beach at sunset\n/);
 assert.match(prompt,/lip and mouth movements/);
 assert.match(prompt,/Use reference image 1, reference image 2 only to see what the new background looks like/);
 assert.match(prompt,/Only the background is new\.$/);
 assert.doesNotMatch(magiPrompt({prompt:'x'}),/reference image/);
 assert.ok(magiPrompt({prompt:'x'.repeat(1200),imageCount:10}).length<5000);
});
test('the video keeps the closest shape MAGI-2 supports',()=>{
 for(const [w,h,aspect] of [[1920,1080,'16:9'],[1080,1920,'9:16'],[720,1280,'9:16'],[1080,1080,'1:1'],[1080,1350,'3:4'],[2560,1080,'21:9'],[0,0,'16:9']])assert.equal(closestAspect(w,h),aspect,`${w}x${h}`);
});
test('the length is whole seconds, never shorter than the source',()=>{
 for(const [source,out] of [[4,4],[3.99,4],[5.04,6],[10,10],[29.2,30],[30.00005,30]])assert.equal(outputSeconds(source),out);
});
