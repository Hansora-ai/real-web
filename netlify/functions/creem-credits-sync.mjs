// Every 5 minutes: debits recorded generation spends from users' Creem credit wallets with their moderation IDs, and
// every 30 minutes reverses debits of generations that were refunded. See lib/payments/creem-sync.mjs.
import { debitPending, reverseRefunded } from "../../lib/payments/creem-sync.mjs";
import { creemCreditsMode } from "../../lib/payments/creem-spend.mjs";
import { storeConfigured } from "../../lib/payments/creem-store.mjs";

export default async function handler() {
  if (creemCreditsMode() === "off" || !process.env.CREEM_API_KEY || !storeConfigured()) return new Response("off", { status: 200 });
  const result = { debits: await debitPending() };
  if (new Date().getUTCMinutes() % 30 < 5) result.refunds = await reverseRefunded();
  console.info("creem_credits_sync", JSON.stringify(result));
  return new Response(JSON.stringify(result), { status: 200, headers: { "Content-Type": "application/json" } });
}

export const config = { schedule: "*/5 * * * *" };
