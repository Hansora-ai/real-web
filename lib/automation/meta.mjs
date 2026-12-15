import crypto from 'node:crypto';
import { safeEqual, sha256 } from './crypto.mjs';

const INSTAGRAM_SCOPES = [
  'instagram_business_basic',
  'instagram_business_manage_messages',
  'instagram_business_manage_comments'
];

function required(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) { const error = new Error(`missing_${name.toLowerCase()}`); error.status = 503; throw error; }
  return value;
}

export function metaConfig() {
  return {
    appId: required('META_INSTAGRAM_APP_ID'),
    appSecret: required('META_INSTAGRAM_APP_SECRET'),
    redirectUri: required('META_INSTAGRAM_REDIRECT_URI'),
    verifyToken: required('META_WEBHOOK_VERIFY_TOKEN'),
    oauthSecret: required('HANSORA_AUTOMATION_OAUTH_SECRET'),
    graphVersion: String(process.env.META_GRAPH_VERSION || 'v23.0').replace(/^\/?/, '')
  };
}

function encodePart(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
export function createOAuthState(payload, now = Date.now()) {
  const config = metaConfig();
  const body = encodePart({ ...payload, provider: 'meta_instagram', nonce: crypto.randomBytes(18).toString('base64url'), iat: now, exp: now + 10 * 60 * 1000 });
  const signature = crypto.createHmac('sha256', config.oauthSecret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyOAuthState(state, now = Date.now()) {
  const config = metaConfig();
  const [body, signature, extra] = String(state || '').split('.');
  if (!body || !signature || extra) throw Object.assign(new Error('invalid_oauth_state'), { status: 400 });
  const expected = crypto.createHmac('sha256', config.oauthSecret).update(body).digest('base64url');
  if (!safeEqual(signature, expected)) throw Object.assign(new Error('invalid_oauth_state'), { status: 400 });
  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (_) { throw Object.assign(new Error('invalid_oauth_state'), { status: 400 }); }
  if (payload.provider !== 'meta_instagram' || !payload.business_id || !payload.user_id || Number(payload.exp) < now) throw Object.assign(new Error('expired_oauth_state'), { status: 400 });
  return payload;
}

export function oauthStateHash(state) { return sha256(state); }

export function buildInstagramAuthorizationUrl(state) {
  const config = metaConfig();
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.search = new URLSearchParams({
    enable_fb_login: '0', force_authentication: '1', client_id: config.appId,
    redirect_uri: config.redirectUri, response_type: 'code',
    scope: INSTAGRAM_SCOPES.join(','), state
  }).toString();
  return url.toString();
}

async function jsonResponse(response, publicError) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(publicError); error.status = response.status >= 500 ? 502 : 400; error.providerStatus = response.status; const meta = body?.error || {}; error.providerDetails = { message: String(meta.message || '').slice(0, 300), code: meta.code ?? null, subcode: meta.error_subcode ?? null }; throw error; }
  return body;
}

export async function exchangeInstagramCode(code, fetchImpl = fetch) {
  const config = metaConfig();
  const shortResponse = await fetchImpl('https://api.instagram.com/oauth/access_token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.appId, client_secret: config.appSecret, grant_type: 'authorization_code', redirect_uri: config.redirectUri, code: String(code) })
  });
  const short = await jsonResponse(shortResponse, 'instagram_code_exchange_failed');
  if (!short.access_token) throw Object.assign(new Error('instagram_token_missing'), { status: 502 });
  const longUrl = new URL('https://graph.instagram.com/access_token');
  longUrl.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: config.appSecret, access_token: short.access_token }).toString();
  const long = await jsonResponse(await fetchImpl(longUrl, { headers: { Accept: 'application/json' } }), 'instagram_long_token_failed');
  return { accessToken: long.access_token || short.access_token, expiresIn: Number(long.expires_in || short.expires_in || 0), instagramUserId: String(short.user_id || '') };
}

// Long-lived Instagram tokens last 60 days. A token that is at least 24 hours old and not yet expired can be
// refreshed for another 60 days; an expired one cannot, and the owner has to connect Instagram again.
export async function refreshInstagramToken(accessToken, fetchImpl = fetch) {
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: accessToken }).toString();
  const data = await jsonResponse(await fetchImpl(url, { headers: { Accept: 'application/json' } }), 'instagram_token_refresh_failed');
  if (!data.access_token) throw Object.assign(new Error('instagram_token_missing'), { status: 502 });
  return { accessToken: data.access_token, expiresIn: Number(data.expires_in || 0) };
}

export async function getInstagramProfile(accessToken, fetchImpl = fetch) {
  const config = metaConfig();
  const url = new URL(`https://graph.instagram.com/${config.graphVersion}/me`);
  url.search = new URLSearchParams({ fields: 'user_id,username,account_type', access_token: accessToken }).toString();
  const data = await jsonResponse(await fetchImpl(url, { headers: { Accept: 'application/json' } }), 'instagram_profile_failed');
  const id = String(data.user_id || data.id || '');
  if (!id) throw Object.assign(new Error('instagram_profile_id_missing'), { status: 502 });
  return { id, username: String(data.username || ''), accountType: String(data.account_type || '') };
}

// Meta only sends DM and comment webhooks for an account after the app subscribes to it.
// standby / messaging_handover: while another app or Meta's own business AI (or Instagram automatic
// replies) controls a conversation, Meta delivers the customer's messages on "standby" instead of "messages".
export const INSTAGRAM_WEBHOOK_FIELDS = ['messages', 'messaging_postbacks', 'messaging_seen', 'standby', 'messaging_handover', 'messaging_referral', 'comments', 'live_comments'];
const INSTAGRAM_MESSAGING_FIELDS = ['messages', 'messaging_postbacks', 'messaging_seen'];
export async function subscribeInstagramWebhooks(accessToken, fetchImpl = fetch) {
  const config = metaConfig();
  const attempt = async (fields) => {
    const url = new URL(`https://graph.instagram.com/${config.graphVersion}/me/subscribed_apps`);
    url.search = new URLSearchParams({ subscribed_fields: fields.join(','), access_token: accessToken }).toString();
    const response = await fetchImpl(url, { method: 'POST', headers: { Accept: 'application/json' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.success === false) {
      throw Object.assign(new Error('instagram_webhook_subscription_failed'), { status: 502, providerStatus: response.status, providerMessage: String(data?.error?.message || '').slice(0, 300) });
    }
    return fields;
  };
  // If Meta rejects a field (for example "comments" without Advanced Access), fall back to smaller sets so
  // DMs are never left unsubscribed. Meta's reason for each refusal is logged.
  const optional = ['messaging_referral', 'live_comments'];
  const sets = [INSTAGRAM_WEBHOOK_FIELDS, INSTAGRAM_WEBHOOK_FIELDS.filter(field => !optional.includes(field)), INSTAGRAM_WEBHOOK_FIELDS.filter(field => !optional.includes(field) && field !== 'comments'), INSTAGRAM_MESSAGING_FIELDS];
  let lastError;
  for (const fields of sets) {
    try { return await attempt(fields); }
    catch (error) { lastError = error; console.warn('instagram webhook subscription refused, trying fewer fields', { fields, providerStatus: error.providerStatus, providerMessage: error.providerMessage }); }
  }
  throw lastError;
}

// Name and @username of a person who messaged the connected account (Instagram User Profile API).
// Best effort: returns null instead of throwing, so a missing profile never blocks a reply.
// For flow conditions: does this person follow the business, and how many followers do they have. Meta only answers
// after the person messaged the business or tapped a button (their consent); otherwise follows is null (unknown).
// The business's own Instagram name and photo, so owners with several AI employees can tell them apart.
export async function getInstagramAccountCard(accessToken, fetchImpl = fetch) {
  const config = metaConfig();
  const url = new URL(`https://graph.instagram.com/${config.graphVersion}/me`);
  url.search = new URLSearchParams({ fields: 'username,name,profile_picture_url', access_token: accessToken }).toString();
  const data = await jsonResponse(await fetchImpl(url, { headers: { Accept: 'application/json' } }), 'instagram_profile_failed');
  return { username: String(data.username || ''), name: String(data.name || ''), picture: /^https:\/\//i.test(data.profile_picture_url || '') ? data.profile_picture_url : '' };
}

export async function getInstagramUserFacts({ senderId, accessToken, fetchImpl = fetch }) {
  try {
    const config = metaConfig();
    const url = new URL(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(senderId)}`);
    url.search = new URLSearchParams({ fields: 'is_user_follow_business,follower_count', access_token: accessToken }).toString();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal }).finally(() => clearTimeout(timeout));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return { follows: null, followerCount: null, error: String(data?.error?.message || `status_${response.status}`).slice(0, 300) };
    return { follows: typeof data.is_user_follow_business === 'boolean' ? data.is_user_follow_business : null, followerCount: Number.isFinite(Number(data.follower_count)) ? Number(data.follower_count) : null };
  } catch (error) { return { follows: null, followerCount: null, error: String(error?.message || 'lookup_failed') }; }
}

// A shared reel arrives only as a page link + caption + an id (Instagram does not give apps other accounts' videos).
// When it is one of the business's own reels, its video can be read with the business's token: first by the id, and
// if Instagram does not accept that id, by finding the post with the same link among the account's recent posts.
// Returns { url, type } or null (not the business's own reel, or not readable).
export async function getInstagramMediaFile({ mediaId = '', pageUrl = '', instagramUserId = '', accessToken, fetchImpl = fetch, report = null }) {
  const config = (() => { try { return metaConfig(); } catch (_) { return null; } })();
  if (!config || !accessToken) return null;
  const get = async (path, params) => {
    const url = new URL(`https://graph.instagram.com/${config.graphVersion}/${path}`);
    url.search = new URLSearchParams({ ...params, access_token: accessToken }).toString();
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      const data = await response.json().catch(() => ({}));
      return response.ok ? data : { error: data?.error || { code: response.status } };
    } catch (error) { return { error: { message: error?.message } }; } finally { clearTimeout(timeout); }
  };
  const asFile = item => (/^https:\/\//.test(String(item?.media_url || '')) ? { url: String(item.media_url), type: item.media_type === 'IMAGE' ? 'image' : 'video' } : null);
  if (/^\d{5,30}$/.test(String(mediaId))) {
    const direct = asFile(await get(mediaId, { fields: 'media_type,media_url' }));
    if (direct) return direct;
  }
  const code = String(pageUrl).match(/instagram\.com\/(?:[^/]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]{5,40})/i)?.[1];
  // "me" is the account this login belongs to (the official way with Instagram Login); the saved id is a backup.
  const owners = [...new Set(['me', /^\d{3,30}$/.test(String(instagramUserId)) ? String(instagramUserId) : ''].filter(Boolean))];
  let listed = 0, lastError = null;
  for (const owner of code ? owners : []) {
    let next = null;
    for (let page = 0; page < 3; page++) {
      const data = page === 0 ? await get(`${owner}/media`, { fields: 'media_type,media_url,permalink', limit: '100' }) : next ? await fetchImpl(next).then(response => response.json()).catch(() => ({})) : null;
      if (!data || data.error) { lastError = data?.error || lastError; break; }
      listed += Array.isArray(data.data) ? data.data.length : 0;
      const found = (Array.isArray(data.data) ? data.data : []).find(item => String(item.permalink || '').includes(`/${code}`));
      if (found) return asFile(found);
      next = /^https:\/\/graph\.instagram\.com\//.test(String(data.paging?.next || '')) ? data.paging.next : null;
      if (!next) break;
    }
  }
  const reason = lastError && !listed ? `Instagram refused to list the account's posts (${lastError.code || lastError.message || 'error'})` : `not found among this account's last ${listed} posts (another account's reel?)`;
  console.log('instagram reel not readable', { mediaId: mediaId || null, code: code || null, listed, error: lastError || null });
  report?.(reason);
  return null;
}

export async function getInstagramSenderProfile({ senderId, accessToken, fetchImpl = fetch }) {
  try {
    const config = metaConfig();
    const url = new URL(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(senderId)}`);
    url.search = new URLSearchParams({ fields: 'name,username,profile_pic', access_token: accessToken }).toString();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal }).finally(() => clearTimeout(timeout));
    if (!response.ok) return null;
    const data = await response.json().catch(() => ({}));
    const username = String(data.username || '').slice(0, 100);
    const name = String(data.name || '').slice(0, 200);
    return username || name ? { username, name, profilePic: String(data.profile_pic || '').slice(0, 1000) } : null;
  } catch (_) { return null; }
}

export function verifyMetaSignature(rawBody, signatureHeader) {
  const signature = String(signatureHeader || '');
  if (!signature.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', metaConfig().appSecret).update(String(rawBody || '')).digest('hex')}`;
  return safeEqual(signature, expected);
}

// Instagram delivers DM events either as entry.messaging[] or, with Instagram Login, as
// entry.changes[] with field "messages" / "messaging_postbacks" / "messaging_seen". Both become the same list.
export function instagramMessagingEvents(entry) {
  const direct = [...(Array.isArray(entry?.messaging) ? entry.messaging : []), ...(Array.isArray(entry?.standby) ? entry.standby : [])];
  const changed = (Array.isArray(entry?.changes) ? entry.changes : [])
    .filter(change => ['messages', 'messaging_postbacks', 'messaging_seen', 'messaging_referral'].includes(change?.field) && change.value && typeof change.value === 'object')
    .map(change => change.value);
  return [...direct, ...changed];
}

// Messages sent FROM the business account ("echoes"): Hansora's own (AI, inbox, automations) and ones the owner typed
// in the Instagram app. The echo processor tells them apart by the message id Hansora saved when sending.
export function extractInstagramEchoes(payload) {
  if (!payload || payload.object !== 'instagram' || !Array.isArray(payload.entry)) return [];
  const output = [];
  for (const entry of payload.entry) {
    for (const event of instagramMessagingEvents(entry)) {
      const message = event.message || {};
      if (!message.is_echo || message.is_deleted || !message.mid || !event.sender?.id || !event.recipient?.id) continue;
      const attachments = Array.isArray(message.attachments) ? message.attachments : [];
      output.push({ echo: true, externalEventId: `echo:${message.mid}`, mid: String(message.mid), businessId: String(event.sender.id), customerId: String(event.recipient.id), text: String(message.text || (attachments.length ? '📎 Sent an attachment' : '')).slice(0, 24000), appId: String(message.app_id || ''), timestamp: Number(event.timestamp || Date.now()) });
    }
  }
  return output;
}

const INSTAGRAM_MEDIA_TYPES = new Set(['image', 'video', 'audio', 'file', 'animated_image', 'share', 'ig_reel', 'reel', 'ig_post', 'story_mention']);

export function extractInstagramMessages(payload) {
  if (!payload || payload.object !== 'instagram' || !Array.isArray(payload.entry)) return [];
  const output = [];
  for (const entry of payload.entry) {
    for (const event of instagramMessagingEvents(entry)) {
      const message = event.message || {};
      const postback = event.postback || {};
      const referral = event.referral || message.referral || postback.referral || null;
      if (message.is_echo || message.is_deleted || message.is_unsupported || !event.sender?.id || !event.recipient?.id) continue;
      if (event.read || event.delivery) continue;
      const text = String(message.text || postback.title || '').trim();
      // What kind of message this is, for automations: a story reply, a story mention, a shared post/reel, a
      // photo or video, an ig.me link opening (referral), a button tap, or plain text.
      // Only real media count as attachments. Instagram also attaches its own cards (for example when it detects a
      // phone number or link in the text: type "fallback" / "template"); those are not something the customer sent,
      // and treating them as a photo made the AI talk about a photo and skip the real message.
      const attachments = (Array.isArray(message.attachments) ? message.attachments : []).filter(item => INSTAGRAM_MEDIA_TYPES.has(String(item?.type || '')));
      const types = attachments.map(item => String(item?.type || ''));
      const story = message.reply_to?.story || null;
      let kind = postback.payload || postback.title ? 'postback' : 'text';
      if (story) kind = 'story_reply';
      if (types.includes('story_mention')) kind = 'story_mention';
      else if (!story && types.some(type => ['share', 'ig_reel', 'reel', 'ig_post'].includes(type))) kind = 'share';
      else if (!story && !text && types.length) kind = 'media';
      if (!message.mid && !postback.mid && referral) kind = 'referral';
      if (!text && kind === 'text') continue;
      const externalEventId = String(message.mid || postback.mid || `${referral && !postback.mid ? 'referral' : 'postback'}:${sha256(JSON.stringify({sender:event.sender.id,recipient:event.recipient.id,payload:postback.payload||'',ref:referral?.ref||'',timestamp:event.timestamp||0})).slice(0,40)}`);
      output.push({ externalEventId, senderId: String(event.sender.id), recipientId: String(event.recipient.id), text: text.slice(0, 24000), kind, storyId: String(story?.id || '').slice(0, 200), storyUrl: String(story?.url || '').slice(0, 1500), attachmentTypes: types.slice(0, 10), attachmentUrl: String(attachments[0]?.payload?.url || '').slice(0, 1500), attachmentTitle: String(attachments[0]?.payload?.title || '').slice(0, 1500), attachmentMediaId: String(attachments[0]?.payload?.reel_video_id || attachments[0]?.payload?.ig_post_media_id || '').slice(0, 40), ref: String(referral?.ref || '').slice(0, 200), quickReplyPayload:String(message.quick_reply?.payload || postback.payload || '').slice(0, 1000), timestamp: Number(event.timestamp || Date.now()), raw: event });
    }
  }
  return output;
}

export function extractInstagramComments(payload) {
  if (!payload || payload.object !== 'instagram' || !Array.isArray(payload.entry)) return [];
  const output = [];
  for (const entry of payload.entry) {
    for (const change of Array.isArray(entry.changes) ? entry.changes : []) {
      if (!['comments', 'live_comments'].includes(change?.field)) continue;
      const value = change.value || {};
      const commentId = String(value.id || value.comment_id || '').trim();
      // A comment on a boosted post carries the ad's own media ID; original_media_id is the post the owner chose.
      const mediaId = String(value.media?.original_media_id || value.media?.id || value.media_id || '').trim();
      const senderId = String(value.from?.id || value.user_id || '').trim();
      if (!commentId || !mediaId || !senderId) continue;
      const rawTimestamp = Number(value.created_time || value.timestamp || entry.time || Math.floor(Date.now() / 1000));
      output.push({
        externalEventId: `comment:${commentId}`,
        commentId,
        accountId: String(entry.id || value.recipient_id || ''),
        mediaId,
        senderId,
        username: String(value.from?.username || value.username || '').slice(0, 200),
        text: String(value.text || '').trim().slice(0, 24000),
        live: change.field === 'live_comments',
        timestamp: rawTimestamp > 10_000_000_000 ? rawTimestamp : rawTimestamp * 1000,
        raw: value
      });
    }
  }
  return output.filter(item => item.accountId);
}

export async function listInstagramMedia({ instagramUserId, accessToken, fetchImpl = fetch, limit = 50 }) {
  const config = metaConfig();
  const url = new URL(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(instagramUserId)}/media`);
  url.search = new URLSearchParams({
    fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp',
    limit: String(Math.min(100, Math.max(1, Number(limit) || 50)))
  }).toString();
  const data = await jsonResponse(await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } }), 'instagram_media_failed');
  return (Array.isArray(data.data) ? data.data : []).map(item => ({
    id: String(item.id || ''), caption: String(item.caption || ''), media_type: String(item.media_type || ''),
    media_url: String(item.media_url || ''), thumbnail_url: String(item.thumbnail_url || ''),
    permalink: String(item.permalink || ''), timestamp: String(item.timestamp || '')
  })).filter(item => item.id);
}

export async function getInstagramMedia({ mediaId, accessToken, fetchImpl = fetch }) {
  const config = metaConfig();
  const url = new URL(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(mediaId)}`);
  url.search = new URLSearchParams({ fields: 'id,media_type,permalink,timestamp' }).toString();
  return jsonResponse(await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } }), 'instagram_media_lookup_failed');
}

export async function replyToInstagramComment({ commentId, message, accessToken, fetchImpl = fetch }) {
  const config = metaConfig();
  const response = await fetchImpl(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(commentId)}/replies`, {
    method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: String(message).slice(0, 1000) })
  });
  return jsonResponse(response, 'instagram_comment_reply_failed');
}

export async function sendInstagramPrivateReply({ instagramUserId, commentId, text, accessToken, quickReplies = [], buttons = [], fetchImpl = fetch }) {
  const config = metaConfig();
  const message = buildInstagramMessage({text,quickReplies,buttons});
  const response = await fetchImpl(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(instagramUserId)}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { comment_id: commentId }, message })
  });
  return jsonResponse(response, 'instagram_private_reply_failed');
}

export async function sendInstagramMessage({ instagramUserId, recipientId, text, quickReplies = [], buttons = [], accessToken, fetchImpl = fetch }) {
  const config = metaConfig();
  const message = buildInstagramMessage({text,quickReplies,buttons});
  const response = await fetchImpl(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(instagramUserId)}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { id: recipientId }, message })
  });
  return jsonResponse(response, 'instagram_send_failed');
}

export async function sendInstagramText(options) { return sendInstagramMessage(options); }

// Images, videos and card carousels (Instagram "generic template": up to 10 cards, each with up to 3 link buttons).
export async function sendInstagramRich({ instagramUserId, recipientId, block, accessToken, fetchImpl = fetch }) {
  const config = metaConfig();
  let message = null;
  if (['image', 'video', 'audio', 'file'].includes(block?.type) && /^https:\/\//i.test(String(block.url || ''))) message = { attachment: { type: block.type, payload: { url: String(block.url) } } };
  if (block?.type === 'cards') {
    const elements = (Array.isArray(block.cards) ? block.cards : []).slice(0, 10).map(card => ({
      title: String(card?.title || '').slice(0, 80) || ' ',
      ...(String(card?.subtitle || '').trim() ? { subtitle: String(card.subtitle).slice(0, 80) } : {}),
      ...(/^https:\/\//i.test(String(card?.image || '')) ? { image_url: String(card.image) } : {}),
      ...(/^https:\/\//i.test(String(card?.url || '')) ? { default_action: { type: 'web_url', url: String(card.url) } } : {}),
      ...((card?.buttons || []).filter(button => /^https:\/\//i.test(String(button?.url || '')) && String(button?.label || '').trim()).length ? { buttons: card.buttons.filter(button => /^https:\/\//i.test(String(button?.url || '')) && String(button?.label || '').trim()).slice(0, 3).map(button => ({ type: 'web_url', url: String(button.url), title: String(button.label).slice(0, 20) })) } : {})
    })).filter(card => card.title.trim());
    if (elements.length) message = { attachment: { type: 'template', payload: { template_type: 'generic', elements } } };
  }
  if (block?.type === 'text' && String(block.text || '').trim()) message = { text: String(block.text).slice(0, 1000) };
  if (!message) return null;
  const response = await fetchImpl(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(instagramUserId)}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { id: recipientId }, message })
  });
  return jsonResponse(response, 'instagram_send_failed');
}

// Conversation starters ("ice breakers"): up to 4 questions shown when someone opens a new chat with the business.
export async function setInstagramIceBreakers({ accessToken, questions = [], fetchImpl = fetch }) {
  const config = metaConfig();
  const items = questions.slice(0, 4).map(item => ({ question: String(item.question || '').slice(0, 80), payload: String(item.payload || '').slice(0, 1000) })).filter(item => item.question && item.payload);
  const url = `https://graph.instagram.com/${config.graphVersion}/me/messenger_profile`;
  const response = items.length
    ? await fetchImpl(url, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'instagram', ice_breakers: [{ call_to_actions: items, locale: 'default' }] }) })
    : await fetchImpl(`${url}?fields=${encodeURIComponent('["ice_breakers"]')}&platform=instagram`, { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } });
  return jsonResponse(response, 'instagram_ice_breakers_failed');
}

// Sender actions: 'typing_on', 'typing_off' or 'mark_seen' in the customer's Instagram chat.
export async function sendInstagramAction({ instagramUserId, recipientId, action, accessToken, fetchImpl = fetch }) {
  const config = metaConfig();
  const response = await fetchImpl(`https://graph.instagram.com/${config.graphVersion}/${encodeURIComponent(instagramUserId)}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient: { id: recipientId }, sender_action: action })
  });
  return jsonResponse(response, 'instagram_action_failed');
}

function normalizeQuickReplies(quickReplies) {
  return (Array.isArray(quickReplies) ? quickReplies : []).slice(0, 13).map((reply, index) => ({
    content_type: 'text', title: String(reply?.title || '').slice(0, 20),
    payload: String(reply?.payload || `HANSORA_REPLY_${index + 1}`).slice(0, 1000)
  })).filter(reply => reply.title);
}

function normalizeButtons(buttons) {
  return (Array.isArray(buttons) ? buttons : []).slice(0, 3).map(button => {
    const title = String(button?.title || '').trim().slice(0, 20);
    if (!title) return null;
    if (button?.type === 'web_url' && /^https:\/\//i.test(String(button.url || ''))) return {type:'web_url',url:String(button.url).trim(),title};
    if (button?.type === 'postback' && String(button.payload || '').trim()) return {type:'postback',title,payload:String(button.payload).slice(0,1000)};
    return null;
  }).filter(Boolean);
}

function buildInstagramMessage({text,quickReplies,buttons}) {
  const normalizedButtons = normalizeButtons(buttons);
  if (normalizedButtons.length) return {attachment:{type:'template',payload:{template_type:'button',text:String(text).slice(0,640),buttons:normalizedButtons}}};
  const message = {text:String(text).slice(0,1000)};
  const replies = normalizeQuickReplies(quickReplies);
  if (replies.length) message.quick_replies = replies;
  return message;
}

export { INSTAGRAM_SCOPES };
