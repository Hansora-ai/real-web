// Mixes a finished Hansora Music & Sounds production (lib/audio-production/finish.cjs). Internal calls only.
const { json } = require('../../lib/henshin/common.cjs');
const production = require('../../lib/audio-production/finish.cjs');
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { ok: false });
  if (!production.internal(event)) return json(401, { ok: false });
  const { id } = JSON.parse(event.body || '{}');
  if (!/^[a-f0-9-]{36}$/i.test(id || '')) return json(400, { ok: false });
  return json(200, await production.finish(id));
};
