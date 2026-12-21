// Turns a template into an MP4 on the phone: every frame is drawn by engine.mjs and encoded with the
// device's own H.264 encoder (WebCodecs) and muxed with mp4-muxer. Photos never leave the device.
import { Muxer, ArrayBufferTarget } from '/vendor/mp4-muxer/mp4-muxer.mjs';
import { W, H, FPS, drawFrame } from './engine.mjs';

let cancelled = false;
export const cancelExport = () => { cancelled = true; };

export async function videoConfig(width = W, height = H) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) return null;
  const bitrate = 8e6;
  for (const codec of ['avc1.640034', 'avc1.640028', 'avc1.4d0034', 'avc1.4d0028', 'avc1.42003e', 'avc1.42001f'])
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
      const config = { codec, width, height, bitrate, framerate: FPS, hardwareAcceleration, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch {}
    }
  return null;
}

// onProgress(0..1). Returns a Blob (video/mp4).
export async function exportTemplate(tpl, media, values, onProgress = () => {}) {
  cancelled = false;
  const config = await videoConfig();
  if (!config) throw Error('This phone cannot make videos here. Please update Android System WebView (or Chrome) and try again.');
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
  let failure = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  encoder.configure(config);
  const frames = Math.round(tpl.duration * FPS);
  try {
    for (let i = 0; i < frames; i++) {
      if (cancelled) throw Error('Export cancelled.');
      if (failure) throw failure;
      drawFrame(ctx, tpl, media, values, i / FPS, 'export');
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      // Don't let the encoder queue grow (keeps memory low on cheap phones).
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
      if (i % 6 === 0) { onProgress(i / frames); await new Promise((r) => setTimeout(r, 0)); }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  muxer.finalize();
  onProgress(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
