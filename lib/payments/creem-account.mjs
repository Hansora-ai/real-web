// Each Hansora user's Creem customer and "generation" credit wallet, created the first time they need one: when
// they open a Creem checkout, or when creem-credits-sync debits their first generation. Creem requires that every
// customer generates through a Customer Credits wallet.
import * as defaultStore from './creem-store.mjs';

export async function ensureCreemAccount(userId, { client, store = defaultStore, email } = {}) {
  const existing = await store.getAccount(userId);
  if (existing?.account_id) return existing;
  const address = email || await store.userEmail(userId);
  if (!address) throw Object.assign(new Error('creem_account_needs_email'), { code: 'no_email' });
  const customer = await client.ensureCustomer({ userId, email: address });
  const wallet = await client.ensureWallet(customer.id);
  await store.saveAccount({ userId, customerId: customer.id, accountId: wallet.id });
  return { user_id: userId, customer_id: customer.id, account_id: wallet.id };
}
