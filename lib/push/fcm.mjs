// Phone notifications through Firebase Cloud Messaging. Off until FIREBASE_SERVICE_ACCOUNT (the service account JSON,
// only in Netlify's settings) exists; then everything that calls sendPushToUser starts working.
import { createSign } from 'node:crypto';
import { rows, supabaseRequest } from '../automation/db.mjs';
import { userLanguage, words } from '../i18n/index.mjs';

export const CHANNELS = { results: 'results', chats: 'chats', news: 'news' };
let cached = { token: '', until: 0 };

export function pushAccount(env = process.env) {
  try {
    const a = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT || '');
    return a.project_id && a.client_email && a.private_key ? a : null;
  } catch { return null; }
}

async function accessToken(account, fetchImpl) {
  if (cached.token && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')}`;
  const res = await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(8000), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`fcm_auth_${res.status}`);
  cached = { token: data.access_token, until: Date.now() + 50 * 60 * 1000 };
  return cached.token;
}

// Sends to every phone of one user, in the person's language (`localized(lang)` gives the title and body). Phones that removed the app are forgotten. Returns how many were reached.
export async function sendPushToUser({ userId, title, body, localized, url = '/index.html', channel = CHANNELS.results, tag }, { fetchImpl = fetch, request = supabaseRequest, account = pushAccount() } = {}) {
  if (!account || !userId) return { sent: 0, devices: 0 };
  const devices = rows(await request(`/rest/v1/app_push_devices?user_id=eq.${encodeURIComponent(userId)}&select=token&order=seen_at.desc&limit=10`));
  if (!devices.length) return { sent: 0, devices: 0 };
  if (localized) ({ title, body } = localized(await userLanguage(userId, request)));
  const bearer = await accessToken(account, fetchImpl);
  const results = await Promise.all(devices.map(async ({ token }) => {
    try {
      const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
        method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, notification: { title, body }, data: { url }, android: { priority: 'HIGH', notification: { channel_id: channel, ...(tag ? { tag } : {}) } } } })
      });
      if (res.ok) return true;
      const error = await res.json().catch(() => ({}));
      const gone = JSON.stringify(error).includes('UNREGISTERED');
      if (gone) await request(`/rest/v1/app_push_devices?token=eq.${encodeURIComponent(token)}`, { method: 'DELETE' });
      else console.error('push_failed', res.status);
      return false;
    } catch (error) { console.error('push_failed', error?.message); return false; }
  }));
  return { sent: results.filter(Boolean).length, devices: devices.length };
}

const ALERTS = {
  handoff_requested: (d) => ['A customer needs you', [d.customer, d.business].filter(Boolean).join(' · ')],
  order_created: (d) => ['New order', [d.reference && `#${d.reference}`, d.customer, d.business].filter(Boolean).join(' · ')],
  booking_created: (d) => ['New booking', [d.time, d.customer, d.business].filter(Boolean).join(' · ')],
  booking_cancelled: (d) => ['Booking cancelled', [d.time, d.customer, d.business].filter(Boolean).join(' · ')],
  lead_created: (d) => ['New lead', [d.customer, d.business].filter(Boolean).join(' · ')],
  test: (d) => ['Notifications are working', String(d.business || 'Hansora')]
};
// Automation alert (AI needs a person, order, booking). No message text: it can be seen on a locked phone.
export function alertPush(event, data, link) {
  const kind = ALERTS[event] ? event : 'test';
  const localized = (lang) => { const [title, body] = ALERTS[kind](data); return { title: words(lang)?.push[kind] || title, body: String(body).slice(0, 160) }; };
  return { ...localized('en'), localized, url: `/${link}`, channel: CHANNELS.chats, tag: data.conversationId || data.outcomeId || undefined };
}
export function resultsPush({ images = 0, videos = 0, total = 0 }) {
  const n = Number(total), video = n === 1 && Number(videos) > 0;
  const localized = (lang) => {
    const w = words(lang)?.push;
    if (w) return { title: n !== 1 ? w.manyReady(n) : video ? w.videoReady : Number(images) ? w.imageReady : w.oneReady, body: n !== 1 ? w.tapMany : video ? w.tapVideo : w.tap };
    return { title: n !== 1 ? `Your ${n} creations are ready` : video ? 'Your video is ready' : Number(images) ? 'Your image is ready' : 'Your creation is ready', body: 'Tap to see it in Hansora.' };
  };
  return { ...localized('en'), localized, url: '/usage.html', channel: CHANNELS.results, tag: 'results' };
}
