// Free generations (rewarded ads): shared server helpers. See supabase/migrations/20261212120000_free_generations.sql.
import { supabaseRequest } from '../automation/db.mjs';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
export const json = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });

export const rpc = (name, body, request = supabaseRequest) => request(`/rest/v1/rpc/${name}`, { method: 'POST', body });

// The visitor's country from Netlify (used only for per-country offer numbers).
export function countryOf(event = {}) {
  const h = event.headers || {};
  const direct = String(h['x-country'] || h['X-Country'] || '').trim();
  if (/^[A-Za-z]{2}$/.test(direct)) return direct.toUpperCase();
  try {
    const geo = JSON.parse(Buffer.from(String(h['x-nf-geo'] || ''), 'base64').toString('utf8'));
    const code = geo && geo.country && geo.country.code;
    if (/^[A-Za-z]{2}$/.test(code || '')) return code.toUpperCase();
  } catch (_) {}
  return null;
}
