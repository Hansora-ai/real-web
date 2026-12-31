import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Creem checkout is on unless CREEM_CHECKOUT=off", () => {
  const source = read("netlify/functions/creem-checkout.mjs");
  assert.match(source, /CREEM_CHECKOUT[^\n]*=== "off"/);
  assert.doesNotMatch(source, /CREEM_CHECKOUT[^\n]*!== "on"/);
});

test("home and course Buy buttons open Creem only, never a Dodo checkout", () => {
  for (const page of ["public/index.html", "public/index_ru.html", "public/index_arm.html", "public/course_ru.html", "public/course_arm.html"]) {
    const html = read(page);
    assert.match(html, /src="\/creem-buy\.js\?v=20261231"/, page);
    assert.ok(html.includes("hansoraCreemCheckoutResult("), `${page}: asks Creem through the shared helper`);
    assert.ok(html.includes("hansoraCheckoutFailed("), `${page}: tells the buyer when the checkout cannot open`);
    assert.ok(!html.includes("metadata_uid"), `${page}: no Dodo checkout link is built`);
  }
  for (const page of ["public/index_arm (1).html", "public/index_ru (1).html"]) {
    assert.ok(!read(page).includes("metadata_uid"), `${page}: no Dodo checkout link is built`);
  }
});

test("pricing pages, the welcome offer and Automation never fall back to a Dodo checkout", () => {
  for (const page of ["public/pricing.html", "public/pricing_ru.html", "public/pricing_arm.html"]) {
    const html = read(page);
    assert.match(html, /src="\/creem-buy\.js\?v=20261231"/, page);
    assert.ok(!/await addCommonDodoParams\(/.test(html), `${page}: the Dodo link is never opened`);
    assert.equal((html.match(/hansoraCheckoutFailed\(/g) || []).length, 2, `${page}: packs and plans both report a failed checkout`);
  }
  const offer = read("public/chatgpt-offer.js");
  assert.ok(!offer.includes("openDodoStarter") && !offer.includes("checkout_url"), "welcome offer: no Dodo starter checkout");
  assert.ok(offer.includes('reason === "not_signed_in"'), "welcome offer: a lost login asks to sign in instead of paying elsewhere");
  const automation = read("public/automation-pricing.js");
  assert.ok(!/await dodoUrl\(/.test(automation), "automation pricing: the Dodo link is never opened");
});

test("the shared checkout helper retries only when our server did not answer", () => {
  const helper = read("public/creem-buy.js");
  assert.ok(!/dodopayments/i.test(helper.replace(/^\/\/.*$/gm, "")), "no Dodo in the helper code");
  assert.match(helper, /result\.status === 0 \|\| result\.status >= 500/);
  assert.match(helper, /recordEvent\("checkout_failed"/);
});
