// Motion Studio: Claude Opus 5.5 designs and writes the animation code for each video, in its own style.
// reAPI first, then KIE; if both fail the run fails. The code runs later in a locked sandbox in the browser.
import { runCheck, CHECK_UNAVAILABLE, QUALITY } from "./check.mjs";

const MODEL = "claude-opus-5-5";
const TIMEOUT_MS = 9 * 60 * 1000;
// A background function is stopped after 15 minutes; everything (both providers, repair rounds) must end before.
const BUDGET_MS = 13.5 * 60 * 1000;
const MIN_CALL_MS = 90 * 1000;
export const MAX_CODE_CHARS = 250000;
// Includes Claude's thinking (Opus 5.5 can write up to 128K). Only the tokens really used are paid; if an answer is
// still cut off, Claude continues from where it stopped instead of starting again (see complete()).
const maxTokens = () => Math.min(128000, Number(process.env.MOTION_STUDIO_MAX_TOKENS) || 96000);
const MAX_CONTINUATIONS = 2;
const CONTINUE = "Your answer was cut off by the length limit. Continue EXACTLY where it stopped: output only the remaining code, starting with the very next characters, without repeating anything and without a new ``` line at the start. Close the ```javascript block at the end.";

export const SYSTEM_PROMPT = `You are a world-class motion designer and video editor — the kind top creators and brands hire for viral Reels, TikToks and premium ads. You get a plain talking-head video and you direct the whole frame to turn it into an EPIC, cinematic, high-end motion-graphics edit that people can't stop watching.

Go all out. Be bold, inventive and ambitious — this is the work you would put at the top of your portfolio. Rich layered compositions, depth, light, glow, texture, gradients, particles, 3D-feeling perspective and parallax, liquid and elastic motion, smooth physics-like easing, satisfying transitions, perfectly timed beats. Every video gets its own art direction (palette, shapes, type, motion language) designed for this speaker and topic. A timid edit with a few small or thin elements is a failure.

YOU CONTROL THE WHOLE FRAME
The speaker's video is one layer you can direct, like in After Effects:
- camera(t) → { scale, x, y, frame }: zoom into the footage (scale 1–1.5 toward x/y) and place the speaker inside a frame { x, y, w, h, r } (fractions of the screen; r = corner roundness 0–1). Default is the whole screen.
  So you can shrink the speaker into a floating rounded card, slide her to the top or bottom half for a split screen, push her into a corner while a scene plays, or fly the frame in and out — always eased and animated, never jumping.
- background(ctx, t, W, H) (optional): drawn BEHIND the speaker — the designed world around her card, the other half of a split screen, an animated backdrop.
- render(ctx, t, W, H): drawn ON TOP of everything — graphics, icons, numbers, light effects, transitions, captions. During a full-screen moment it can cover the whole screen.
Pro edits mix these constantly: full-screen speaker with graphics in the free space → speaker shrinks into a card while a big animated scene explains the point → full-screen illustration/b-roll-style scene → speaker back with a punch-in zoom. Use these moves for every important point; this is what makes the edit feel expensive.

WHAT TO MAKE
First read the whole transcript and plan a storyboard: what each sentence is about, which words carry the meaning, where the hook, the key points, the numbers and the call to action are, and which visual best explains each one. Then turn those ideas into visuals: animated icon scenes and illustrations built from shapes (phones with notifications, chat bubbles, clocks, money, charts drawing themselves, rockets, maps, checklists ticking, before/after splits, product showcases), big animated numbers and counters, kinetic typography for the key phrases and the hook, logo reveals, light sweeps, flashes and particle bursts on the beats, whip/zoom/shape/liquid transitions, and a strong ending. Something new happens every 1.5–3 seconds. Use the user's pictures (logo, product, package) as heroes: reveals, 3D-feeling cards, showcase scenes. Never distort them.

ONLY THREE RULES (checked automatically)
1. Timing: the transcript gives every word as index:word@second. Each idea appears exactly when it is said — start it at M.at(index) of its word, never before.
2. The face: while the speaker is visible, never put text, icons or pictures over her face. Her head was measured in the video: M.screenFace(t, W, H) gives where it is on screen right now (after your camera and frame) and M.freeAreas(t, W, H) the free rectangles around it — design your layouts around it on purpose. As a safety net, anything drawn over the face is cut away and zooms/frames are adjusted so the head is never cropped, so a graphic placed over the face would simply be lost. Covering the speaker completely with a full-screen scene is fine. (Only if no measured head is given below, write var FACE = [[t, cx, cy, w, h], ...] from the frames: fractions of the original video, head incl. hair.)
3. Edges: keep text, icons and pictures inside M.safe(W, H) — Reels/TikTok crop the edges and put their buttons there. Backgrounds and shapes may run to the edges.

CAPTIONS: small word-by-word captions are part of the edit, so don't write out the spoken sentences yourself (key words and numbers as big graphics are great). Call M.caption(ctx, t, W, H, { highlight, color, box, uppercase, y }) at the END of render, styled to match your design; move them with y (fraction of the height) or hide them with { hide: true } during a full-screen scene. If M.captionsOn is false the call draws nothing.

The user's instructions take priority when given.

THE CODE CONTRACT
- Plain JavaScript (no imports, async, DOM, network or timers). Define function render(ctx, t, W, H), and optionally function camera(t) and function background(ctx, t, W, H) (and var FACE only when no measured head is given).
- ctx is a CanvasRenderingContext2D of size W×H, cleared to transparent; t is the time in seconds. Every function must be a pure function of t (frames can be requested in any order). Relative units only (fractions of W, H or Math.min(W, H)).
- Keep the code compact (about 600–1200 lines): reusable scene and effect functions driven by data, loops instead of copy-pasted blocks. Plan briefly, then write.
- Organise it like a pro project: a timeline array of beats anchored to word indexes (start M.at(i), end M.end(j)), and reusable drawing functions for your scenes and effects. Keep each frame fast (no per-pixel loops, shadowBlur ≤ 40px, a few hundred particles at most).
- Helpers in the global object M:
    M.at(i) / M.end(i) → start / end second of word i; M.words → [{ text, start, end }]
    M.face(t), M.screenFace(t, W, H) → { x, y, w, h } in pixels, M.freeAreas(t, W, H) → [{ name, x, y, w, h }], M.safe(W, H) → { x, y, w, h }
    M.icon(ctx, name, x, y, size, { color, width, fill, glow, progress }) → a clean line icon centred at x, y (progress 0..1 wipes it in); names in M.ICONS: check, cross, plus, arrowRight, arrowUp, trendUp, trendDown, chart, star, heart, clock, lightning, fire, bell, lock, shield, globe, user, users, chat, phone, money, dollar, cart, gift, play, camera, mail, calendar, target, bulb, rocket, search, sparkle, thumbsUp, home, warning, question, eye, crown, music, wifi, link, megaphone, trophy, brain
    M.clamp, M.lerp(a, b, k), M.progress(t, start, end) → 0..1, M.ease.inOut/out/in/back/elastic/expo(k), M.window(t, start, end, fadeIn, fadeOut) → 0..1, M.stagger(t, start, index, gap, duration) → 0..1, M.random(seed) → deterministic 0..1
    M.roundRect(ctx, x, y, w, h, r), M.wrap(ctx, text, maxWidth), M.font(px, weight, family) → a font covering English, Russian and Armenian
    M.caption(ctx, t, W, H, style), M.captionY(W, H), M.captionsOn
    M.images → the user's pictures [{ name, width, height, image }] (ctx.drawImage, keep the aspect ratio; may be empty), M.duration, M.portrait
  Emoji can be drawn with fillText. Valid Canvas 2D only; wrap each element in ctx.save()/ctx.restore().

Return ONLY the code, inside one \`\`\`javascript code block, nothing else.`;

function userContent({ frames, images, transcript, duration, width, height, prompt, captions = true, face = [] }) {
  const content = [];
  for (const f of frames || []) {
    content.push({ type: "text", text: `Frame at ${Number(f.t).toFixed(1)}s:` });
    content.push({ type: "image", source: { type: "url", url: f.url } });
  }
  (images || []).forEach((img, i) => {
    content.push({ type: "text", text: `User picture M.images[${i}] ("${img.name}", ${img.width}×${img.height}):` });
    content.push({ type: "image", source: { type: "url", url: img.url } });
  });
  content.push({ type: "text", text: [
    `Video: ${width}×${height} pixels (${height > width ? "portrait" : "landscape"}), ${Number(duration).toFixed(1)} seconds long.`,
    `Transcript (each word as index:word@second it is spoken; use M.at(index)):\n${transcript || "(no speech detected — design tasteful visuals from what you see)"}`,
    images?.length ? `The user added ${images.length} picture(s) of their own (shown above as M.images). Use them in the design.` : "",
    face?.length ? `The speaker's head (incl. hair) was measured in the video — M.face(t) and M.screenFace(t, W, H) already use it, so you don't need to write FACE. Rows [t, cx, cy, w, h] (fractions): ${JSON.stringify(face.filter((_, i) => i % Math.ceil(face.length / 40) === 0))}` : "",
    captions !== false ? "Captions are ON (M.captionsOn is true): style them with M.caption to match your design." : "Captions are OFF (the user turned them off): do not draw captions; you may use the lower area of the frame.",
    prompt ? `User instructions (follow them closely):\n${prompt}` : "No extra instructions from the user: make it epic — the most premium, original and cinematic edit you can.",
    "Now write the code.",
  ].filter(Boolean).join("\n\n") });
  return content;
}

// Takes the JavaScript out of the model's answer (a ```javascript block, or the whole text).
export function extractCode(text) {
  const s = String(text || "");
  const block = s.match(/```(?:javascript|js)?\s*\n([\s\S]*?)```/i);
  return (block ? block[1] : s).trim();
}

// The code must compile, define render(), and draw 24 moments of the video without errors and quickly
// (no endless loops). It is tested in a separate process with no secrets (see check.mjs).
export async function checkCode(code, info = {}) {
  if (!code) return "no code";
  if (code.length > MAX_CODE_CHARS) return "code too long";
  return runCheck(code, info);
}

const textOf = (message) => (Array.isArray(message?.content) ? message.content : []).filter((b) => b?.type === "text").map((b) => b.text).join("");

async function post(url, headers, body, timeoutMs = TIMEOUT_MS) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  if (response.ok && body.stream && /event-stream/i.test(response.headers.get("content-type") || "")) return readStream(response);
  const raw = await response.text();
  let data = null; try { data = JSON.parse(raw); } catch {}
  if (!response.ok) throw Object.assign(Error(`HTTP ${response.status}: ${raw.slice(0, 300)}`), { status: response.status });
  if (data && data.code && data.code !== 200 && !data.content) throw Error(`provider error ${data.code}: ${String(data.msg || "").slice(0, 200)}`);
  return data;
}

// Reads an Anthropic Messages stream (server-sent events) into the same shape as a normal answer. Streaming keeps
// the connection busy, so a long answer (several minutes of writing) is not cut by a timeout on the way.
async function readStream(response) {
  const message = { content: [], stop_reason: null, usage: {} };
  const decoder = new TextDecoder();
  let buffer = "", text = "";
  const handle = (data) => {
    let event; try { event = JSON.parse(data); } catch { return; }
    if (event.type === "message_start") Object.assign(message.usage, event.message?.usage || {});
    else if (event.type === "content_block_delta" && event.delta?.type === "text_delta") text += event.delta.text || "";
    else if (event.type === "message_delta") { message.stop_reason = event.delta?.stop_reason ?? message.stop_reason; Object.assign(message.usage, event.usage || {}); }
    else if (event.type === "error") throw Error(`provider error: ${String(event.error?.message || "stream error").slice(0, 200)}`);
  };
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
      if (line.startsWith("data:")) handle(line.slice(5).trim());
    }
  }
  if (buffer.trim().startsWith("data:")) handle(buffer.trim().slice(5).trim());
  if (!message.stop_reason && !text) throw Error("the answer stream ended without content");
  message.content.push({ type: "text", text });
  return message;
}

const PROVIDERS = [
  {
    name: "reapi",
    key: () => process.env.REAPI_API_KEY || process.env.REAPI_KEY || "",
    call: (key, messages, duration, timeoutMs) => post(process.env.MOTION_STUDIO_REAPI_URL || "https://api.reapi.ai/v1/messages", { "x-api-key": key }, {
      model: MODEL, max_tokens: maxTokens(duration), stream: true, system: SYSTEM_PROMPT, messages, output_config: { effort: "medium" },
    }, timeoutMs),
  },
  {
    name: "kie",
    key: () => process.env.KIE_API_KEY || process.env.KIEAI_API_KEY || "",
    call: (key, messages, duration, timeoutMs) => post(process.env.MOTION_STUDIO_KIE_URL || "https://api.kie.ai/claude/v1/messages", { Authorization: `Bearer ${key}` }, {
      model: MODEL, max_tokens: maxTokens(duration), stream: false, thinkingFlag: true, system: SYSTEM_PROMPT, messages,
    }, timeoutMs),
  },
];

// One call; when the answer hits the length limit, asks Claude to continue and joins the parts (up to 2 times).
async function complete(p, key, messages, input, timeLeft, usage) {
  let message = await p.call(key, messages, input.duration, timeLeft());
  usage.push(message?.usage || null);
  let text = textOf(message);
  for (let i = 0; i < MAX_CONTINUATIONS && message?.stop_reason === "max_tokens" && /```/.test(text) && timeLeft() >= MIN_CALL_MS; i++) {
    message = await p.call(key, [...messages, { role: "assistant", content: text }, { role: "user", content: CONTINUE }], input.duration, timeLeft());
    usage.push(message?.usage || null);
    if (message?.stop_reason === "refusal") break;
    text += textOf(message).replace(/^\s*```(?:javascript|js)?[ \t]*\n/i, "");
  }
  return { ...message, content: [{ type: "text", text }] };
}

// Returns { code, provider, usage } or throws with every provider's reason. A provider whose code does not
// compile gets one chance to fix it, with the error message.
export async function requestDesign(input, { providers = PROVIDERS, log = console, budgetMs = BUDGET_MS } = {}) {
  const errors = [];
  const deadline = Date.now() + budgetMs;
  const timeLeft = () => Math.min(TIMEOUT_MS, deadline - Date.now());
  for (const p of providers) {
    const key = p.key();
    if (!key) { errors.push(`${p.name}: not configured`); continue; }
    if (timeLeft() < MIN_CALL_MS) { errors.push(`${p.name}: no time left`); continue; }
    try {
      const messages = [{ role: "user", content: userContent(input) }];
      const usage = [];
      let message = await complete(p, key, messages, input, timeLeft, usage);
      if (message?.stop_reason === "refusal") throw Error("refused");
      const info = { words: input.words || [], images: (input.images || []).map(({ name, width, height }) => ({ name, width, height })), duration: input.duration, width: input.width, height: input.height, captions: input.captions !== false, face: input.face || [] };
      const review = async (m) => {
        const code = extractCode(textOf(m));
        if (m?.stop_reason === "max_tokens") return { code, problem: "the answer was cut off because it was too long; write a more compact version (shorter helpers, loops instead of repeated code)" };
        let problem = await checkCode(code, info);
        // If the checker itself can't run, the code is not rejected for it: the browser sandbox still runs it safely.
        if (problem.startsWith(CHECK_UNAVAILABLE)) { log.warn?.("motion-studio check skipped", { message: problem }); problem = ""; }
        return { code, problem };
      };
      let { code, problem } = await review(message);
      // Working code with only quality problems is kept as a fallback if the fix fails or there is no time.
      let usable = problem.startsWith(QUALITY) ? code : "";
      if (problem && timeLeft() >= MIN_CALL_MS) {
        const ask = usable
          ? `Your code works, but the check found these problems: ${problem.slice(QUALITY.length)}. Fix exactly these and keep everything else. Return the complete corrected code in one \`\`\`javascript block.`
          : `Your code has a problem: ${problem}. Return the complete corrected code in one \`\`\`javascript block.`;
        if (textOf(message).trim()) messages.push({ role: "assistant", content: textOf(message) }, { role: "user", content: ask });
        else messages[0] = { role: "user", content: [...userContent(input), { type: "text", text: `Important: your previous answer had no usable code (${problem}).` }] };
        try {
          message = await complete(p, key, messages, input, timeLeft, usage);
          ({ code, problem } = await review(message));
        } catch (error) {
          if (!usable) throw error;
          log.warn?.("motion-studio fix round failed, keeping the first design", { message: String(error?.message || error).slice(0, 200) });
          code = usable; problem = "";
        }
        if (problem.startsWith(QUALITY)) problem = "";
        else if (problem && usable) { code = usable; problem = ""; }
      } else if (usable) problem = "";
      if (problem) throw Error(problem);
      return { code, provider: p.name, usage };
    } catch (error) {
      errors.push(`${p.name}: ${error?.message || error}`);
      log.warn?.("motion-studio provider failed", { provider: p.name, message: String(error?.message || error).slice(0, 300) });
    }
  }
  throw Object.assign(Error("All providers failed"), { details: errors });
}
