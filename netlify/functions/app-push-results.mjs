// Once a minute: "Your video is ready" for creations that finished (the app shows nothing extra while it is open).
import { supabaseRequest, rows } from '../../lib/automation/db.mjs';
import { pushAccount, resultsPush, sendPushToUser } from '../../lib/push/fcm.mjs';

export const config = { schedule: '* * * * *' };
export default async (request) => {
  const payload = await request.json().catch(() => null);
  if (!payload?.next_run) return new Response(null, { status: 401 });
  if (!pushAccount()) return Response.json({ ok: true, off: true });
  const users = rows(await supabaseRequest('/rest/v1/rpc/app_push_claim_results', { method: 'POST', body: {} }));
  for (let i = 0; i < users.length; i += 10) {
    await Promise.allSettled(users.slice(i, i + 10).map((row) => sendPushToUser({ userId: row.user_id, ...resultsPush(row) })));
  }
  return Response.json({ ok: true, users: users.length });
};
