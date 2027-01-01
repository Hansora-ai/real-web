// What each generation cost Hansora at the provider, in USD.
//
// Prices come from the owner's margin sheet (25 Oct 2026), with the reAPI changes since then:
// Seedance 2.5 (10 s, no video) $0.99 / $2.23 / $5.20 and Wan 3.0 (10 s) $0.29 / $0.58 / $1.16 at
// 480p / 720p / 1080p. When a run recorded its settings (resolution, length, input video) the cost is
// computed from them. Otherwise it is the credits the user was charged times that model's provider cost
// per credit from the same sheet, which gives the exact cost whenever the model has one price ratio.
// Failed runs cost nothing (providers do not bill them).

import imageUpscalePricing from '../../public/image-upscale-pricing.js';
import videoUpscalePricing from '../../public/video-upscale-pricing.js';
import seedance26Pricing from '../../public/seedance26-pricing.js';

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const DONE = new Set(["done", "ready", "completed", "success", "succeeded"]);

// Provider USD per displayed Hansora credit, matched against "kind provider model" (lower case), first match wins.
// Grok videos are recorded as "grok-imagine/image-to-video", so the image rules also check the kind.
export const COST_PER_CREDIT = [
  [/avatar_iii|avatar-iii/, 0.0495, "HeyGen Avatar III"],
  [/heygen|avatar_v|avatar-iv/, 0.0055, "HeyGen Avatar IV"],
  [/isolation|voice.?change/, 0.012, "ElevenLabs voice tools"],
  [/caption|scribe/, 0.0014, "ElevenLabs captions"],
  // Speech to text (Hansora Audio): ElevenLabs Scribe about $0.0067 per minute, sold at 1.2 shown credits per minute.
  [/speech to text|transcription/, 0.0056, "ElevenLabs speech to text"],
  // Sound Effects: ElevenLabs $0.12 per minute; 5 shown credits up to 10 s (about $0.02), 10 up to 30 s.
  [/sound.?effects?|sfx/, 0.004, "Sound Effects"],
  [/dialogue|text to speech|tts|elevenlabs|voice/, 0.008, "ElevenLabs speech"],
  [/suno|music/, 0.004, "Suno"],
  // Henshin Lite runs on Wan 3.0 (reAPI) for sources up to 15 s since 2026-11-19. Above that it ran on
  // Kling 4.0, and runs on MAGI-2.5 (reAPI, output and reference video seconds) since 2027-01-01.
  [/henshin lite.*wan|wan.*henshin lite/, 0.0058, "Henshin Lite (Wan 3.0)"],
  [/henshin lite.*magi|magi.*henshin lite/, 0.0059, "Henshin Lite (MAGI-2.5)"],
  [/henshin lite/, 0.0075, "Henshin Lite"],
  // Henshin runs on HappyWan since 2026-12-31 (30% margin), before that on Seedance 2.5.
  [/henshin.*happywan/, 0.007, "Henshin (HappyWan)"],
  [/henshin/, 0.0084, "Henshin"],
  [/seedance.?2\.?0.?mini|seedance 2\.0 mini/, 0.0032, "Seedance 2.0 Mini"],
  [/kid cartoon/, 0.0088, "Kid Cartoon"],
  // Seedance 2.6 and 2.6 Flash (reAPI), priced at a 25% margin (public/seedance26-pricing.js).
  [/seedance.?2\.?6.?flash|seedance-2-6-flash|seedance26-flash/, 0.0075, "Seedance 2.6 Flash"],
  [/seedance.?2\.?6|seedance-2-6|seedance26/, 0.0075, "Seedance 2.6"],
  // Seedance 2.5 Flash: 130 / 250 displayed credits per 10 s at 480p / 720p ($0.96 / $1.92 at reAPI).
  [/seedance.?2\.?5.?flash|seedance-2-5-flash/, 0.0075, "Seedance 2.5 Flash"],
  [/seedance.?2\.5|seedance-2\.5|doubao-seedance-2\.5/, 0.0074, "Seedance 2.5"],
  [/seedance/, 0.0084, "Seedance 2.0"],
  // MAGI-2.5 (reAPI): $0.08 per output second plus $0.05 per reference video second, 30% margin (public/magi25-pricing.js).
  [/magi.?2[.-]5/, 0.007, "MAGI-2.5"],
  // MAGI-2 (reAPI): $0.08 per output second at 1080p, priced at a 30% margin.
  // Whole word only: Grok's model name "grok-imagine" contains "magi".
  [/\bmagi\b|magi-2/, 0.007, "MAGI-2"],
  // HappyWan (reAPI): $0.0425 / $0.085 / $0.17 per second at 480p / 720p / 1080p, priced at a 30% margin.
  [/happy.?wan/, 0.007, "HappyWan"],
  // Muse Video 2 (reAPI): $0.012 per second at 720p, priced at a 30% margin.
  [/muse.?video.?2|muse-video-2/, 0.007, "Muse Video 2"],
  [/wan.?3|wan3/, 0.0058, "Wan 3.0"],
  [/wan.?2\.?7.*image|wan-2-7-image/, 0.0048, "Wan 2.7 Image"],
  [/wan.?2\.?7|wan27/, 0.0057, "Wan 2.7 Video"],
  // Kling 4.0 Flash, Seedream 5.5 and FLUX 3 Klein are priced at a 30% margin: $0.007 per displayed credit.
  // Kling 4.5 Preview (KIE): $0.044 / $0.177 per second at 480p / 1080p, priced at a 30% margin.
  [/kling.?4\.?5|kling45/, 0.007, "Kling 4.5"],
  [/kling.?4(\.0)?.?flash|kling40-flash/, 0.007, "Kling 4.0 Flash"],
  [/kling.?4|kling40|kling4/, 0.0075, "Kling 4.0"],
  [/motion.?control/, 0.0077, "Kling Motion Control"],
  [/kling.?3.?turbo|kling3-turbo|v3-turbo/, 0.0075, "Kling 3 Turbo"],
  [/kling.?3|kling30/, 0.0073, "Kling 3.0"],
  [/kling.?2\.?6|kling26/, 0.0071, "Kling 2.6"],
  [/kling/, 0.007, "Kling 2.5"],
  [/happyhorse/, 0.0078, "HappyHorse"],
  [/veo3_fast|veo3\.1fast|veo31-fast/, 0.0063, "Veo 3.1 Fast"],
  [/veo3_lite|veo3\.1lite|veo31-lite|veo.*lite/, 0.0072, "Veo 3.1 Lite"],
  [/veo/, 0.0075, "Veo 3.1 Quality"],
  // Gemini Omni 1.2 Flash: per second (360p/720p/1080p/4K $0.02/0.045/0.05/0.11), priced at a 35% margin.
  [/gemini.?omni.?1\.2.?flash|omni-flash-1-2/, 0.0065, "Gemini Omni 1.2 Flash"],
  [/gemini.?omni.?(1\.1)?.?flash|omni-flash/, 0.0076, "Gemini Omni Flash"],
  [/gemini.?omni|background change|video relight|video edit/, 0.0072, "Gemini Omni"],
  [/^image .*grok/, 0.0045, "Grok Image"],
  [/grok/, 0.0075, "Grok Video"],
  [/nano.?banana.?pro|nano-banana-pro/, 0.0076, "Nano Banana Pro"],
  // Nano Banana 3 (KIE): $0.02 / $0.03 / $0.045 / $0.09 at 1K / 2K / 4K / 8K, priced at a 30% margin.
  [/nano.?banana.?3|nano-banana-3/, 0.0067, "Nano Banana 3"],
  [/nano.?banana.?2.?1|nano-banana-2-1/, 0.0063, "Nano Banana 2.1"],
  [/nano.?banana.?2.?lite|nano-banana-2-lite/, 0.0067, "Nano Banana 2 Lite"],
  [/nano.?banana.?2|nano-banana-2/, 0.0074, "Nano Banana 2"],
  [/nano.?banana/, 0.004, "Nano Banana"],
  [/gpt.?image.?1\.5|gpt-image\/1\.5/, 0.0073, "GPT Image 1.5"],
  [/gpt.?image.?2.?6|gpt-image-2\.6/, 0.0046, "GPT Image 2.6"],
  [/gpt.?image/, 0.0063, "GPT Image 2 / 2.5"],
  [/seedream.?5\.5|seedream-5-5/, 0.007, "Seedream 5.5"],
  [/seedream.?5.*flash/, 0.0053, "Seedream 5 Flash"],
  [/seedream.?5.*lite/, 0.0056, "Seedream 5 Lite"],
  [/seedream.?5/, 0.007, "Seedream 5 Pro"],
  [/seedream/, 0.0066, "Seedream 4.5"],
  [/qwen/, 0.0056, "Qwen 2"],
  [/flux.?3|flux-3-klein/, 0.007, "FLUX 3 Klein"],
  [/z.?image/, 0.002, "Z Image"],
  [/product card.*anim/, 0.0068, "Product Card animation"],
  [/product card/, 0.0053, "Product Card"],
  [/(?:kie )?video upscale|video\/upscale/, null, "KIE Video Upscale"],
  [/(?:kie )?image upscale|kie\/image-upscale/, null, "KIE Image Upscale"],
  [/upscale/, 0.0055, "Upscale"],
  [/face.?swap|expand|full.?angle|character/, 0.006, "Image tools"],
];

// Cost of a run when no credits were charged (unlimited plans), by model, at its usual settings.
const DEFAULT_RUN_COST = [
  [/grok/, 0.135], [/veo.*lite|veo3_lite/, 0.175], [/nano.?banana.?2.?1/, 0.02], [/nano.?banana.?2.?lite/, 0.02],
  [/nano.?banana.?2|nano-banana-2/, 0.04], [/gpt.?image/, 0.03], [/seedream/, 0.033], [/qwen/, 0.028], [/z.?image/, 0.004],
];

function family(g) {
  const key = `${g.kind || ""} ${g.provider || ""} ${g.model || ""}`.toLowerCase();
  const hit = COST_PER_CREDIT.find(([re]) => re.test(key));
  return hit ? { key, perCredit: hit[1], name: hit[2] } : { key, perCredit: null, name: g.provider || g.model || "Other" };
}

const per10 = (table, resolution, seconds) => (table[resolution] != null && seconds != null ? (table[resolution] / 10) * seconds : null);

// Exact cost from recorded settings, or null when the run did not record enough.
function exactCost(g, name) {
  const res = String(g.resolution || "").toLowerCase().replace(/^(\d+)$/, "$1p");
  const duration = num(g.duration), input = num(g.input_seconds) ?? 0, billed = num(g.billed_seconds);
  switch (name) {
    case "KIE Image Upscale": return imageUpscalePricing.providerCostForTier(res.toUpperCase());
    case "KIE Video Upscale": {
      try { return videoUpscalePricing.quote({ resolution: res, seconds: billed ?? duration }).providerCostUSD; }
      catch { return null; }
    }
    case "Gemini Omni 1.2 Flash": {
      const seconds = billed ?? duration;
      const rate = { "360p": 0.02, "720p": 0.045, "1080p": 0.05, "4k": 0.11 }[res];
      return rate != null && seconds != null ? rate * seconds : null;
    }
    case "Veo 3.1 Lite": return { "720p": 0.15, "1080p": 0.175 }[res] ?? null;
    case "Veo 3.1 Fast": return { "720p": 0.3, "1080p": 0.325, "4k": 0.9 }[res] ?? null;
    case "Wan 3.0":
    case "Henshin Lite (Wan 3.0)": {
      const seconds = billed ?? (duration != null ? duration + input : null);
      return per10({ "480p": 0.29, "720p": 0.58, "1080p": 1.16 }, res, seconds);
    }
    case "Seedance 2.5 Flash": {
      if (duration == null && billed == null) return null;
      const seconds = billed ?? (input > 0 ? duration + Math.max(duration, Math.ceil(input)) : duration);
      const rate = (input > 0 ? { "480p": 0.06, "720p": 0.12 } : { "480p": 0.096, "720p": 0.192 })[res];
      return rate != null && seconds != null ? rate * seconds : null;
    }
    case "Seedance 2.5":
    case "Henshin": {
      if (duration == null && billed == null) return null;
      // "Make it 1080p" render of a draft: the no-video 1080p rate for output + original input seconds.
      if (g.is_final) return per10({ "1080p": 5.2 }, "1080p", billed ?? duration + Math.ceil(input));
      if (input > 0 || name === "Henshin") {
        const seconds = billed ?? Math.max(duration + Math.ceil(input), Math.ceil((5 * duration) / 3));
        return per10({ "480p": 0.712, "720p": 1.601, "1080p": 3.84 }, res, seconds);
      }
      return per10({ "480p": 0.99, "720p": 2.23, "1080p": 5.2 }, res, billed ?? duration);
    }
    case "Seedance 2.0": {
      const seconds = billed ?? (duration != null ? duration + Math.ceil(input) : null);
      return input > 0
        ? per10({ "480p": 0.431, "720p": 0.9375, "1080p": 2.325, "4k": 4.8 }, res, seconds)
        : per10({ "480p": 0.713, "720p": 1.538, "1080p": 3.825, "4k": 7.8 }, res, seconds);
    }
    case "Kling 4.0":
    case "Henshin Lite": {
      if (duration == null && billed == null) return null;
      const seconds = billed ?? (input > 0 ? Math.max(duration * 2, input + duration) : duration);
      const rate = input > 0 || name === "Henshin Lite" ? { "720p": 0.085, "1080p": 0.1275 }[res] : { "720p": 0.1425, "1080p": 0.2125 }[res];
      return rate != null ? rate * seconds : null;
    }
    case "MAGI-2.5":
    case "Henshin Lite (MAGI-2.5)": return duration != null ? 0.08 * duration + 0.05 * Math.ceil(input) : null;
    case "MAGI-2": return duration != null ? 0.08 * duration : null;
    case "Seedance 2.6":
    case "Seedance 2.6 Flash": {
      if (duration == null && billed == null) return null;
      const card = seedance26Pricing.rates[name === "Seedance 2.6" ? "seedance26" : "seedance26-flash"];
      const seconds = billed ?? (input > 0 ? duration + Math.max(duration, Math.ceil(input)) : duration);
      const rate = (input > 0 ? card.ref : card.text)[res];
      return rate != null && seconds != null ? rate * seconds : null;
    }
    case "Muse Video 2": return duration != null ? 0.012 * duration : null;
    case "HappyWan": {
      const seconds = billed ?? (duration != null ? duration + Math.ceil(input) : null);
      const rate = { "480p": 0.0425, "720p": 0.085, "1080p": 0.17 }[res];
      return rate != null && seconds != null ? rate * seconds : null;
    }
    case "Kling 4.0 Flash": {
      if (duration == null && billed == null) return null;
      const video = input > 0 || (billed != null && duration != null && billed > duration);
      const seconds = billed ?? (input > 0 ? Math.max(duration * 2, input + duration) : duration);
      return res === "720p" ? (video ? 0.0565 : 0.085) * seconds : null;
    }
    case "Grok Video": {
      if (duration == null) return null;
      const rate = { "480p": 0.012, "720p": 0.0225, "1080p": 0.04 }[res];
      return rate != null ? rate * duration : null;
    }
    case "FLUX 3 Klein": return { "1k": 0.008, "2k": 0.0125, "4k": 0.0325 }[res] ?? null;
    case "Nano Banana 3": return { "1k": 0.02, "2k": 0.03, "4k": 0.045, "8k": 0.09 }[res] ?? null;
    case "Nano Banana 2.1": return { "1k": 0.02, "2k": 0.03, "4k": 0.045 }[res] ?? null;
    case "Nano Banana 2": return { "1k": 0.04, "2k": 0.06, "4k": 0.09 }[res] ?? null;
    case "Nano Banana 2 Lite": return res === "1k" ? 0.02 : null;
    case "Nano Banana Pro": return { "1k": 0.09, "2k": 0.09, "4k": 0.12 }[res] ?? null;
    case "GPT Image 2 / 2.5": return { "1k": 0.03, "2k": 0.05, "4k": 0.08 }[res] ?? null;
    // reAPI: one flat price per image for every size and quality.
    case "GPT Image 2.6": return 0.023;
    default: return null;
  }
}

// { usd, model, how } — how is "settings", "credits" or "default"; usd is 0 for failed runs and null when unknown.
export function runCost(g) {
  const fam = family(g);
  const status = String(g.status || "").toLowerCase();
  // The provider's own figure (KIE creditsConsumed / reAPI usage.credits, saved by provider-cost-sync) comes first,
  // for failed runs too: a provider that charged for a failed task is still a real cost.
  const recorded = num(g.provider_cost_usd);
  if (recorded != null && recorded >= 0) return { usd: recorded, model: fam.name, how: "recorded" };
  if (!DONE.has(status) && !g.has_result) return { usd: 0, model: fam.name, how: "failed" };
  const exact = exactCost(g, fam.name);
  if (exact != null) return { usd: exact, model: fam.name, how: "settings" };
  const credits = num(g.charged_cost);
  if (credits != null && credits > 0 && fam.perCredit != null) return { usd: credits * 10 * fam.perCredit, model: fam.name, how: "credits" };
  const fallback = DEFAULT_RUN_COST.find(([re]) => re.test(fam.key));
  if (fallback) return { usd: fallback[1], model: fam.name, how: "default" };
  if (credits != null && credits > 0) return { usd: credits * 10 * 0.0075, model: fam.name, how: "average" };
  return { usd: null, model: fam.name, how: "unknown" };
}
