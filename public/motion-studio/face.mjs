// Finds the speaker's head in the video, on the user's device (MediaPipe face detector, nothing is uploaded),
// so the animations can be kept off the face and the camera never crops it.
const VERSION = "0.10.14";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL = "/motion-studio/models/blaze_face_short_range.tflite";

let loading = null;
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Error("face detector timed out")), ms))]);
}
// Resolves to a detector, or null if it can't be loaded (then the design falls back to Claude's own estimate).
export function faceDetector() {
  return (loading ||= withTimeout((async () => {
    const vision = await import(/* webpackIgnore: true */ `${CDN}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    return vision.FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }, runningMode: "IMAGE", minDetectionConfidence: 0.45,
    });
  })(), 20000).catch((error) => { console.warn("Motion Studio: face detection unavailable", error); return null; }));
}

// The biggest face on the canvas as the whole head incl. hair: [cx, cy, w, h] as fractions, or null.
export function findHead(detector, canvas) {
  if (!detector) return null;
  let faces = [];
  try { faces = detector.detect(canvas)?.detections || []; } catch { return null; }
  let best = null;
  for (const d of faces) {
    const b = d.boundingBox;
    if (b && (!best || b.width * b.height > best.width * best.height)) best = b;
  }
  if (!best) return null;
  const W = canvas.width, H = canvas.height;
  // The detector boxes eyebrows to chin; the head with hair is wider and taller (mostly above).
  const x0 = best.originX - best.width * 0.25, x1 = best.originX + best.width * 1.25;
  const y0 = best.originY - best.height * 0.5, y1 = best.originY + best.height * 1.12;
  const r = (v) => Math.round(v * 1000) / 1000;
  return [r((x0 + x1) / 2 / W), r((y0 + y1) / 2 / H), r((x1 - x0) / W), r((y1 - y0) / H)];
}
