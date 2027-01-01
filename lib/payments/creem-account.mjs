// Each Hansora user's Creem customer and "generation" credit wallet, created the first time they need one: when
// they open a Creem checkout, or when creem-credits-sync debits their first generation. Creem requires that every
// customer generates through a Customer Credits wallet.
import * as defaultStore from './creem-store.mjs';

export async function ensureCreemAccount(userId, { client, store = defaultStore, email } = {}) {
  const { customerId, ready } = await startCreemAccount(userId, { client, store, email });
  const account = await ready;
  return { ...account, customer_id: customerId };
}

// The same, in two parts, so a checkout does not wait for the wallet before it is created: resolves as soon as the
// Creem customer is known. `ready` resolves when the wallet exists and the row is saved. Always wait for `ready` before
// sending the buyer to pay: Creem adds purchased credits to that wallet, and the webhook finds the user by that row.
// `existing` is the creem_accounts row (or null) when the caller already read it.
export async function startCreemAccount(userId, { client, store = defaultStore, email, existing } = {}) {
  if (existing === undefined) existing = await store.getAccount(userId);
  if (existing?.account_id) return { customerId: existing.customer_id, ready: Promise.resolve(existing) };
  const address = email || await store.userEmail(userId);
  if (!address) throw Object.assign(new Error('creem_account_needs_email'), { code: 'no_email' });
  const customer = await client.ensureCustomer({ userId, email: address });
  const ready = (async () => {
    const wallet = await client.ensureWallet(customer.id);
    await store.saveAccount({ userId, customerId: customer.id, accountId: wallet.id });
    return { user_id: userId, customer_id: customer.id, account_id: wallet.id };
  })();
  return { customerId: customer.id, ready };
}
