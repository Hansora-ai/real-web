// The owner's private report about the Android app (the "App" tab of /business). Owner only, like the profit page.
import { requireOwner, database, json, INTERNAL_IDS } from '../../lib/business/access.mjs';
import { dayNumber, dateString } from '../../public/business/finance.mjs';
import { buildAppReport } from '../../lib/business/app-report.mjs';

export async function handler(event, deps = {}) {
  try {
    if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed.' });
    const auth = await (deps.requireOwner || requireOwner)(event);
    const { start, end } = event.queryStringParameters || {};
    if (!start || !end || !(dayNumber(end) >= dayNumber(start)) || dayNumber(end) - dayNumber(start) > 92) return json(400, { error: 'Choose at most 93 days.' });
    const data = await (deps.database || database)(auth, 'rpc/app_activity_rows', { method: 'POST', body: JSON.stringify({ p_from: `${start}T00:00:00Z`, p_to: `${dateString(dayNumber(end) + 1)}T00:00:00Z` }) });
    return json(200, buildAppReport(data, INTERNAL_IDS));
  } catch (error) {
    return json(error.status || 500, { error: error.status ? error.message : 'The app report is not available right now.' });
  }
}
