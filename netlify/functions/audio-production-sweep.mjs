// Every minute: productions whose parts are ready start mixing; productions whose needed part failed or took too
// long are closed and their parts refunded (lib/audio-production/finish.cjs).
import common from '../../lib/henshin/common.cjs';
import production from '../../lib/audio-production/finish.cjs';
export const config = { schedule: '* * * * *' };
export default async (request) => {
  // Scheduled functions have no public URL; match Netlify's payload as an extra guard.
  const payload = await request.json().catch(() => null);
  if (!payload?.next_run) return new Response(null, { status: 401 });
  const rows = await common.db(`user_generations?meta->>source=eq.${production.SOURCE}&meta->>status=in.(processing,mix_retry,mixing)&select=id,user_id,result_url,created_at,meta&order=created_at.asc&limit=20`) || [];
  let nudged = 0;
  await Promise.allSettled(rows.map(async (row) => {
    // A worker that died while mixing: its lease ran out, so the row goes back to waiting.
    if (row.meta.status === 'mixing') {
      if (Number(row.meta.mix_lease_until) > Date.now()) return;
      await common.db(`user_generations?id=eq.${row.id}&meta->>mix_lease=eq.${encodeURIComponent(row.meta.mix_lease || '')}`, { method: 'PATCH', body: JSON.stringify({ meta: { ...row.meta, status: 'mix_retry', mix_lease_until: 0 } }) });
      row = { ...row, meta: { ...row.meta, status: 'mix_retry', mix_lease_until: 0 } };
    }
    if (await production.nudge(row)) nudged += 1;
  }));
  return Response.json({ ok: true, nudged });
};
