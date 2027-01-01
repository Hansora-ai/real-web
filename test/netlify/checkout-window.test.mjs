import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const source = read("public/checkout-window.js");

// Runs the file in a minimal page, enough to see who gets the window.
function load(search, stored = {}) {
  const window = {};
  const localStorage = {
    getItem: (key) => (key in stored ? stored[key] : null),
    setItem: (key, value) => { stored[key] = value; },
    removeItem: (key) => { delete stored[key]; },
  };
  new Function("window", "location", "localStorage", "document", source)(
    window, { search, pathname: "/pricing", origin: "https://hansora.co" }, localStorage, { documentElement: { lang: "en" } });
  return window.hansoraCheckoutWindow;
}

test("the checkout window is only for people who switched it on", () => {
  const stored = {};
  assert.equal(load("", stored).enabled(), false);
  assert.equal(load("", stored).open({ pack: "credits_200" }), null);
  assert.equal(load("?checkout_window=1", stored).enabled(), true);
  assert.equal(load("", stored).enabled(), true, "remembered on the next page");
  assert.equal(load("?checkout_window=0", stored).enabled(), false);
});

test("the window only listens to Creem's own frame and never holds card fields", () => {
  assert.match(source, /event\.source !== frame\.contentWindow \|\| !creemUrl\(event\.origin\)/);
  assert.ok(source.includes('url.protocol === "https:" && /(^|\\.)creem\\.io$/'));
  assert.ok(!/<input/i.test(source));
});

test("pricing pages open the window and keep the normal Creem page when it is off", () => {
  for (const page of ["public/pricing.html", "public/pricing_ru.html", "public/pricing_arm.html"]) {
    const html = read(page);
    assert.match(html, /src="\/checkout-window\.js\?v=20270101"/, page);
    assert.equal((html.match(/win = openCheckoutWindow\(btn, user\)/g) || []).length, 2, `${page}: packs and plans`);
    assert.equal((html.match(/if \(win\) win\.show\(creemUrl\); else window\.hansoraPricingNavigate\(creemUrl\)/g) || []).length, 2, page);
    assert.match(html, /if \((?:payMode === 'international' && packCredits > 0|mode === 'international')\) win = openCheckoutWindow/, `${page}: YooMoney stays a normal page`);
  }
});
