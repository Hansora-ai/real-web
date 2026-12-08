// Debits recorded generation spends from users' Creem "generation" wallets, and reverses refunded ones.
// Run every 5 minutes by netlify/functions/creem-credits-sync.mjs.
//
// - The debit carries the moderation ID that cleared the generation (Creem refuses a spend without one).
// - Creem accepts a moderation ID for 24 hours, so a spend still pending after 23 hours is marked expired.
// - A user can also hold credits bought through Dodo or YooMoney, or free credits. The generation was already paid
//   from that Hansora balance, so when the wallet holds less than the cost, the missing credits are first added to
//   the wallet (a credit with its own idempotency key, reference "hansora_balance"), then the full cost is debited.
//   This way every paid generation is spent from the Creem wallet with its moderation ID.
// - Each debit has an idempotency key per moderation ID, so a retry never charges twice.
import { creemClient, toCreemUnits } from './creem.mjs';
import { ensureCreemAccount } from './creem-account.mjs';
import * as defaultStore from './creem-store.mjs';

const MAX_AGE_MS = 23 * 3600 * 1000;
const REFUND_WINDOW_MS = 3 * 24 * 3600 * 1000;
const MAX_ATTEMPTS = 10;

export async function debitPending({ client = creemClient(), store = defaultStore, now = Date.now(), limit = 50 } = {}) {
  const summary = { debited: 0, empty: 0, expired: 0, failed: 0, retry: 0 };
  for (const spend of await store.pendingSpends(limit)) {
    const id = spend.moderation_id;
    if (now - Date.parse(spend.created_at) > MAX_AGE_MS) {
      await store.updateSpend(id, { status: 'expired' }); summary.expired++; continue;
    }
    try {
      // First generation of a user without a wallet: create their Creem customer and wallet now.
      if (!spend.account_id) {
        const account = await ensureCreemAccount(spend.user_id, { client, store });
        spend.account_id = account.account_id;
        await store.updateSpend(id, { account_id: spend.account_id });
        summary.wallets_created = (summary.wallets_created || 0) + 1;
      }
      const units = toCreemUnits(spend.cost);
      const balance = Math.floor(await client.balance(spend.account_id));
      if (units <= 0) { await store.updateSpend(id, { status: 'no_creem_balance' }); summary.empty++; continue; }
      if (balance < units) {
        await client.credit(spend.account_id, {
          amount: units - Math.max(0, balance),
          reference: `hansora_balance:${id}`.slice(0, 200),
          idempotencyKey: `hansora_topup_${id}`.slice(0, 200),
        });
        summary.topped_up = (summary.topped_up || 0) + 1;
      }
      const amount = units;
      const debit = await client.debit(spend.account_id, {
        amount,
        moderationId: id,
        reference: `hansora:${spend.tool || 'generation'}:${spend.run_id || id}`.slice(0, 200),
        idempotencyKey: `hansora_debit_${id}`.slice(0, 200),
      });
      await store.updateSpend(id, { status: 'debited', debit_id: debit?.id || debit?.transaction_id || null, debited_units: amount, error: null });
      summary.debited++;
    } catch (error) {
      const code = String(error?.code || '');
      if (code === 'no_email') { await store.updateSpend(id, { status: 'failed', error: 'user has no email for a Creem customer' }); summary.failed++; continue; }
      if (code === 'insufficient_balance') { await store.updateSpend(id, { status: 'no_creem_balance' }); summary.empty++; continue; }
      const attempts = Number(spend.attempts || 0) + 1;
      // Moderation errors (expired, unknown, already used) and other refusals will not succeed on retry.
      const final = attempts >= MAX_ATTEMPTS || code.startsWith('moderation') || (error?.status >= 400 && error?.status < 500 && error?.status !== 429 && error?.status !== 409);
      await store.updateSpend(id, { status: final ? 'failed' : 'pending', attempts, error: `${error?.message || 'error'} ${code}`.trim().slice(0, 300) });
      console.error('creem_debit_failed', JSON.stringify({ moderation_id: id, status: error?.status, code, final }));
      final ? summary.failed++ : summary.retry++;
    }
  }
  return summary;
}

export async function reverseRefunded({ client = creemClient(), store = defaultStore, now = Date.now(), limit = 100 } = {}) {
  const summary = { reversed: 0, checked: 0 };
  const since = new Date(now - REFUND_WINDOW_MS).toISOString();
  for (const spend of await store.debitedSpendsToCheck(since, limit)) {
    summary.checked++;
    try {
      if (!spend.debit_id || !(await store.generationRefunded(spend.user_id, spend.run_id))) continue;
      await client.reverse(spend.account_id, { transactionId: spend.debit_id, idempotencyKey: `hansora_reverse_${spend.moderation_id}`.slice(0, 200) });
      await store.updateSpend(spend.moderation_id, { status: 'reversed' });
      summary.reversed++;
    } catch (error) {
      console.error('creem_reverse_failed', JSON.stringify({ moderation_id: spend.moderation_id, status: error?.status, code: error?.code }));
    }
  }
  return summary;
}
