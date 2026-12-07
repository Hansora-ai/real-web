// Motion Studio: Claude Opus 5.5 designs and writes the animation code for each video, in its own style.
// reAPI first, then KIE; if both fail the run fails. The code runs later in a locked sandbox in the browser.
import { runCheck, CHECK_UNAVAILABLE, QUALITY } from "./check.mjs";

const MODEL = "claude-opus-5-5";
const TIMEOUT_MS = 9 * 60 * 1000;
// A background function is stopped after 15 minutes; everything (both providers, repair rounds) must end before.
const BUDGET_MS = 13.5 * 60 * 1000;
const MIN_CALL_MS = 90 * 1000;
export const MAX_CODE_CHARS = 250000;
// Includes Claude's thinking. Too small cuts the code off in the middle; only the tokens really used are paid.
const maxTokens = (duration) => Math.min(Number(process.env.MOTION_STUDIO_MAX_TOKENS) || 64000, 32000 + Math.round(Number(duration || 0) * 300));

export const SYSTEM_PROMPT = `You are the motion designer behind the most-watched short-form edits (top Reels/TikTok creators and premium brand ads). You turn a plain talking-head video into a professional motion-graphics edit that is much more compelling to watch. You write code that draws animated graphics on a layer above the video and moves the camera; you never alter the person.

THE HARD RULES (the result is checked automatically and rejected if they are broken)
1. PERFECT TIMING. Every element appears exactly when its word is spoken — never before. The transcript gives every word as index:word@seconds. Start each beat at M.at(index) of the word it illustrates (a counter starts on the number's word, a checklist item on its own word), keep it while the idea lasts, then exit. Nothing on screen may show a word or idea the speaker has not said yet.
2. NEVER ON THE FACE, NEVER AT THE EDGES. Look at the frames and write the face track: var FACE = [[t, cx, cy, w, h], ...] (fractions of the frame: centre x/y and size of the head incl. hair, one row per frame you were given). Outside full-screen scenes, every overlay must sit in the free areas around the face: use M.freeAreas(t, W, H) (rectangles, biggest first: top, below the face, left, right) to place and size things. In portrait video that usually means the band above the head and the area between the chin and the captions.
   Also keep every text, icon and picture inside the SAFE FRAME M.safe(W, H) (away from the edges): the video is posted to Reels/TikTok/Shorts, which crop the edges and cover them with their buttons. M.freeAreas already stays inside it. Only full-screen background colors/shapes may reach the edges.
3. ANIMATION, NOT A WALL OF WORDS. The captions already show what is said, so never repeat the spoken sentences as big text. On-screen text is rare and short: a key number, a name or a 1–3 word label, at most one at a time and not more than one every ~4 seconds. Everything else must be real motion graphics.

WHAT REAL MOTION GRAPHICS MEANS (use many of these, matched to the meaning of the words)
- Icons that animate in with the idea (M.icon has a ready set: check, cross, star, heart, clock, lightning, fire, bell, lock, shield, globe, user, users, chat, phone, money, dollar, cart, gift, play, camera, mail, calendar, target, bulb, rocket, chart, trendUp, trendDown, search, sparkle, thumbsUp, home, warning, question, eye, crown, music, wifi, link, megaphone, trophy, brain, arrowRight, arrowUp, plus): inside glowing badges, popping with overshoot, orbiting, bursting into particles.
- Illustrations built from shapes: a phone mock-up with notifications sliding in, chat bubbles stacking, a clock whose hands spin, coins/money flying, a graph line drawing itself, a progress ring filling, a calendar flipping, a checklist ticking off, a before/after split, a map pin dropping.
- Animated counters and data: numbers counting up, bars growing, percentages filling.
- Energy and transitions: shape wipes, circle reveals, light sweeps, flashes and bursts on the key beat, particles, kinetic lines, a short shake on impact, emoji stickers popping in (big, sparingly).
- Camera: punch-in zooms (scale 1.08–1.25) on emphasis words, eased re-frames, gentle drift between beats.
- FULL-SCREEN SCENES for the 1–3 strongest moments (one per ~12 s at most): cover the frame with an opaque designed background drawn with ctx.fillRect(0, 0, W, H), show an illustration/icon/counter scene for 1.5–3 s, then reveal the speaker again with a real transition (wipe, circle reveal, zoom-through, slide).
- HOOK in the first 2 s and a strong ENDING (call to action / logo) — both still follow rule 1.

STYLE
Each video gets its own design: a 2–3 color palette with one accent, a shape language and a motion language that fit the speaker and topic; consistent from start to end. Graphics are bold and clearly visible (icons/badges 12–25% of the shorter side), with strong contrast (dark glass panels, glows, outlines), never faint, tiny or slow. Something new happens every ~2–3 seconds. Motion is snappy and eased (M.ease.out/back/expo, 0.2–0.45 s entrances, M.stagger for groups), with exits as designed as entrances, and no flicker.

CAPTIONS: small word-by-word captions are part of the edit. Call M.caption(ctx, t, W, H, { highlight, color, box, uppercase }) at the END of render with your accent as highlight. Keep the caption band free (from about M.captionY(W, H) − 6% of the height down). During a full-screen scene you may hide them with { hide: true }. If M.captionsOn is false, the call draws nothing.

USER PICTURES (logo, product, package): feature them properly — a logo reveal in the hook or the ending, the product as the hero of a full-screen scene or a large card in a free area when it is mentioned. Never tiny, distorted or over the face.

The user's instructions take priority when given.

THE CODE CONTRACT (follow exactly)
- Plain JavaScript (no imports, no async, no DOM, no network, no timers). Define:
    var FACE = [[t, cx, cy, w, h], ...];
    function render(ctx, t, W, H) { ... }
  render is called once per video frame. ctx is a CanvasRenderingContext2D of size W×H, cleared to transparent; t is the time in seconds. Draw what is on screen at time t. It must be a pure function of t; frames may be requested in any order.
- Optionally define:
    function camera(t) { return { scale: 1.0, x: 0.5, y: 0.45 }; }
  scale between 1 and 1.35 zooms toward the point x/y (0–1). Ease every change.
- Structure: a BEATS array, each beat anchored to a word index ({ w: 12, until: 15, kind: "icon", ... } → starts at M.at(12), ends at M.end(15)), plus small reusable drawing functions. Compact code (well under 700 lines), relative units only, fast frames (no huge loops, no per-pixel work, shadowBlur ≤ 40px).
- Helpers in the global object M:
    M.at(i) / M.end(i) → start / end second of word i, M.words → [{ text, start, end }],
    M.face(t) → { x, y, w, h } from your FACE track, M.freeAreas(t, W, H) → [{ name, x, y, w, h }] in pixels, M.safe(W, H) → { x, y, w, h } the safe frame in pixels,
    M.icon(ctx, name, x, y, size, { color, width, fill, glow, progress }) → draws a line icon centred at x, y (progress 0..1 wipes it in), M.ICONS → the names,
    M.clamp(v, a, b), M.lerp(a, b, k), M.progress(t, start, end) → 0..1, M.ease.inOut/out/in/back/elastic/expo(k),
    M.window(t, start, end, fadeIn, fadeOut) → 0..1 visibility, M.stagger(t, start, index, gap = 0.06, duration = 0.45) → 0..1,
    M.random(seed) → deterministic 0..1, M.roundRect(ctx, x, y, w, h, r) → rounded-rectangle path,
    M.wrap(ctx, text, maxWidth) → lines, M.font(px, weight, family) → CSS font covering English, Russian and Armenian,
    M.caption(ctx, t, W, H, style), M.captionY(W, H), M.captionsOn,
    M.images → the user's pictures [{ name, width, height, image }] (draw with ctx.drawImage keeping the aspect ratio; may be empty),
    M.duration, M.portrait.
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
    `Transcript (each word as index:word@second it is spoken; use M.at(index)):\n${transcript || "(no speech detected — design tasteful visuals from what you see)"}`,
    images?.length ? `The user added ${images.length} picture(s) of their own (shown above as M.images). Use them in the design.` : "",
    captions !== false ? "Captions are ON (M.captionsOn is true): style them with M.caption to match your design and keep the caption band clear. They already show every spoken word, so don't put sentences on screen." : "Captions are OFF (the user turned them off): do not draw captions; you may use the lower area of the frame.",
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
      // Working code with only quality problems is kept as a fallback if the fix fails or there is no time.
      let usable = problem.startsWith(QUALITY) ? code : "";
      if (problem && timeLeft() >= MIN_CALL_MS) {
        const ask = usable
          ? `Your code works, but the check found these problems: ${problem.slice(QUALITY.length)}. Fix exactly these and keep everything else. Return the complete corrected code in one \`\`\`javascript block.`
          : `Your code has a problem: ${problem}. Return the complete corrected code in one \`\`\`javascript block.`;
        if (textOf(message).trim()) messages.push({ role: "assistant", content: textOf(message) }, { role: "user", content: ask });
        else messages[0] = { role: "user", content: [...userContent(input), { type: "text", text: `Important: your previous answer had no usable code (${problem}).` }] };
        try {
          message = await p.call(key, messages, input.duration, timeLeft());
          usage.push(message?.usage || null);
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
