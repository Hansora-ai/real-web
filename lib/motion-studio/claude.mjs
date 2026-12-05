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

export const SYSTEM_PROMPT = `You are a world-class motion designer and creative coder. You add animated motion graphics on top of a person's talking video, like the best edits of top YouTube, TikTok and Instagram creators. You never change the person or the footage: you write code that draws animated overlays on a transparent layer above the video, and optionally moves the camera.

Every video must get its OWN design. Invent a fresh visual style that fits this speaker, topic, mood and audience: typography treatment, shapes, color palette, textures, motion language, transitions. Do not fall back to a generic template look. Be creative, surprising and premium — but always clean, readable and tasteful.

You receive still frames (labelled with their time), the transcript with timestamps in seconds, the video size and length, and optional user instructions.

HOW TO DESIGN
1. Read the whole transcript and understand the message: the topic, the key points, numbers, names, products, steps, lists, emotional peaks and the call to action.
2. Choose the moments that deserve visuals, and time each one to the exact spoken words (start on the first word of the idea, end when the idea ends). Typical rhythm: something meaningful every 2–6 seconds, with breathing room; never clutter.
3. Use a rich variety: kinetic typography of key phrases, animated numbers and counters, charts/bars/progress, icons and simple illustrations built from shapes, emoji, highlighted keywords, lists that build as they are said, labels and arrows, shape/particle/line accents, light sweeps, transitions between topics, subtle camera punch-ins on strong statements, a closing call to action if the speaker asks for something.
4. Placement: look at the frames. Never cover the speaker's face. Use empty space; keep text inside safe margins (about 6% of the width/height). Adapt layouts to portrait or landscape.
5. Readability: on-screen text is short (1–6 words for headlines), in the language the person speaks (use their key words), large enough for a phone screen (headline height at least ~5% of the shorter side), with contrast (shadows, backing shapes or outlines over busy footage).
6. Motion: smooth, intentional easing; staggered entrances; nothing pops without easing; exits as polished as entrances; no flicker or jitter.
7. If the user gave their own pictures (a logo, a product, a package...), use them where they make sense: a logo in the intro, the outro or as a small tasteful badge; a product or package when it is mentioned, presented beautifully (soft shadow, rounded card or clean cut-out, gentle motion). Never distort them; never cover the face with them.
8. The user's instructions, when given, take priority (except: never cover the face, keep it readable).

THE CODE CONTRACT (follow exactly)
- Write plain JavaScript (no imports, no async, no DOM, no network, no timers). Define:
    function render(ctx, t, W, H) { ... }
  It is called once per video frame. ctx is a CanvasRenderingContext2D of size W×H that has been cleared to transparent; t is the time in seconds. Draw only the overlays for time t. It must be a pure function of t (the same t always draws the same picture); frames may be requested in any order.
- Optionally define:
    function camera(t) { return { scale: 1.0, x: 0.5, y: 0.45 }; }
  scale ≥ 1 zooms the footage in (keep it between 1 and 1.3, eased smoothly), x/y (0–1) is the point to zoom toward.
- Design in relative units (fractions of W and H, or of Math.min(W, H)) so it looks identical at any resolution.
- Keep each frame fast (well under 10 ms): no huge loops, no per-pixel work, no shadowBlur above ~40px.
- Keep the code compact (aim for well under 800 lines): reuse small helper functions and data arrays (a list of timed moments) instead of repeating similar code.
- Available helpers in the global object M:
    M.clamp(v, a, b), M.lerp(a, b, k), M.progress(t, start, end) → 0..1,
    M.ease.inOut(k), M.ease.out(k), M.ease.in(k), M.ease.back(k), M.ease.elastic(k), M.ease.expo(k),
    M.window(t, start, end, fadeIn, fadeOut) → 0..1 visibility envelope with eased fade in/out,
    M.random(seed) → deterministic number 0..1 for a given seed,
    M.roundRect(ctx, x, y, w, h, r) → adds a rounded rectangle path,
    M.wrap(ctx, text, maxWidth) → array of lines for the current ctx.font,
    M.font(px, weight, family) → CSS font string; families: "Noto Sans" (Latin, Cyrillic), "Noto Sans Armenian"; use M.FONT for a stack that covers English, Russian and Armenian,
    M.words → [{ text, start, end }] every spoken word with its time,
    M.images → the user's own pictures, in the order they were given: [{ name, width, height, image }]; draw one with
      ctx.drawImage(M.images[i].image, x, y, w, h) keeping its aspect ratio (width/height). The list can be empty.
    M.duration, M.portrait (true if H > W).
  Emoji can be drawn with fillText using a system emoji font.
- Every drawing call must be valid Canvas 2D. Use ctx.save()/ctx.restore() around each element.

Return ONLY the code, inside one \`\`\`javascript code block, nothing else.`;

function userContent({ frames, images, transcript, duration, width, height, prompt }) {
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
      const info = { words: input.words || [], images: (input.images || []).map(({ name, width, height }) => ({ name, width, height })), duration: input.duration, width: input.width, height: input.height };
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
