// Old address of Kid Cartoon, still called by app versions up to 1.2.0. It applies exactly the same rules as
// app-kid-cartoon.mjs: phone app only, credits bought in the app only, OpenAI check, nothing sent to Creem
// (listed in NOT_GENERATORS in lib/content-safety/creem-moderation.mjs). Those versions show `error` as it is, so
// it carries the readable message here. Remove this file when nobody uses 1.2.0 any more.
exports.handler = async (event) => {
  const { handleAppKidCartoon } = await import('../../lib/app-credits/kid-cartoon.mjs');
  const res = await handleAppKidCartoon(event);
  let body;
  try { body = JSON.parse(res.body || '{}'); } catch { return res; }
  if (body.ok || !body.message || body.error === 'tool_retired') return res;
  return { ...res, body: JSON.stringify({ ...body, code: body.code || body.error, error: body.message }) };
};
