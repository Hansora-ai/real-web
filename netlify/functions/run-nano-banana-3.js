const { launcher } = require('../../lib/images/kie-launcher.cjs');

// https://docs.kie.ai/market/google/nano-banana-3 (checked 2026-12-09): prompt up to 20,000 characters, up to 14
// reference images, 14 aspect ratios + auto, 1K / 2K / 4K / 8K. KIE charges $0.02 / $0.03 / $0.045 / $0.09 per
// image; priced at a 30% margin (cost / 0.7, rounded up to whole displayed credits): 3 / 5 / 7 / 13 shown.
// The schema has no output_format, so none is sent; background stays KIE's default.
exports.handler = launcher({
  id: 'nano-banana-3', name: 'Nano Banana 3', maxPrompt: 20000, maxImages: 14,
  defaultAspect: 'auto',
  aspects: ['auto', '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'],
  costs: { '1K': 0.3, '2K': 0.5, '4K': 0.7, '8K': 1.3 },
  payload: ({ prompt, urls, aspect, resolution }) => ({
    model: 'nano-banana-3',
    input: { prompt, image_input: urls, aspect_ratio: aspect, resolution }
  })
});
