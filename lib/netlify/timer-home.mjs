// The timers live on Cloudflare since the move (docs/cloudflare-move.md). Netlify, kept as a backup, still calls them, but
// there they must do nothing: two sets could refund or send a message twice. Only Cloudflare has the setting TIMERS.
// To bring them back to Netlify: first empty TIMERS in wrangler.jsonc, then make this function return `handler`.
export function timerAtHome(handler, env = process.env) {
  return async (...args) => env.TIMERS ? handler(...args) : Response.json({ ok: true, skipped: 'timers_run_on_cloudflare' });
}
