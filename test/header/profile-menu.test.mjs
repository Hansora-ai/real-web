import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('the profile icon menu (phone and desktop) links to Automation',async()=>{
 const js=await readFile(new URL('../../public/header.js',import.meta.url),'utf8');
 const menu=js.match(/<div class="user-menu" id="navMenu">([\s\S]*?)<\/div>/)[1];
 assert.match(menu,/withAffiliateRef\('\/automation\.html'\)\}"><span class="hansora-menu-automation">\$\{copy\('automation'\)\}<\/span><\/a>/);
 assert.equal(menu.match(/<(a|button) /g).length,7);
});
