// Once a minute: finish free images and videos whose page is no longer open (the person went to History or closed the
// app). The result is saved to history, app-push-results then sends "Your video is ready". Same checks as the open page
// (free-gen-check): safety check of the result, a failed or too old job gives the watched ads back.
import { supabaseRequest, rows } from '../../lib/automation/db.mjs';
import { RUN_ID } from './free-gen-create.mjs';
import { followFreeGeneration } from './free-gen-check.mjs';

export const config = { schedule: '* * * * *' };

export async function sweep({ request = supabaseRequest, follow = followFreeGeneration, now = Date.now } = {}) {
  // Not settled yet = still running, or finished while nobody looked. The first 45 seconds belong to the open page.
  const before = new Date(now() - 45000).toISOString();
  const list = rows(await request(`/rest/v1/free_gen_spends?status=eq.reserved&kind=in.(image,video)&created_at=lt.${encodeURIComponent(before)}&select=run_id,user_id&order=created_at.desc&limit=24`))
    .filter((row) => RUN_ID.test(row.run_id || ''));
  let finished = 0;
  for (let i = 0; i < list.length; i += 6) {
    const results = await Promise.allSettled(list.slice(i, i + 6).map((row) => follow(row.user_id, row.run_id)));
    for (const r of results) {
      if (r.status === 'rejected') console.error('free gen sweep failed', { message: r.reason?.message });
      else if (r.value?.body?.status && r.value.body.status !== 'pending') finished += 1;
    }
  }
  return { checked: list.length, finished };
}

export default async (request) => {
  const payload = await request.json().catch(() => null);
  if (!payload?.next_run) return new Response(null, { status: 401 });
  return Response.json({ ok: true, ...(await sweep()) });
};
