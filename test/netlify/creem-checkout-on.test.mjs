import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Creem checkout is on unless CREEM_CHECKOUT=off", () => {
  const source = read("netlify/functions/creem-checkout.mjs");
  assert.match(source, /CREEM_CHECKOUT[^\n]*=== "off"/);
  assert.doesNotMatch(source, /CREEM_CHECKOUT[^\n]*!== "on"/);
});

test("home and course Buy buttons try Creem before Dodo", () => {
  for (const page of ["public/index.html", "public/index_ru.html", "public/index_arm.html", "public/course_ru.html", "public/course_arm.html"]) {
    const html = read(page);
    assert.match(html, /src="\/creem-buy\.js/, page);
    const creem = html.indexOf("hansoraCreemCheckout(");
    const dodo = html.indexOf("metadata_uid", creem);
    assert.ok(creem > 0 && dodo > creem, `${page}: Creem is asked before the Dodo link is built`);
  }
});
