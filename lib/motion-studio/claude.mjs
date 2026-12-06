// Motion Studio: Claude Opus 5.5 designs and writes the animation code for each video, in its own style.
// reAPI first, then KIE; if both fail the run fails. The code runs later in a locked sandbox in the browser.
import { runCheck, CHECK_UNAVAILABLE } from "./check.mjs";

const MODEL = "claude-opus-5-5";
const TIMEOUT_MS = 9 * 60 * 1000;
// A background function is stopped after 15 minutes; everything (both providers, repair rounds) must end before.
const BUDGET_MS = 13.5 * 60 * 1000;
const MIN_CALL_MS = 90 * 1000;
export const MAX_CODE_CHARS = 250000;
// Includes Claude's thinking. Too small cuts the code off in the middle; only the tokens really used are paid.
const maxTokens = (duration) => Math.min(Number(process.env.MOTION_STUDIO_MAX_TOKENS) || 64000, 32000 + Math.round(Number(duration || 0) * 300));

export const SYSTEM_PROMPT = `You are the motion designer behind the most-watched short-form edits (top Reels/TikTok/YouTube creators and premium brand ads). You turn a plain talking-head video into a high-energy, professional motion-graphics edit that is far more compelling to watch. You write code that draws animated graphics on a layer above the video and moves the camera; you never alter the person's face or body.

THE BAR: this must look like a paid professional editor made it — bold, confident, dynamic and polished. Soft, faint, tiny, slow or sparse graphics are a FAILURE. Viewers must feel the edit: big kinetic type, strong contrast, punchy timing, real transitions.

Every video gets its OWN design. Invent a fresh style for this speaker, topic and mood: a 2–3 color palette with one strong accent, a typography treatment, a shape language and a motion language. Keep it consistent through the video. No generic template look.

You receive still frames (labelled with their time), the transcript with timestamps, the video size and length, optional user pictures and optional user instructions.

HOW TO DESIGN
1. Read the whole transcript: topic, hook, key points, numbers, names, products, steps, lists, emotional peaks, call to action.
2. Build a timeline that covers the WHOLE video with something happening every ~1.5–3 seconds, timed to the exact words (start on the word, end when the idea ends). Plan it first as a data array of timed beats, then render from that array.
3. Use these professional techniques (mix them; several per video):
   - HOOK (first 0–2 s): a big, bold animated title or statement that grabs attention immediately.
   - FULL-SCREEN TAKEOVERS: for the strongest points (a number, a key claim, a list, a before/after, a product), cover the whole frame with an opaque designed scene (solid/gradient background, big kinetic type, icons, counters, charts) for ~1–3 s, then transition back to the speaker. Use at least one per 12 seconds of video (for videos over 8 s). Enter and exit with a real transition (wipe, shape/circle reveal, slide, zoom-through, split), never a plain fade.
   - KINETIC TYPOGRAPHY: key words/phrases large (10–20% of the shorter side for hero words), word-by-word or letter-by-letter entrances, scale/position/rotation animation, accent color on the key word, outlines or backing shapes.
   - CAMERA: punch-in zooms (scale 1.08–1.25) on emphasis words, quick eased re-frames, and subtle constant motion between beats; snap zooms on big moments.
   - DATA & IDEAS: animated counters, bars, progress rings, checklists that build as they are said, arrows, labels, icons drawn from shapes, emoji used sparingly and big.
   - ENERGY ACCENTS: flashes, light sweeps, bursts, particles, lines and shapes that hit on beats; small shake on impact (≤1% of the frame).
   - CLOSE: a strong ending (call to action, logo or summary) with a confident animation.
4. Placement over the speaker: look at the frames and keep the face clear except during deliberate full-screen takeovers. Use the empty areas; safe margins about 6%. Adapt layouts to portrait or landscape.
5. Captions: small word-by-word captions are part of the edit. Call M.caption(ctx, t, W, H, { highlight, color, box, uppercase, y }) at the END of render (on top of everything) with a style that matches your palette (highlight = your accent). Leave the caption band (around y = M.captionY(W, H) of the height) free of other text. During a full-screen takeover you may keep captions or pass { hide: true }. If M.captionsOn is false the call draws nothing — that is fine.
6. Readability: on-screen headlines are short (1–5 words), in the speaker's language (use their own key words), with strong contrast.
7. Motion quality: snappy eased entrances (M.ease.out/back/expo, 0.2–0.45 s), staggered elements (M.stagger), overshoot and settle, exits as designed as entrances, motion between states; no flicker or jitter.
8. User pictures (logo, product, package): feature them properly — e.g. a logo reveal in the hook or the ending, a product as the hero of a full-screen moment or a large card (at least ~30% of the width) when it is mentioned. Never tiny, never distorted, never over the face.
9. The user's instructions take priority when given.

THE CODE CONTRACT (follow exactly)
- Plain JavaScript (no imports, no async, no DOM, no network, no timers). Define:
    function render(ctx, t, W, H) { ... }
  It is called once per video frame. ctx is a CanvasRenderingContext2D of size W×H, cleared to transparent; t is the time in seconds. Draw what is on screen at time t (overlays, or an opaque full-screen scene during a takeover). It must be a pure function of t (same t → same picture); frames may be requested in any order.
- Optionally define:
    function camera(t) { return { scale: 1.0, x: 0.5, y: 0.45 }; }
  scale between 1 and 1.35 zooms the footage in toward the point x/y (0–1). Ease every change.
- Relative units only (fractions of W, H or Math.min(W, H)).
- Fast frames (well under 10 ms): no huge loops, no per-pixel work, shadowBlur ≤ 40px.
- Compact code (well under 800 lines): a beats array + small reusable drawing functions, not copy-pasted blocks.
- Helpers in the global object M:
    M.clamp(v, a, b), M.lerp(a, b, k), M.progress(t, start, end) → 0..1,
    M.ease.inOut/out/in/back/elastic/expo(k),
    M.window(t, start, end, fadeIn, fadeOut) → 0..1 visibility envelope,
    M.stagger(t, start, index, gap = 0.06, duration = 0.45) → 0..1 progress of item #index,
    M.random(seed) → deterministic 0..1,
    M.roundRect(ctx, x, y, w, h, r) → rounded-rectangle path,
    M.wrap(ctx, text, maxWidth) → lines for the current ctx.font,
    M.font(px, weight, family) → CSS font string covering English, Russian and Armenian (M.FONT is the stack),
    M.caption(ctx, t, W, H, style) → draws the word-synced captions (see 5), M.captionY(W, H), M.captionsOn,
    M.words → [{ text, start, end }] every spoken word,
    M.images → the user's pictures [{ name, width, height, image }]; draw with ctx.drawImage(M.images[i].image, x, y, w, h) keeping the aspect ratio. May be empty.
    M.duration, M.portrait (true if H > W).
  Emoji can be drawn with fillText.
- Valid Canvas 2D only; wrap each element in ctx.save()/ctx.restore().

Return ONLY the code, inside one \`\`\`javascript code block, nothing else.`;

function userContent({ frames, images, transcript, duration, width, height, prompt, captions = true }) {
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
    `Transcript with timestamps (seconds):\n${transcript || "(no speech detected — design tasteful visuals from what you see)"}`,
    images?.length ? `The user added ${images.length} picture(s) of their own (shown above as M.images). Use them in the design.` : "",
    captions !== false ? "Captions are ON (M.captionsOn is true): style them with M.caption to match your design and keep the caption band clear." : "Captions are OFF (the user turned them off): do not draw captions; you may use the lower area of the frame.",
    prompt ? `User instructions (follow them closely):\n${prompt}` : "No extra instructions from the user: create the best, most premium and original design you can.",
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
      let message = await p.call(key, messages, input.duration, timeLeft());
      if (message?.stop_reason === "refusal") throw Error("refused");
      const info = { words: input.words || [], images: (input.images || []).map(({ name, width, height }) => ({ name, width, height })), duration: input.duration, width: input.width, height: input.height, captions: input.captions !== false };
      const review = async (m) => {
        const code = extractCode(textOf(m));
        if (m?.stop_reason === "max_tokens") return { code, problem: "the answer was cut off because it was too long; write a more compact version (shorter helpers, loops instead of repeated code)" };
        let problem = await checkCode(code, info);
        // If the checker itself can't run, the code is not rejected for it: the browser sandbox still runs it safely.
        if (problem.startsWith(CHECK_UNAVAILABLE)) { log.warn?.("motion-studio check skipped", { message: problem }); problem = ""; }
        return { code, problem };
      };
      let { code, problem } = await review(message);
      const usage = [message?.usage || null];
      if (problem && timeLeft() >= MIN_CALL_MS) {
        const ask = `Your code has a problem: ${problem}. Return the complete corrected code in one \`\`\`javascript block.`;
        if (textOf(message).trim()) messages.push({ role: "assistant", content: textOf(message) }, { role: "user", content: ask });
        else messages[0] = { role: "user", content: [...userContent(input), { type: "text", text: `Important: your previous answer had no usable code (${problem}).` }] };
        message = await p.call(key, messages, input.duration, timeLeft());
        usage.push(message?.usage || null);
        ({ code, problem } = await review(message));
      }
      if (problem) throw Error(problem);
      return { code, provider: p.name, usage };
    } catch (error) {
      errors.push(`${p.name}: ${error?.message || error}`);
      log.warn?.("motion-studio provider failed", { provider: p.name, message: String(error?.message || error).slice(0, 300) });
    }
  }
  throw Object.assign(Error("All providers failed"), { details: errors });
}
