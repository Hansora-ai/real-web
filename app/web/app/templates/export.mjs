// Makes the MP4 on the phone: every frame is drawn by the template's design and encoded with the device's own H.264
// encoder (WebCodecs), the template's music is encoded to AAC and both are muxed with mp4-muxer.
// Phones without an AAC encoder get the sound added by FFmpeg (the same fallback Caption Studio uses).
import { Muxer, ArrayBufferTarget } from '/vendor/mp4-muxer/mp4-muxer.mjs';
import { W, H, FPS } from './engine.mjs';
import { MEDIA_BASE, drawFrame } from './library.mjs';
import { frameInfo, timing } from './project.mjs';
import { exportSource } from './media.mjs';

const RATE = 48000;
let cancelled = false;
export const cancelExport = () => { cancelled = true; };
const stop = () => { if (cancelled) throw Error('Export cancelled.'); };

export async function videoConfig(width = W, height = H) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null;
  for (const codec of ['avc1.640034', 'avc1.640028', 'avc1.4d0034', 'avc1.4d0028', 'avc1.42003e', 'avc1.42001f'])
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
      const config = { codec, width, height, bitrate: width * height > 1e6 ? 9e6 : 2.5e6, framerate: FPS, hardwareAcceleration, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch {}
    }
  return null;
}
async function aacSupported() {
  if (!('AudioEncoder' in window) || !('AudioData' in window)) return false;
  try { return (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 })).supported; }
  catch { return false; }
}

// The template's music, cut to the video's length with a short fade at the end.
async function music(tpl, seconds) {
  if (!tpl.music) return null;
  try {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
    const buffer = await ctx.decodeAudioData(await (await fetch(MEDIA_BASE + tpl.music)).arrayBuffer());
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer; src.loop = true; src.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0.9, 0);
    gain.gain.setValueAtTime(0.9, Math.max(0, seconds - 0.8));
    gain.gain.linearRampToValueAtTime(0, seconds);
    src.start(0);
    return await ctx.startRendering();
  } catch { return null; }
}
async function encodeAudio(muxer, buffer) {
  let failure = null;
  const encoder = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure({ codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 });
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  for (let i = 0; i < buffer.length; i += RATE) {
    const n = Math.min(RATE, buffer.length - i), data = new Float32Array(n * 2);
    data.set(l.subarray(i, i + n), 0); data.set(r.subarray(i, i + n), n);
    const chunk = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data });
    encoder.encode(chunk); chunk.close();
  }
  await encoder.flush(); encoder.close();
  if (failure) throw failure;
}
function wav(buffer) {
  const frames = buffer.length, out = new DataView(new ArrayBuffer(44 + frames * 4));
  const text = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); out.setUint32(4, 36 + frames * 4, true); text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
  text(36, 'data'); out.setUint32(40, frames * 4, true);
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1);
  for (let i = 0, o = 44; i < frames; i++, o += 4) {
    out.setInt16(o, Math.max(-1, Math.min(1, l[i])) * 0x7fff, true);
    out.setInt16(o + 2, Math.max(-1, Math.min(1, r[i])) * 0x7fff, true);
  }
  return new Blob([out], { type: 'audio/wav' });
}

// project: see project.mjs. onProgress(0..1). opts.scale renders a smaller video (gallery previews), opts.silent no music.
export async function exportProject(project, onProgress = () => {}, opts = {}) {
  cancelled = false;
  const tpl = project.tpl, tm = timing(project), seconds = tm.total;
  const scale = opts.scale || 1, width = Math.round(W * scale / 2) * 2, height = Math.round(H * scale / 2) * 2;
  const config = await videoConfig(width, height);
  if (!config) throw Error('This phone cannot make videos here. Please update Android System WebView (or Chrome) and try again.');
  await document.fonts.ready;
  const sound = opts.silent || project.music === false ? null : await music(tpl, seconds);
  const nativeAac = sound ? await aacSupported() : false;
  stop();
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: FPS },
    ...(nativeAac ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: RATE } } : {}),
    fastStart: 'in-memory', firstTimestampBehavior: 'offset',
  });
  let failure = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure(config);
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  const source = exportSource(project);
  const frames = Math.round(seconds * FPS);
  try {
    for (let i = 0; i < frames; i++) {
      stop();
      if (failure) throw failure;
      const t = i / FPS, media = await source.prepare(t);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawFrame(ctx, tpl, frameInfo(project, t, media, 'export', tm));
      const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4)
        await new Promise((r) => ('ondequeue' in encoder ? encoder.addEventListener('dequeue', r, { once: true }) : setTimeout(r, 4)));
      if (i % 5 === 0) onProgress(0.9 * i / frames);
    }
    await encoder.flush();
    if (failure) throw failure;
    if (nativeAac) await encodeAudio(muxer, sound);
    muxer.finalize();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    source.close();
  }
  let blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
  if (sound && !nativeAac) {
    try { const { muxAudio } = await import('/caption-studio/export.mjs'); blob = await muxAudio(blob, wav(sound), () => {}); } catch {}
  }
  onProgress(1);
  return blob;
}
