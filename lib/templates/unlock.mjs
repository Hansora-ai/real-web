// Video templates (phone app): what the app sends before it saves a template video.
// The video itself is made on the phone (no AI), but the person's photos and videos go into it, so before the export
// is unlocked the server checks small frames of every clip and the text typed on screen:
//   - unlocked with an ad use:   OpenAI check (free-gen-template, same as free generations, fail closed)
//   - unlocked with credits:     Creem Moderation API + the same OpenAI frame check (template-unlock)
export const TEMPLATE_CREDITS = 2; // stored credits; shown as 20⚡ in the app. Bought once, the template stays unlocked.
export const MAX_FRAMES = 12;
const MAX_FRAME_CHARS = 400_000; // a small JPEG (about 300 KB) as a data URL
const FRAME = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const TEMPLATE_ID = /^[a-z0-9-]{2,40}$/;
const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;

// { runId, template, name, text, frames } or { error }.
export function readTemplateInput(body = {}) {
  const runId = String(body.run_id || '');
  if (!RUN_ID.test(runId)) return { error: 'invalid_run_id' };
  const template = String(body.template || '');
  if (!TEMPLATE_ID.test(template)) return { error: 'invalid_template' };
  const name = String(body.name || template).replace(/[^\p{L}\p{N} '&-]/gu, '').slice(0, 60) || template;
  const texts = Array.isArray(body.texts) ? body.texts : [];
  if (texts.length > 20) return { error: 'too_many_texts' };
  const text = texts.map((t) => String(t || '').trim().slice(0, 120)).filter(Boolean).join('\n');
  const frames = Array.isArray(body.frames) ? body.frames : [];
  if (!frames.length) return { error: 'frames_required' };
  if (frames.length > MAX_FRAMES) return { error: 'too_many_frames' };
  if (!frames.every((f) => typeof f === 'string' && f.length <= MAX_FRAME_CHARS && FRAME.test(f))) return { error: 'invalid_frame' };
  return { runId, template, name, text, frames };
}

// The text screened by Creem (it has no image input): the template, the clips and every word shown on screen.
export function screeningText({ name, text, frames }) {
  return `Make a short video with the "${name}" video template from the user's ${frames.length} photos or videos.` +
    (text ? `\nText shown on screen:\n${text}` : '');
}

// Counts one export of a template (video_templates.uses, seen in Supabase). Never blocks or fails an export.
export async function countTemplateUse(request, template) {
  try { await request('/rest/v1/rpc/video_template_used', { method: 'POST', body: { p_template: template } }); }
  catch (error) { console.warn('template use not counted', { template, message: error?.message }); }
}
