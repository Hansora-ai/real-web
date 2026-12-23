// Buy clicks for Creem checkouts, in public.buy_click_events (the same table the Dodo checkouts used).
//
//   clicked    creem-checkout opened a Creem checkout for the user (payment_id = the Creem checkout id, "ch_...")
//   succeeded  creem-webhook got checkout.completed for that checkout
//   abandoned  still not paid 60 minutes later (creem-credits-sync marks it). Creem sends no webhook for a declined
//              or closed checkout, so "abandoned" covers both: the reason is only in the Creem dashboard (Payments).
//
// The daily reports read these rows, and the lifecycle emails send their "you didn't finish your purchase" email
// for abandoned rows (lib/lifecycle/plan.mjs, path A), after checking that the person has not paid since.
// Analytics only: nothing here grants credits, and every error is swallowed so a checkout or webhook never fails
// because of it.
import { CREDIT_PRODUCTS } from './creem.mjs';
import { rest as defaultRest } from './creem-store.mjs';

const q = encodeURIComponent;
export const ABANDON_AFTER_MINUTES = 60;

function pagePath(returnUrl) {
  try { return new URL(String(returnUrl || '')).pathname.slice(0, 200) || null; } catch { return null; }
}

// Called right after a Creem checkout was created.
export async function recordCheckoutClick({ userId, email, productId, checkoutId, returnUrl }, { rest = defaultRest } = {}) {
  // Credit packs only: the table requires credits > 0, and monthly plans are tracked by their subscription rows.
  const credits = Number(CREDIT_PRODUCTS[productId]?.credits || 0);
  if (!userId || !checkoutId || !(credits > 0)) return false;
  try {
    await rest('buy_click_events', {
      method: 'POST', prefer: 'return=minimal',
      body: [{
        user_id: userId, email: email || null, event_name: 'buy_clicked', credits,
        product_id: productId || null, page_path: pagePath(returnUrl), checkout_status: 'clicked', payment_id: String(checkoutId),
      }],
    });
    return true;
  } catch (error) {
    console.warn('creem_buy_click_record_failed', JSON.stringify({ message: error?.message, status: error?.status }));
    return false;
  }
}

// Called for checkout.completed: marks that checkout's click as paid.
export async function markCheckoutPaid(event, { rest = defaultRest, now = () => new Date() } = {}) {
  const checkout = event?.object || {};
  const checkoutId = String(checkout.id || '');
  if (!checkoutId) return 0;
  try {
    const rows = await rest(`buy_click_events?payment_id=eq.${q(checkoutId)}&checkout_status=neq.succeeded`, {
      method: 'PATCH', prefer: 'return=representation',
      body: { checkout_status: 'succeeded', failure_reason: null, status_updated_at: now().toISOString() },
    });
    return Array.isArray(rows) ? rows.length : 0;
  } catch (error) {
    console.warn('creem_buy_click_paid_failed', JSON.stringify({ message: error?.message, status: error?.status }));
    return 0;
  }
}

// Creem checkouts opened more than an hour ago and still not paid.
export async function markStaleCheckouts({ rest = defaultRest, now = () => new Date() } = {}) {
  const cutoff = new Date(now().getTime() - ABANDON_AFTER_MINUTES * 60 * 1000).toISOString();
  try {
    const rows = await rest(`buy_click_events?checkout_status=eq.clicked&payment_id=like.ch_*&created_at=lt.${q(cutoff)}`, {
      method: 'PATCH', prefer: 'return=representation',
      body: { checkout_status: 'abandoned', failure_reason: 'not_paid_within_60_minutes', status_updated_at: now().toISOString() },
    });
    return Array.isArray(rows) ? rows.length : 0;
  } catch (error) {
    console.warn('creem_buy_click_stale_failed', JSON.stringify({ message: error?.message, status: error?.status }));
    return 0;
  }
}
