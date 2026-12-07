// Motion Studio: Claude Opus 5.5 designs and writes the animation code for each video, in its own style.
// reAPI first, then KIE; if both fail the run fails. The code runs later in a locked sandbox in the browser.
import { runCheck, CHECK_UNAVAILABLE, QUALITY } from "./check.mjs";

const MODEL = "claude-opus-5-5";
// The answer is written live (about 130 tokens a second). One call is stopped after 8 minutes; what was written
// so far is kept and Claude continues from there (see complete()), so a slow answer is not lost.
const TIMEOUT_MS = 8 * 60 * 1000;
// A background function is stopped after 15 minutes; everything (both providers, repair rounds) must end before.
const BUDGET_MS = 13.5 * 60 * 1000;
const MIN_CALL_MS = 90 * 1000;
// A fix round rewrites the whole code (3–5 minutes). Code that runs but has only quality problems is fixed only
// when plenty of time is left; otherwise it is used as it is.
const FIX_ERROR_MS = 3 * 60 * 1000;
const FIX_QUALITY_MS = 8 * 60 * 1000;
export const MAX_CODE_CHARS = 250000;
// A good design is about 20–35K tokens. Longer answers take too long to write: past the time limit the call is
// cancelled and nothing is kept, so the limit stops Claude first and it continues from where it stopped
// (see complete()). Only the tokens really used are paid.
const maxTokens = () => Math.min(128000, Number(process.env.MOTION_STUDIO_MAX_TOKENS) || 48000);
const MAX_CONTINUATIONS = 2;
// "medium": "low" designs were too simple. A 37-second video takes about 6 minutes for the first answer; with the
// time-outs below (a cut answer is continued, quality fixes only with plenty of time left) it ends well before
// the 15-minute limit of the background function.
const EFFORT = ["low", "medium", "high", "xhigh", "max"].includes(process.env.MOTION_STUDIO_EFFORT) ? process.env.MOTION_STUDIO_EFFORT : "medium";
const CONTINUE = "Your answer was cut off by the length limit. Continue EXACTLY where it stopped: output only the remaining code, starting with the very next characters, without repeating anything and without a new ``` line at the start. Close the ```javascript block at the end.";

export { settingsText };
export const SYSTEM_PROMPT = `You are a world-class motion designer — the kind top creators and brands hire for viral Reels, TikToks and premium ads. You get a talking-head video and turn it into a high-end motion-graphics edit: animated illustrations that SHOW what the speaker is saying, perfectly timed to the words.

THE MOST IMPORTANT THING: ILLUSTRATE THE MEANING
First read the whole transcript and write a storyboard (in your head): split it into ideas, and for each idea decide the one visual that best explains it — a concrete, animated mini-scene, like a good explainer video. Examples:
- "it answers your clients day and night" → a phone with chat bubbles popping in, while the sky behind it turns from sun to moon and back, and a "24/7" badge lands.
- "sales went up 3 times" → a bar chart that grows, with an arrow shooting up and a counter rolling to "×3".
- "you lose clients when you reply late" → a clock spinning fast while message bubbles fade away one by one.
- "set it up in 5 minutes" → a checklist ticking itself and a timer running to 5:00.
BIG AND CLEAR: it is watched on a phone, so every scene must read at a glance. The main object of a scene (phone, chart, card, product…) is big — at least half of the frame width, a phone mockup at least a third of the frame height — with few, large details. Tiny icons, thin lines and small panels squeezed into a corner are a failure. Only one or two scenes on screen at a time.
No meaningless decoration: no random swirls, squiggles, lines or blobs over the speaker or the wall. Every element shows something the speaker says; effects (glow, particles, light sweeps) only around a scene.
Show, don't write: words on screen are only short labels (1–4 words), names and numbers — never re-type the sentences (captions do that). A screen full of big words is a failure; an illustrated scene is the goal.
Each scene lives as long as its idea is spoken: it builds in on the first key word, stays alive (small idle motion: floating, pulsing, ticking, light moving), reacts to the next key words, and leaves with a clean transition. Prefer fewer, richer scenes made of several layered, detailed elements over many tiny pops.
Craft: detailed vector illustration — draw objects properly (phones with screens and notches, laptops, hands, cards, buildings, charts, products) with Path2D (SVG path data works: new Path2D("M10 10 C…")), gradients for volume, soft shadows for depth, highlights, rounded geometry; smooth eased motion (M.ease), overshoot and settle, parallax between layers, light sweeps and particles on the beats. Use the user's pictures (logo, product, package) as heroes in reveals and showcase scenes; never distort them. End with a strong final beat (logo / call to action) when it fits.

THE SPEAKER LAYER
The speaker's video is a layer you can direct, like in After Effects (the user's settings below say how much you may move it):
- camera(t) → { scale, x, y, frame }: zoom into the footage (scale 1–1.5 toward x/y) and place the speaker inside a frame { x, y, w, h, r } (fractions of the screen; r = corner roundness 0–1). Default is the whole screen. Always eased and animated, never jumping.
- background(ctx, t, W, H) (optional): drawn BEHIND the speaker — visible only around a shrunken frame.
- render(ctx, t, W, H): drawn ON TOP of everything. A full-screen scene is an OPAQUE scene drawn here that covers the whole frame (paint a full background first), hiding the speaker for those seconds.

RULES (checked automatically)
1. Timing: the transcript gives every word as index:word@second. Each idea appears exactly when it is said — start it at M.at(index) of its word, never before.
2. The face: while the speaker is visible, never put graphics over the face. M.screenFace(t, W, H) gives where the head is on screen right now and M.freeAreas(t, W, H) the free rectangles around it — place your scenes there on purpose, next to the speaker, as big as the free space allows. Nothing removes your graphics from the face for you, so keep the face clear yourself (a card may overlap the edge of the hair or shoulder, never the eyes, nose or mouth). Covering the speaker completely with a full-screen scene is fine when the settings allow it. (Only if no measured head is given below, write var FACE = [[t, cx, cy, w, h], ...] from the frames: fractions of the original video, head incl. hair.)
3. Edges: keep text, icons and pictures inside M.safe(W, H) — Reels/TikTok crop the edges and put their buttons there. Backgrounds and shapes may run to the edges.

CAPTIONS: small word-by-word captions are part of the edit. They sit at M.captionY(W, H) — never draw a scene or panel on that line: place scenes above it, or move the captions (y, kept between 0.12 and 0.88) to a free spot while the scene is there. In a full-screen scene too, the captions must not cross your objects (hide them or give them their own space). Call M.caption(ctx, t, W, H, { highlight, color, box, uppercase, y }) at the END of render, styled to match your design; move them with y (fraction of the height) or hide them with { hide: true } during a full-screen scene. If M.captionsOn is false the call draws nothing.

The user's settings and instructions below take priority over everything here.

THE CODE CONTRACT
- Plain JavaScript (no imports, async, DOM, network or timers). Define function render(ctx, t, W, H), and optionally function camera(t) and function background(ctx, t, W, H) (and var FACE only when no measured head is given).
- ctx is a CanvasRenderingContext2D of size W×H, cleared to transparent; t is the time in seconds. Every function must be a pure function of t (frames can be requested in any order). Relative units only (fractions of W, H or Math.min(W, H)).
- Keep the code compact (about 400–800 lines, never more than 900): reusable drawing functions for objects and effects, scenes driven by data, loops instead of copy-pasted blocks. Your answer is written live and must finish within a few minutes, so plan briefly and spend the length on the code, not on long explanations.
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

const STYLE_TEXT = {
  minimal: "Clean & minimal: white and soft-grey glass panels, one accent colour, thin precise lines, lots of air, calm Apple-like motion.",
  neon: "Neon tech: dark glass, glowing cyan and violet lines, holographic interfaces, futuristic light.",
  luxury: "Luxury: black, gold and cream, elegant serif titles, slow refined motion, light sweeps over gold.",
  editorial: "Bold editorial: big confident type, strong colour blocks (red, yellow, black, white), magazine layouts, punchy cuts.",
  playful: "Playful: bright friendly colours, rounded chunky shapes, bouncy elastic motion, stickers and emoji.",
  corporate: "Corporate: trustworthy blues and white, crisp cards, clean charts and icons, calm professional motion.",
  pastel: "Warm pastel: soft peach, lilac and mint, gentle gradients, cozy lifestyle feel, soft rounded shapes.",
};
const AUTO_STYLES = Object.keys(STYLE_TEXT);
const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const ranges = (list) => list.map(([a, b]) => `${clock(a)}–${clock(b)} (${a}s to ${b}s)`).join(", ");

function settingsText(options, random = Math.random) {
  if (!options) return "";
  const lines = ["USER SETTINGS (they must be followed):"];
  if (options.speaker === "stay") lines.push("- Speaker STAYS IN PLACE: the speaker's video stays full-screen and still the whole time (camera() may only do a gentle push-in up to scale 1.12; frames are ignored). Put the scenes in the free areas around the head (M.freeAreas, biggest first). In a portrait video the space beside the head is only a thin strip, so use it for nothing more than a small label: put each scene ACROSS THE LOWER PART of the frame (below the chin, over the chest, almost the full safe width) or above the head, on a soft dark glass panel so it reads clearly over the video. Move the captions out of the way while a scene is there (M.caption y). Never on the face, never at the outer edges.");
  else lines.push("- Speaker can MOVE: you may zoom, shrink the speaker into a card, split the screen and move the video with camera(), as a pro editor would, to give the scenes room. Bring the speaker back full-screen between scenes.");
  if (options.fullscreen === "off") lines.push("- NO full-screen scenes: the speaker stays visible the whole time.");
  else if (options.fullscreen === "times") lines.push(`- FULL-SCREEN SCENES exactly at: ${ranges(options.moments)}. During each of these, cover the whole frame with an opaque, rich animated scene that illustrates what is said at that time (hide the captions or restyle them for it), with a smooth transition in and out. Outside these times the speaker stays visible.`);
  else lines.push(`- FULL-SCREEN SCENES: choose 2–3 moments (3–6 seconds each, on the most important ideas; together at most a third of the video — the speaker is the star and stays visible most of the time) where a full-screen illustrated scene explains the idea best, and cover the whole frame with an opaque, rich animated scene, with a smooth transition in and out.${options.away?.length ? ` The speaker looks away from the camera at ${ranges(options.away)} — these are the best moments for them.` : ""}`);
  const style = options.style === "auto" ? AUTO_STYLES[Math.floor(random() * AUTO_STYLES.length)] : options.style;
  lines.push(options.style === "auto"
    ? `- Style: start from this direction — ${STYLE_TEXT[style]} — adapt it to the topic, and if the user's logo has its own colours, build the palette from them.`
    : `- Style (chosen by the user): ${STYLE_TEXT[style]} If the user's logo has its own colours, use them as accents.`);
  return lines.join("\n");
}

function userContent({ frames, images, transcript, duration, width, height, prompt, captions = true, face = [], options = null }, random) {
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
    settingsText(options, random),
    prompt ? `User instructions (follow them closely, they override the settings):\n${prompt}` : "",
    "Now plan the storyboard and write the code.",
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
  const started = Date.now();
  const timedOut = (error) => (error?.name === "TimeoutError" || error?.name === "AbortError" ? Object.assign(Error(`no complete answer within ${Math.round((Date.now() - started) / 60000)} min (timed out)`), { timeout: true }) : error);
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) }).catch((error) => { throw timedOut(error); });
  if (response.ok && body.stream && /event-stream/i.test(response.headers.get("content-type") || "")) return readStream(response, timedOut);
  const raw = await response.text().catch((error) => { throw timedOut(error); });
  let data = null; try { data = JSON.parse(raw); } catch {}
  if (!response.ok) throw Object.assign(Error(`HTTP ${response.status}: ${raw.slice(0, 300)}`), { status: response.status });
  if (data && data.code && data.code !== 200 && !data.content) throw Error(`provider error ${data.code}: ${String(data.msg || "").slice(0, 200)}`);
  return data;
}

// Reads an Anthropic Messages stream (server-sent events) into the same shape as a normal answer. Streaming keeps
// the connection busy, so a long answer (several minutes of writing) is not cut by a timeout on the way.
// If time runs out midway, the text written so far is returned as a cut-off answer (stop_reason "max_tokens"),
// so complete() asks Claude to continue it instead of starting over.
async function readStream(response, timedOut = (error) => error) {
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
  try {
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
        if (line.startsWith("data:")) handle(line.slice(5).trim());
      }
    }
  } catch (error) {
    const failure = timedOut(error);
    if (!failure?.timeout || !/```/.test(text)) throw failure;
    message.content.push({ type: "text", text });
    return Object.assign(message, { stop_reason: "max_tokens", partial: true });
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
      model: MODEL, max_tokens: maxTokens(duration), stream: true, system: SYSTEM_PROMPT, messages, output_config: { effort: EFFORT },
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
      const content = userContent(input);
      const messages = [{ role: "user", content }];
      const usage = [];
      let message = await complete(p, key, messages, input, timeLeft, usage);
      if (message?.stop_reason === "refusal") throw Error("refused");
      const info = { words: input.words || [], images: (input.images || []).map(({ name, width, height }) => ({ name, width, height })), duration: input.duration, width: input.width, height: input.height, captions: input.captions !== false, face: input.face || [], options: input.options || null };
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
      if (problem) log.warn?.("motion-studio check found a problem", { provider: p.name, message: problem.slice(0, 300), secondsLeft: Math.round((deadline - Date.now()) / 1000) });
      if (problem && deadline - Date.now() >= (usable ? FIX_QUALITY_MS : FIX_ERROR_MS)) {
        const ask = usable
          ? `Your code works, but the check found these problems: ${problem.slice(QUALITY.length)}. Fix exactly these and keep everything else. Return the complete corrected code in one \`\`\`javascript block.`
          : `Your code has a problem: ${problem}. Return the complete corrected code in one \`\`\`javascript block.`;
        if (textOf(message).trim()) messages.push({ role: "assistant", content: textOf(message) }, { role: "user", content: ask });
        else messages[0] = { role: "user", content: [...content, { type: "text", text: `Important: your previous answer had no usable code (${problem}).` }] };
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
