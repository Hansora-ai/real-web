// One-time helper for the move to Cloudflare: Netlify shows locked keys only to code that runs on Netlify, so its
// production build sends them straight to the Cloudflare trial. Does nothing without CLOUDFLARE_COPY_TOKEN, prints
// names only, and never fails the build. Remove it after the move.
import { fileURLToPath } from 'node:url';

const TARGET = 'https://api.cloudflare.com/client/v4/accounts/902c85dc3fb8ecbf763265e5aa4d7978/workers/scripts/hansora-test/secrets-bulk';

// TELEGRAM_BOT_TOKEN waits for the switch: connecting Telegram on the trial would move the live bot's messages to it.
export const KEYS = `
AIREITER_API_KEY CONTACT_FROM_EMAIL CONTACT_TO_EMAIL CREEM_API_KEY CREEM_CREDITS CREEM_TEST_USER_IDS
CREEM_WEBHOOK_SECRET DODO_AUTO_TOPUP_PRODUCT_ID DODO_PAYMENTS_API_KEY DODO_WEBHOOK_SECRET Elevan_labs_api
Elevan_labs_api1 ELEVENLABS_API_KEY FIREBASE_SERVICE_ACCOUNT GOOGLE_API_KEY HANSORA_AUTOMATION_ENCRYPTION_KEY
HANSORA_AUTOMATION_INTERNAL_SECRET HANSORA_AUTOMATION_OAUTH_SECRET HANSORA_QUEUE_SECRET
HANSORA_TEAM_TELEGRAM_BOT_TOKEN HANSORA_TEAM_TELEGRAM_CHAT_ID HEYGEN_API_KEY HF_API_KEY HF_SECRET KIE_API_KEY
KIE_BASE_URL KIE_CREATE_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET LIVEKIT_TWILIO_TRUNK_ID LIVEKIT_URL MAKE_WEBHOOK_URL
META_CONVERSIONS_API_TOKEN META_INSTAGRAM_APP_ID META_INSTAGRAM_APP_SECRET META_INSTAGRAM_REDIRECT_URI META_PIXEL_ID
META_WEBHOOK_VERIFY_TOKEN META_WHATSAPP_APP_ID META_WHATSAPP_APP_SECRET META_WHATSAPP_CONFIGURATION_ID
MOTION_RENDER_SECRET MOTION_RENDER_URL OPENAI_ADS_CAPI_KEY OPENAI_API_KEY REAPI_API_KEY REPLICATE_API_KEY
REPLICATE_BASE_URL RESEND_API_KEY REVENUECAT_WEBHOOK_AUTH SALES_AGENT_ENABLED SALES_AGENT_PROVIDER
SALES_TELEGRAM_BOT_TOKEN SALES_TELEGRAM_CHAT_ID seedance_cheap SUPABASE_BUCKET SUPABASE_SERVICE_ROLE
SUPABASE_SERVICE_ROLE_KEY SUPABASE_URL SWEEPER_URL TIKTOK_APP_ID TIKTOK_APP_SECRET TIKTOK_AUTH_URL TWILIO_ACCOUNT_SID
TWILIO_AUTH_TOKEN TWILIO_TRUNK_SID UnificAlly_API YOOMONEY_ACCESS_TOKEN YOOMONEY_NOTIFICATION_SECRET
`.trim().split(/\s+/);

export async function copyKeys(env = process.env, send = fetch, log = console.log) {
  const token = String(env.CLOUDFLARE_COPY_TOKEN || '').trim();
  if (!token || env.CONTEXT !== 'production') return false;
  const found = KEYS.filter((name) => env[name]);
  const missing = KEYS.filter((name) => !env[name]);
  try {
    const response = await send(TARGET, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ secrets: Object.fromEntries(found.map((name) => [name, { name, text: env[name], type: 'secret_text' }])) }),
      signal: AbortSignal.timeout(30_000),
    });
    // Only codes: an error text could repeat something from the request.
    const codes = response.ok ? '' : (await response.json().catch(() => ({}))).errors?.map((error) => Number(error.code)).join(', ');
    log(`Cloudflare keys: ${response.ok ? `${found.length} copied` : `not copied, status ${response.status}, code ${codes || '-'}`}.`);
    if (missing.length) log(`Cloudflare keys not set here: ${missing.join(', ')}.`);
    return response.ok;
  } catch (error) {
    log(`Cloudflare keys: not copied, ${error?.name || 'error'}.`);
    return false;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await copyKeys();
