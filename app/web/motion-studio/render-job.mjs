// Motion Studio in the background (ChatGPT and other runs with no browser of the user's): the render server opens
// this page in a headless Chrome and calls the two steps below. Everything runs with the website's own code,
// so a background run looks exactly like one made on the page. This page holds no secrets and no session.
import { wordObjects } from "./plan.mjs";
import { exportVideo } from "./export.mjs";
import { createSandbox } from "./sandbox.mjs";
import { transcribe, stills } from "./pipeline.mjs";

async function fetchFile(url, name = "video.mp4") {
  const response = await fetch(url);
  if (!response.ok) throw Error(`video ${response.status}`);
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type || "video/mp4" });
}

async function probe(url) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = url;
  try {
    await new Promise((resolve, reject) => { v.onloadedmetadata = resolve; v.onerror = () => reject(Error("unreadable_video")); });
    if (!v.videoWidth || !Number.isFinite(v.duration)) throw Error("unreadable_video");
    return { duration: v.duration, width: v.videoWidth, height: v.videoHeight };
  } finally { v.removeAttribute("src"); v.load(); }
}

// Step 1: the video's size and length, what is said (with a single-use ElevenLabs token from Hansora), the still
// pictures for Claude and the speaker's head. With measure_only, only the size and length.
window.motionPrepare = async ({ video_url, speech_token, measure_only }) => {
  const info = await probe(video_url);
  if (measure_only) return info;
  const file = await fetchFile(video_url);
  const speech = await transcribe(speech_token, file);
  const { frames, face, away } = await stills({ url: video_url, ...info });
  return { ...info, ...speech, frames, face, away };
};

// Step 2: Claude's animation code painted onto every frame (the page's own export), then the MP4 is uploaded
// to the single-use upload link Hansora made for this run.
window.motionRender = async ({ video_url, design, upload_url }) => {
  const file = await fetchFile(video_url);
  const info = await probe(video_url);
  const images = await Promise.all((design.images || []).map(async (img) => {
    try { return { ...img, bitmap: await createImageBitmap(await (await fetch(img.url)).blob()) }; } catch { return null; }
  })).then((list) => list.filter(Boolean));
  const box = await createSandbox({ code: design.code, words: wordObjects(design.words), images, captions: design.captions !== false, face: design.face || [], options: design.options || null, duration: info.duration, width: info.width, height: info.height });
  let blob;
  try {
    blob = await exportVideo({ file, url: video_url, duration: info.duration, width: info.width, height: info.height, overlay: (at, w, h) => box.frame(at, w, h), shortEdge: Math.min(info.width, info.height, 1080) }, (p) => { window.__motionProgress = p; });
  } finally { box.close(); }
  const put = await fetch(upload_url, { method: "PUT", headers: { "Content-Type": "video/mp4", "x-upsert": "true" }, body: blob });
  if (!put.ok) throw Error(`upload ${put.status}`);
  return { bytes: blob.size, duration: info.duration, width: info.width, height: info.height };
};
window.motionReady = true;
