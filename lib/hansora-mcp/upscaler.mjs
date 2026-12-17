// Hansora Upscaler (lib/hansora-mcp/apps.mjs): the sizes it offers and how a target size maps onto hansora.co's
// upscaler (netlify/functions/run-upscale.js, lib/kie/upscale.cjs), which checks the file and sets the price.

// Video: the output box KIE fits the video into.
export const VIDEO_SIZES = Object.freeze({ '1080p': '1080P', '2K': '2K', '4K': '4K' });

// Image: the largest output (in pixels) for each size, the same tiers as public/image-upscale-pricing.js.
export const IMAGE_SIZES = Object.freeze({ '2K': 2048 ** 2, '4K': 4096 ** 2, '8K': 8192 ** 2 });
const MAX_SIDE = 16384;

export function sizesFor(media) {
  return Object.keys(media === 'video' ? VIDEO_SIZES : IMAGE_SIZES);
}

// The size as the user or ChatGPT wrote it ("4k", "2160p", "1080"), or '' when it is not one this media offers.
export function normalizeSize(media, size) {
  const raw = String(size || '').trim().toLowerCase().replace(/\s+/g, '');
  const named = { '1080': '1080p', '1080p': '1080p', fullhd: '1080p', fhd: '1080p', '2k': '2K', '1440p': '2K', '4k': '4K', '2160p': '4K', uhd: '4K', '8k': '8K', '4320p': '8K' }[raw] || '';
  return sizesFor(media).includes(named) ? named : '';
}

// The largest scale (8×, 4× or 2×) that keeps the image within the chosen size; null when even 2× is larger.
export function imageFactorFor(width, height, size) {
  const max = IMAGE_SIZES[size];
  if (!max || !(width > 0) || !(height > 0)) return null;
  for (const factor of [8, 4, 2]) {
    const w = width * factor, h = height * factor;
    if (w * h <= max && w <= MAX_SIDE && h <= MAX_SIDE) return factor;
  }
  return null;
}
