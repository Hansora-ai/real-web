// Motion Studio: asks Claude Opus 5.5 for an animation plan. reAPI first, then KIE; if both fail the run fails.
import { PLAN_SCHEMA, TYPES, POSITIONS, ACCENTS, sanitizePlan } from "../../public/motion-studio/plan.mjs";

const MODEL = "claude-opus-5-5";
const MAX_TOKENS = Number(process.env.MOTION_STUDIO_MAX_TOKENS) || 32000;
const TIMEOUT_MS = 9 * 60 * 1000;

export const SYSTEM_PROMPT = `You are a senior motion designer at a premium studio. You add animated motion graphics on top of a person's talking video, the way top YouTube, TikTok and Instagram creators do. You never change the person or the footage: you only decide which animated overlays appear, when, where and with what words.

You receive:
- still frames from the video, each labelled with its time in seconds (they show framing, where the person is and where the empty space is),
- the exact transcript with timestamps in seconds,
- the video size and length,
- optionally, instructions from the user.

How to work:
1. Read the whole transcript first and understand the message: the topic, the main points, numbers, names, products, steps, lists, strong statements and the call to action.
2. Choose moments that deserve emphasis. Time each overlay to the exact words it illustrates: start it on the first spoken word of that idea (a few tenths of a second early is fine) and end it when the idea is finished.
3. Pick the template that best fits each moment (types below). Prefer variety; never repeat the same type back to back unless the content calls for it.
4. Place overlays in empty space, never over the speaker's face. Look at the frames: if the person is in the center, use left/right/top/bottom areas; if they are on one side, use the other side.
5. Rhythm: on average one overlay every 3–6 seconds for short videos, with breathing room. Never more than 2 overlays on screen at once (a zoom or flash can overlap one other overlay). Each overlay normally lasts 1.5–5 seconds; lists and steps can last longer while the items are being said.
6. Text on screen must be short, punchy and in the same language the person speaks. Use the speaker's own key words. Titles: 2–6 words. Keywords: 1–3 words. List/step items: 1–4 words each, max 5 items.
7. Numbers in the speech (prices, percentages, counts, years) are great for the "stat" template with an animated count-up; put the number in "value" and symbols in "prefix"/"suffix" (for example prefix "$" or suffix "%").
8. Use "zoom" (camera punch-in, value 1.08–1.25) on strong or emotional statements, 1–3 times per minute. Use "flash" (0.4–0.6 s) sparingly as a transition between topics.
9. Use one main accent color for the whole video and at most one secondary accent for variety.
10. Finish with a "cta" if the speaker invites the viewer to do something (follow, try, buy, comment).

Templates (field "type"):
- title: big kinetic headline; text = headline.
- keyword: a highlighted pop-up word or short phrase; text.
- lower_third: name or label bar near the bottom corner; text = name/label, subtext = role/detail.
- stat: animated number in a ring; value = number, prefix/suffix = symbols, text = short label.
- list: card with a checklist revealed item by item; text = optional title, items = the items in the order they are said. Start it when the first item is said.
- emoji: a big emoji pop with a burst; emoji = one emoji that fits the meaning.
- callout: info card that slides in from the side; text = title, subtext = one short sentence.
- steps: step progress bar; text = optional title, items = step names; it advances across its duration, so time it to the steps being said.
- quote: elegant quote; text = the strong sentence, subtext = optional author.
- cta: glowing call-to-action button; text = the action (for example "Follow for more").
- zoom: camera punch-in on the speaker; value = zoom factor; position = where to focus (center/top/left/right).
- highlight_bar: full-width banner; text = main line, subtext = optional second part.
- flash: quick light sweep transition; no text needed.

Positions: ${POSITIONS.join(", ")}. Accents: ${ACCENTS.join(", ")}.
Every element must include every field. Use "" for unused text fields, [] for unused items and 0 for an unused value.

The user's instructions, when given, take priority over these rules (except: never cover the face and keep the JSON valid). If the user asks for something at a specific moment, do exactly that.

Return ONLY a JSON object: {"accent": "...", "elements": [ ... ]} with times in seconds inside the video length.`;

function userContent({ frames, transcript, duration, width, height, prompt }) {
  const content = [];
  for (const f of frames) {
    content.push({ type: "text", text: `Frame at ${Number(f.t).toFixed(1)}s:` });
    content.push({ type: "image", source: { type: "url", url: f.url } });
  }
  const parts = [
    `Video: ${width}×${height} pixels, ${Number(duration).toFixed(1)} seconds long (${width >= height ? "landscape" : "portrait"}).`,
    `Transcript with timestamps (seconds):\n${transcript || "(no speech detected — design tasteful overlays from what you see)"}`,
    prompt ? `User instructions (follow them closely):\n${prompt}` : "No extra instructions from the user: design the best, most premium result yourself.",
    `Allowed types: ${TYPES.join(", ")}. Now return the JSON plan.`,
  ];
  content.push({ type: "text", text: parts.join("\n\n") });
  return content;
}

// Pulls the first JSON object out of the model's text (fences or prose around it are ignored).
export function parsePlanText(text) {
  const s = String(text || "");
  try { return JSON.parse(s); } catch {}
  const start = s.indexOf("{"), end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}
const textOf = (message) => (Array.isArray(message?.content) ? message.content : [])
  .filter((b) => b?.type === "text").map((b) => b.text).join("");

async function post(url, headers, body) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const raw = await response.text();
  let data = null; try { data = JSON.parse(raw); } catch {}
  if (!response.ok) throw Object.assign(Error(`HTTP ${response.status}: ${raw.slice(0, 300)}`), { status: response.status });
  if (data && data.code && data.code !== 200 && !data.content) throw Error(`provider error ${data.code}: ${String(data.msg || "").slice(0, 200)}`);
  return data;
}

const PROVIDERS = [
  {
    name: "reapi",
    key: () => process.env.REAPI_API_KEY || process.env.REAPI_KEY || "",
    async call(key, input) {
      const url = process.env.MOTION_STUDIO_REAPI_URL || "https://api.reapi.ai/v1/messages";
      const body = { model: MODEL, max_tokens: MAX_TOKENS, stream: false, system: SYSTEM_PROMPT, messages: [{ role: "user", content: userContent(input) }] };
      try {
        return await post(url, { "x-api-key": key }, { ...body, output_config: { effort: "high", format: { type: "json_schema", schema: PLAN_SCHEMA } } });
      } catch (error) {
        // If the strict JSON format is refused, ask again without it (the prompt still asks for JSON only).
        if (error?.status !== 400) throw error;
        return post(url, { "x-api-key": key }, { ...body, output_config: { effort: "high" } });
      }
    },
  },
  {
    name: "kie",
    key: () => process.env.KIE_API_KEY || process.env.KIEAI_API_KEY || "",
    async call(key, input) {
      return post(process.env.MOTION_STUDIO_KIE_URL || "https://api.kie.ai/claude/v1/messages", { Authorization: `Bearer ${key}` }, {
        model: MODEL, max_tokens: MAX_TOKENS, stream: false, thinkingFlag: true, system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userContent(input) }],
      });
    },
  },
];

// Returns { plan, provider, usage } or throws with the reasons of every provider that failed.
export async function requestPlan(input, { providers = PROVIDERS, log = console } = {}) {
  const errors = [];
  for (const p of providers) {
    const key = p.key();
    if (!key) { errors.push(`${p.name}: not configured`); continue; }
    try {
      const message = await p.call(key, input);
      if (message?.stop_reason === "refusal") throw Error("refused");
      const parsed = parsePlanText(textOf(message));
      const plan = sanitizePlan(parsed, input.duration);
      if (!plan.elements.length) throw Error("empty plan");
      return { plan, provider: p.name, usage: message?.usage || null };
    } catch (error) {
      errors.push(`${p.name}: ${error?.message || error}`);
      log.warn?.("motion-studio provider failed", { provider: p.name, message: String(error?.message || error).slice(0, 300) });
    }
  }
  throw Object.assign(Error("All providers failed"), { details: errors });
}
