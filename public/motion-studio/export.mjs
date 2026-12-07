// Motion Studio export: every frame = the video picture (with the camera move) + the animation layer that
// Claude's code draws (overlay(t, W, H) → { bitmap, camera }), encoded with the
// device's H.264 encoder (WebCodecs) and muxed to MP4, sound kept from the original video.
import { Muxer, ArrayBufferTarget } from "/vendor/mp4-muxer/mp4-muxer.mjs";
import { openVideo } from "/caption-studio/decoder.mjs";
import { muxAudio } from "/caption-studio/export.mjs";
import { drawVideo } from "./render.mjs";

const FPS = 30, RATE = 48000;
let cancelled = false;
export const cancelExport = () => { cancelled = true; };
const stop = () => { if (cancelled) throw Error("cancelled"); };

export const canExport = () => "VideoEncoder" in window && "VideoFrame" in window;

async function videoConfig(width, height) {
  const bitrate = Math.round(Math.min(14e6, Math.max(2.5e6, width * height * FPS * 0.14)));
  for (const codec of ["avc1.640034", "avc1.640028", "avc1.4d0034", "avc1.4d0028", "avc1.42003e", "avc1.42001f"])
    for (const hardwareAcceleration of ["prefer-hardware", "no-preference"]) {
      const config = { codec, width, height, bitrate, framerate: FPS, hardwareAcceleration, avc: { format: "avc" } };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch {}
    }
  return null;
}
async function aacSupported() {
  if (!("AudioEncoder" in window) || !("AudioData" in window)) return false;
  try { return (await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 })).supported; } catch { return false; }
}
async function decodeSound(file, total) {
  try {
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * RATE)), RATE);
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const source = ctx.createBufferSource(); source.buffer = buffer; source.connect(ctx.destination); source.start(0);
    return await ctx.startRendering();
  } catch { return null; }
}
function wav(buffer) {
  const frames = buffer.length, out = new DataView(new ArrayBuffer(44 + frames * 4));
  const text = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF"); out.setUint32(4, 36 + frames * 4, true); text(8, "WAVEfmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
  text(36, "data"); out.setUint32(40, frames * 4, true);
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  for (let i = 0, o = 44; i < frames; i++, o += 4) { out.setInt16(o, Math.max(-1, Math.min(1, l[i])) * 0x7fff, true); out.setInt16(o + 2, Math.max(-1, Math.min(1, r[i])) * 0x7fff, true); }
  return new Blob([out], { type: "audio/wav" });
}
async function encodeAudio(muxer, buffer) {
  let failure = null;
  const encoder = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure({ codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 });
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  for (let i = 0; i < buffer.length; i += RATE) {
    stop();
    const n = Math.min(RATE, buffer.length - i), data = new Float32Array(n * 2);
    data.set(l.subarray(i, i + n), 0); data.set(r.subarray(i, i + n), n);
    const chunk = new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data });
    encoder.encode(chunk); chunk.close();
  }
  await encoder.flush(); encoder.close();
  if (failure) throw failure;
}

// Frames in order with WebCodecs; videos it can't read are reached by seeking a hidden <video>.
async function frameSource(file, url, duration) {
  const decoder = await openVideo({ id: "motion", file, url, duration }).catch(() => null);
  let video = null;
  const seek = async (at) => {
    if (!video) {
      video = document.createElement("video"); video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
      await new Promise((resolve, reject) => { if (video.readyState >= 1) resolve(); video.onloadedmetadata = resolve; video.onerror = () => reject(Error("read")); });
    }
    const target = Math.min(Math.max(0, at), Math.max(0, duration - 0.001));
    await new Promise((resolve) => {
      const done = () => { clearTimeout(timer); video.removeEventListener("seeked", done); resolve(); };
      const timer = setTimeout(done, 4000); video.addEventListener("seeked", done); video.currentTime = target;
    });
    return { image: video, width: video.videoWidth, height: video.videoHeight, close() {} };
  };
  let useDecoder = Boolean(decoder);
  return {
    async frame(at) {
      if (useDecoder) {
        try { const f = await decoder.frame(Math.min(Math.max(0, at), Math.max(0, duration - 0.001))); return { image: f, width: f.displayWidth, height: f.displayHeight }; }
        catch { useDecoder = false; decoder.close(); }
      }
      return seek(at);
    },
    close() { if (useDecoder) decoder?.close(); if (video) { video.removeAttribute("src"); video.load(); } },
  };
}

export function outputSize(width, height, shortEdge) {
  const short = Math.min(width, height), scale = Math.min(1, shortEdge / short);
  const even = (v) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

export async function exportVideo({ file, url, duration, width: sw, height: sh, overlay, shortEdge = 1080 }, report) {
  cancelled = false;
  await document.fonts.ready;
  const { width, height } = outputSize(sw, sh, shortEdge);
  const config = await videoConfig(width, height);
  if (!config) throw Error("unsupported");
  report(1, "sound");
  const sound = await decodeSound(file, duration);
  const nativeAac = sound ? await aacSupported() : false;
  stop();
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target, video: { codec: "avc", width, height, frameRate: FPS },
    ...(nativeAac ? { audio: { codec: "aac", numberOfChannels: 2, sampleRate: RATE } } : {}),
    fastStart: "in-memory", firstTimestampBehavior: "offset",
  });
  let failure = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure(config);
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  const source = await frameSource(file, url, duration);
  const frames = Math.max(1, Math.round(duration * FPS));
  let skipped = 0;
  try {
    for (let i = 0; i < frames; i++) {
      stop();
      if (failure) throw failure;
      const t = i / FPS;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, width, height);
      const v = await source.frame(t);
      // A frame the animation can't draw is retried once, then left without graphics (the video still plays).
      let layer;
      try { layer = await overlay(t, width, height); }
      catch (error) {
        try { layer = await overlay(t, width, height); }
        catch { if (++skipped > Math.max(3, frames * 0.05)) throw error; layer = {}; }
      }
      const cam = layer.camera || { scale: 1, x: 0.5, y: 0.45 };
      if (layer.back) { ctx.drawImage(layer.back, 0, 0, width, height); layer.back.close?.(); }
      drawVideo(ctx, v.image, v.width, v.height, { x: 0, y: 0, w: width, h: height }, { scale: cam.scale, fx: cam.x, fy: cam.y, frame: cam.frame });
      if (layer.bitmap) { ctx.drawImage(layer.bitmap, 0, 0, width, height); layer.bitmap.close?.(); }
      const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6)
        await new Promise((r) => ("ondequeue" in encoder ? encoder.addEventListener("dequeue", r, { once: true }) : setTimeout(r, 4)));
      if (i % 10 === 0) report(3 + 87 * i / frames, "render");
    }
    await encoder.flush();
    if (failure) throw failure;
    if (nativeAac) { report(92, "sound"); await encodeAudio(muxer, sound); }
    muxer.finalize();
  } finally {
    if (encoder.state !== "closed") encoder.close();
    source.close();
  }
  let blob = new Blob([target.buffer], { type: "video/mp4" });
  if (sound && !nativeAac) blob = await muxAudio(blob, wav(sound), (p) => report(Math.min(99, Number(p) || 92), "sound"));
  report(100, "done");
  return blob;
}
