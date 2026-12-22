// Hansora Photo to 3D: the user's choices, the price and the KIE Seed3D 3.0 request (bytedance/seed3d-3-0-image-to-3d).
// Pure functions only, so the price and the checks are the same in the quote, the start and the tests.

export const MODEL = "bytedance/seed3d-3-0-image-to-3d";
export const SOURCE = "photo-to-3d";
export const MODEL_ID = "photo-to-3d";
export const MODEL_NAME = "Hansora Photo to 3D";

export const QUALITIES = ["low", "medium", "high", "xhigh", "ultra"];
export const TEXTURE_SIZES = ["4k", "8k"];
export const FORMATS = ["glb", "usdz", "stl", "obj", "fbx", "3mf", "usd"];
export const DETAILS = ["micro", "smooth"];
export const VIEWS = ["front", "back", "left", "right", "top", "bottom"];
export const DEFAULTS = Object.freeze({ quality: "medium", texture: true, texture_resolution: "4k", file_format: "glb", detail: "" });
export const MAX_PHOTOS = VIEWS.length;

// KIE's price per model in USD (kie.ai/seed3d-3-0, December 2026). A failed task costs nothing.
const USD_TEXTURED = { low: 0.4104, medium: 0.4536, high: 0.6264, xhigh: 0.7128, ultra: 2.2248 };
const USD_8K_EXTRA = 0.1296;
const USD_PLAIN = { low: 0.1512, medium: 0.1944, high: 0.3672, xhigh: 0.4536, ultra: 1.9656 };
// 1 Hansora credit is worth $0.09; the price keeps at least a 30% margin. ChatGPT and the card show credits ×10, so the
// price moves in steps of one shown credit (0.1 of a balance credit, as other Hansora tools charge).
const MARGIN_KEEP = 0.7;
const CREDIT_USD = 0.09;

export function providerCost({ quality, texture, texture_resolution: size }) {
  if (!texture) return USD_PLAIN[quality];
  return USD_TEXTURED[quality] + (size === "8k" ? USD_8K_EXTRA : 0);
}
// The credits ChatGPT and the card show (whole numbers).
export const displayCredits = (options) => Math.ceil(providerCost(options) / MARGIN_KEEP / (CREDIT_USD / 10) - 1e-9);
// The credits taken from the balance (one decimal).
export const modelCost = (options) => displayCredits(options) / 10;

// The user's choices, checked and completed with the defaults. STL has no colours, so it turns the texture off.
// Returns { ok: true, options, notes } or { ok: false, error, ... }.
// ChatGPT may write a choice its own way ("4K", "GLB", "Extra high", "", null); it is read the same.
const pick = (value, fallback) => (value == null || String(value).trim() === "" ? fallback : String(value).trim().toLowerCase());
const QUALITY_WORDS = { "extra high": "xhigh", "extra-high": "xhigh", extra_high: "xhigh", "x-high": "xhigh", "very high": "xhigh", standard: "medium", normal: "medium", best: "ultra", max: "ultra", maximum: "ultra", fast: "low" };
export function cleanOptions(input = {}) {
  const asked = pick(input.quality, DEFAULTS.quality);
  const quality = QUALITY_WORDS[asked] || asked;
  if (!QUALITIES.includes(quality)) return { ok: false, error: "bad_option", option: "quality" };
  const format = pick(input.file_format, DEFAULTS.file_format).replace(/^\./, "");
  if (!FORMATS.includes(format)) return { ok: false, error: "bad_option", option: "file_format" };
  const size = pick(input.texture_resolution, DEFAULTS.texture_resolution);
  if (!TEXTURE_SIZES.includes(size)) return { ok: false, error: "bad_option", option: "texture_resolution" };
  const detail = ["none", "default", "auto"].includes(pick(input.detail, "")) ? "" : pick(input.detail, "");
  if (detail && !DETAILS.includes(detail)) return { ok: false, error: "bad_option", option: "detail" };
  const notes = [];
  let texture = input.texture == null || input.texture === "" ? DEFAULTS.texture : !["false", "no", "off", "0", "none"].includes(String(input.texture).trim().toLowerCase());
  if (format === "stl" && texture) { texture = false; notes.push("stl_has_no_colour"); }
  // Fine or smooth detail exists only from High quality up.
  const useDetail = detail && ["high", "xhigh", "ultra"].includes(quality) ? detail : "";
  if (detail && !useDetail) notes.push("detail_needs_high");
  return { ok: true, options: { quality, texture, texture_resolution: texture ? size : "4k", file_format: format, detail: useDetail }, notes };
}

// The photos and choices travel from the quote to the start as one reference, so the start needs only it and the
// agreed credits. Photos are Hansora's own uploads (images/user-uploads/<day>/<name>), stored by their path.
const PHOTO_PATH = /^\d{4}\/\d{2}\/\d{2}\/[a-zA-Z0-9_-]{6,80}\.(jpg|png|webp|gif|bmp)$/;
export function fileRef(options, photos) {
  const parts = ["p3d1", options.quality, options.texture ? `t${options.texture_resolution}` : "plain", options.file_format, options.detail || "-"];
  for (const { view, path } of photos) parts.push(`${view}=${path}`);
  return parts.join(";");
}
export function readRef(ref) {
  const parts = String(ref || "").split(";");
  if (parts[0] !== "p3d1" || parts.length < 6) return null;
  const [, quality, tex, format, detail, ...rest] = parts;
  if (!/^(t4k|t8k|plain)$/.test(tex)) return null;
  const cleaned = cleanOptions({ quality, texture: tex !== "plain", texture_resolution: tex === "plain" ? "4k" : tex.slice(1), file_format: format, detail: detail === "-" ? "" : detail });
  if (!cleaned.ok || cleaned.notes.length) return null;
  const photos = [];
  for (const item of rest) {
    const at = item.indexOf("=");
    const view = item.slice(0, at), path = item.slice(at + 1);
    if (at < 1 || !VIEWS.includes(view) || !PHOTO_PATH.test(path) || photos.some((p) => p.view === view)) return null;
    photos.push({ view, path });
  }
  if (!photos.length || photos.length > MAX_PHOTOS || !photos.some((p) => p.view === "front")) return null;
  return { options: cleaned.options, photos };
}

// Which side each attached photo shows. One photo is the front; with more, the user must say which side each one is.
export function assignViews(count, views) {
  if (count < 1) return { ok: false, error: "photo_missing" };
  if (count > MAX_PHOTOS) return { ok: false, error: "too_many_photos" };
  const given = Array.isArray(views) ? views.filter((v) => v != null && String(v).trim() !== "") : [];
  const list = given.length ? given.map((v) => String(v).trim().toLowerCase()) : count === 1 ? ["front"] : null;
  if (!list) return { ok: false, error: "views_needed" };
  if (list.length !== count || list.some((v) => !VIEWS.includes(v)) || new Set(list).size !== list.length) return { ok: false, error: "views_invalid" };
  if (!list.includes("front")) return { ok: false, error: "front_needed" };
  return { ok: true, views: list };
}

// The KIE createTask input.
export function kieInput(options, photoUrls) {
  const input = {};
  for (const [view, url] of Object.entries(photoUrls)) input[`${view}_image_url`] = url;
  input.geometry_quality = options.quality;
  input.texture = options.texture;
  if (options.texture) input.texture_resolution = options.texture_resolution;
  input.file_format = options.file_format;
  if (options.detail) input.geometry_detail = options.detail;
  return input;
}

const QUALITY_NAMES = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", ultra: "Ultra" };
export function describe(options) {
  const colour = options.texture ? `colours ${options.texture_resolution.toUpperCase()}` : "no colours";
  return `${QUALITY_NAMES[options.quality]} quality · ${colour} · ${options.file_format.toUpperCase()}${options.detail ? ` · ${options.detail === "micro" ? "fine detail" : "smooth"}` : ""}`;
}

// What each file format is good for (the assistant offers these when the user asks).
export const FORMAT_USES = {
  glb: "one file with colours; opens almost everywhere (web, Blender, Windows 3D Viewer)",
  usdz: "one file with colours; opens on iPhone and iPad (AR Quick Look)",
  stl: "shape only, no colours; for 3D printing",
  "3mf": "one file with colours; for 3D printing in colour",
  obj: "model plus texture images (ZIP); for Blender, Maya, Cinema 4D",
  fbx: "model plus texture images (ZIP); for Unity, Unreal, Maya",
  usd: "model plus texture images (ZIP); for Omniverse, Houdini",
};
