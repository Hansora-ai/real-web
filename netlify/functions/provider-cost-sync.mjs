// Every 10 minutes: asks KIE and reAPI what each finished generation really cost and saves it, so the profit
// dashboard shows real costs instead of estimates (see lib/business/provider-costs.mjs).
import { syncProviderCosts } from "../../lib/business/provider-costs.mjs";

export const config = { schedule: "*/10 * * * *" };

export default async () => {
  try {
    const result = await syncProviderCosts();
    console.log("provider_cost_sync", JSON.stringify(result));
    return new Response(JSON.stringify({ ok: true, ...result }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("provider_cost_sync failed", error?.message || error);
    return new Response(JSON.stringify({ ok: false, error: String(error?.message || error) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
};
