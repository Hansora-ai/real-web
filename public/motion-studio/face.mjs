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
// head.turned is true when the face is turned away from the camera (nose far off the middle of the eyes).
export function findHead(detector, canvas) {
  if (!detector) return null;
  let faces = [];
  try { faces = detector.detect(canvas)?.detections || []; } catch { return null; }
  let found = null;
  for (const d of faces) {
    const b = d.boundingBox;
    if (b && (!found || b.width * b.height > found.boundingBox.width * found.boundingBox.height)) found = d;
  }
  if (!found) return null;
  const best = found.boundingBox;
  const W = canvas.width, H = canvas.height;
  // The detector boxes eyebrows to chin; the head with hair is wider and taller (mostly above).
  const x0 = best.originX - best.width * 0.25, x1 = best.originX + best.width * 1.25;
  const y0 = best.originY - best.height * 0.5, y1 = best.originY + best.height * 1.12;
  const r = (v) => Math.round(v * 1000) / 1000;
  const head = [r((x0 + x1) / 2 / W), r((y0 + y1) / 2 / H), r((x1 - x0) / W), r((y1 - y0) / H)];
  head.turned = Math.abs(turn(found.keypoints)) > 0.32;
  return head;
}

// How far the face is turned sideways: 0 = looking at the camera, about ±0.5 = profile.
export function turn(points) {
  const [right, left, nose] = points || [];
  if (!right || !left || !nose) return 0;
  const span = Math.abs(left.x - right.x);
  return span > 1e-3 ? (nose.x - (left.x + right.x) / 2) / span : 0;
}

// Stretches where the speaker looks away (face turned or not found): [[start, end], ...], each at least 1 s.
export function awayRanges(samples, duration) {
  const out = [];
  let start = null;
  samples.forEach(([t, away], i) => {
    if (away && start === null) start = t;
    const next = samples[i + 1];
    if (start !== null && (!away || !next)) {
      const end = away ? Math.min(duration, t + 0.5) : t;
      if (end - start >= 1) out.push([Math.round(start * 10) / 10, Math.round(end * 10) / 10]);
      start = null;
    }
  });
  return out;
}
