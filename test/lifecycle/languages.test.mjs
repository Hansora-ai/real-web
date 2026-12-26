import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, knownLanguage, userLanguage } from '../../lib/i18n/index.mjs';
import { alertPush, resultsPush, sendPushToUser } from '../../lib/push/fcm.mjs';
import { buildAlertEmail } from '../../lib/automation/notify.mjs';
import { languageOf } from '../../lib/lifecycle/plan.mjs';
import { renderEmail } from '../../lib/lifecycle/render.mjs';
import { runLifecycle } from '../../lib/lifecycle/run.mjs';

const used = { count: 1, word: 'video', isVideo: true, creditsSpent: 16, model: 'Grok Imagine', usedUp: true };

test('unknown languages and a silent database fall back to English', async () => {
  assert.equal(knownLanguage('es'), 'es'); assert.equal(knownLanguage('arm'), 'en'); assert.equal(knownLanguage(null), 'en');
  assert.equal(await userLanguage('u', async () => { throw new Error('down'); }), 'en');
  assert.equal(await userLanguage('u', async () => [{ language: 'es' }]), 'es');
  assert.equal(languageOf(['/index.html'], 'es'), 'es');
  assert.equal(languageOf(['/index_ru.html'], 'es'), 'ru');
});

test('phone notifications use the language of the person', () => {
  assert.equal(resultsPush({ videos: 1, total: 1 }).title, 'Your video is ready');
  assert.equal(resultsPush({ videos: 1, total: 1 }).localized('es').title, 'Tu video está listo');
  assert.equal(resultsPush({ images: 2, total: 2 }).localized('es').title, 'Tus 2 creaciones están listas');
  assert.equal(alertPush('order_created', { reference: 7, customer: 'Ana' }, 'x').localized('es').title, 'Pedido nuevo');
});

test('the saved language is what reaches the phone', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const account = { project_id: 'p', client_email: 'a@b', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const titles = [];
  await sendPushToUser({ userId: 'u', ...resultsPush({ videos: 1, total: 1 }) }, {
    account, request: async (path) => (path.includes('profiles') ? [{ language: 'es' }] : [{ token: 'good' }]),
    fetchImpl: async (url, o) => { if (String(url).includes('oauth2')) return Response.json({ access_token: 'x' }); titles.push(JSON.parse(o.body).message.notification.title); return Response.json({}); }
  });
  assert.deepEqual(titles, ['Tu video está listo']);
});

test('every language has every email, with nothing left to fill in', () => {
  for (const lang of Object.keys(LANGS)) {
    for (const campaign of ['abandoned', 'prices', 'welcome', 'credits_used']) {
      const e = renderEmail({ campaign, lang, vars: used });
      assert.ok(e.subject && e.html && e.text);
      assert.doesNotMatch((e.subject + e.html + e.text).replace(/<!--[\s\S]*?-->/g, ''), /\{\{|undefined|You've|View credit packs|Unsubscribe</, campaign);
    }
    const images = renderEmail({ campaign: 'credits_used', lang, vars: { ...used, count: 2, word: 'images', isVideo: false, usedUp: false } });
    assert.ok(images.html.includes(LANGS[lang].creditsUsed.imagesMade));
    for (const [from] of LANGS[lang].creditsUsed.usedUp) assert.ok(!images.html.includes(from));
  }
  const alert = buildAlertEmail('order_created', { reference: 7, business: 'Oak', businessId: 'b' }, 'es');
  assert.match(alert.subject, /Pedido nuevo #7/); assert.match(alert.html, /Abrir en Hansora/);
});

test('welcome goes out in Spanish only to the person who uses Spanish', async () => {
  const now = Date.now(), sent = {}, old = new Date(now - 7200000).toISOString();
  await runLifecycle({ now, gapMs: 0, facts: async () => ({ signups: ['a', 'b'].map((id) => ({ id, email: `${id}@x.com`, videos: 0, images: 0, created_at: old })) }),
    languages: async () => ({ a: 'es' }), paidSince: async () => false, record: async () => {}, send: async (s, e) => { sent[s.email] = e.subject; return { ok: true, status: 200 }; } });
  assert.match(sent['a@x.com'], /Crea sin/); assert.match(sent['b@x.com'], /without/i);
});
