// Hansora Music & Sounds productions: the parts made by the voice, music and sound-effect tools are put together
// here into one finished piece. Nothing here calls a provider: it only reads the finished parts, mixes them with
// the bundled ffmpeg core (lib/henshin/server-media.cjs) and returns MP3 bytes.
//   spot  (podcast/YouTube intro, radio-style ad): music bed that ducks under the voice, an opening and/or closing
//         sound, fades, one loudness for the whole piece.
//   song  (song for an occasion): the full song at one loudness plus a short version for social media, cut from the
//         loudest stretch of the song (usually the chorus) with soft edges.
//   kit   (brand sound kit): every sound trimmed of silence at its ends, given short fades and the same loudness, plus
//         one preview that plays them one after another.
const media = require('../henshin/server-media.cjs');

const LOUDNESS = 'loudnorm=I=-16:TP=-1.5:LRA=11';
const MP3 = ['-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', '-ac', '2'];
const ALLOWED_HOSTS = new Set(['tempfile.aiquickdraw.com']);
const SHORT_SECONDS = 30;

function run(core, ...args) {
  core.reset();
  core.setTimeout(240000);
  if (core.exec(...args)) throw Error('The audio could not be mixed.');
}
function seconds(core, file) {
  const value = Number(media.probe(core, file).format?.duration);
  if (!Number.isFinite(value) || value <= 0) throw Error('A part of the audio is empty.');
  return value;
}
const fixed = (value) => Math.max(0, value).toFixed(3);

// The finished parts live in Hansora's storage, or (songs) on the music provider's file host.
async function readPart(url, maxMB = 40) {
  let host = '';
  try { host = new URL(url).hostname; } catch { throw Error('Invalid audio part.'); }
  if (!ALLOWED_HOSTS.has(host)) return media.readMedia(url, 30000, maxMB);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('Could not read an audio part.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxMB * 1024 * 1024) throw Error('An audio part is empty or too large.');
  return bytes;
}

// voice, music: bytes. sounds: [{ bytes, at: 'start' | 'end' }]. lead: music before the voice starts.
async function mixSpot({ voice, music, sounds = [], lead = 1.5, tail = 2.5 }) {
  return media.withCore(async (core) => {
    core.FS.writeFile('voice', voice);
    core.FS.writeFile('music', music);
    const voiceLength = seconds(core, 'voice');
    const total = Math.min(lead + voiceLength + tail, 60);
    const inputs = ['-i', 'voice', '-stream_loop', '-1', '-i', 'music'];
    sounds.forEach((sound, index) => { core.FS.writeFile(`sound${index}`, sound.bytes); inputs.push('-i', `sound${index}`); });
    const delay = Math.round(lead * 1000);
    const graph = [
      `[0:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${delay}|${delay},apad=whole_dur=${fixed(total)},asplit=2[voice][key]`,
      `[1:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=0:${fixed(total)},asetpts=PTS-STARTPTS,volume=0.55,afade=t=in:d=0.4,afade=t=out:st=${fixed(total - 2)}:d=2[bed]`,
      // The music steps back while someone speaks and comes back up in the pauses.
      '[bed][key]sidechaincompress=threshold=0.03:ratio=10:attack=40:release=450[ducked]'
    ];
    const layers = ['[ducked]', '[voice]'];
    sounds.forEach((sound, index) => {
      const start = sound.at === 'end' ? Math.min(lead + voiceLength + 0.2, total - 0.5) : 0;
      const ms = Math.round(start * 1000);
      graph.push(`[${index + 2}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=0.8,adelay=${ms}|${ms},apad=whole_dur=${fixed(total)}[s${index}]`);
      layers.push(`[s${index}]`);
    });
    graph.push(`${layers.join('')}amix=inputs=${layers.length}:duration=first:normalize=0,atrim=0:${fixed(total)},${LOUDNESS}[out]`);
    run(core, ...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', ...MP3, 'spot.mp3');
    return { bytes: Buffer.from(core.FS.readFile('spot.mp3')), seconds: Number(total.toFixed(2)) };
  });
}

// The loudest stretch of `length` seconds, in whole seconds, from a mono 8 kHz decode.
function loudestStart(samples, rate, total, length) {
  const perSecond = [];
  for (let s = 0; s < Math.floor(total); s += 1) {
    let sum = 0;
    const from = s * rate, to = Math.min(samples.length, from + rate);
    for (let i = from; i < to; i += 1) sum += samples[i] * samples[i];
    perSecond.push(sum / Math.max(1, to - from));
  }
  const windowSize = Math.min(length, perSecond.length);
  let best = 0, bestSum = -1, running = 0;
  for (let i = 0; i < perSecond.length; i += 1) {
    running += perSecond[i];
    if (i >= windowSize) running -= perSecond[i - windowSize];
    if (i >= windowSize - 1 && running > bestSum) { bestSum = running; best = i - windowSize + 1; }
  }
  return best;
}

async function finishSong(song) {
  return media.withCore(async (core) => {
    core.FS.writeFile('song', song);
    const total = seconds(core, 'song');
    run(core, '-i', 'song', '-af', LOUDNESS, ...MP3, 'full.mp3');
    let start = 0, length = total;
    if (total > SHORT_SECONDS + 5) {
      run(core, '-i', 'song', '-ac', '1', '-ar', '8000', '-f', 'f32le', 'mono.raw');
      const raw = core.FS.readFile('mono.raw');
      const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
      start = loudestStart(samples, 8000, total, SHORT_SECONDS);
      length = SHORT_SECONDS;
    }
    run(core, '-ss', fixed(start), '-t', fixed(length), '-i', 'song', '-af', `afade=t=in:d=0.6,afade=t=out:st=${fixed(length - 2.5)}:d=2.5,${LOUDNESS}`, ...MP3, 'short.mp3');
    return {
      full: { bytes: Buffer.from(core.FS.readFile('full.mp3')), seconds: Number(total.toFixed(2)) },
      short: { bytes: Buffer.from(core.FS.readFile('short.mp3')), seconds: Number(length.toFixed(2)), from: start }
    };
  });
}

// Where the sound really starts and ends (above -50 dB), from a mono 8 kHz decode, with 30 ms kept at each side.
function audibleRange(samples, rate) {
  const threshold = 0.00316;
  let first = 0, last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < threshold) first += 1;
  while (last > first && Math.abs(samples[last]) < threshold) last -= 1;
  if (first >= samples.length) return null;
  const pad = Math.round(rate * 0.03);
  return { start: Math.max(0, first - pad) / rate, end: Math.min(samples.length, last + pad) / rate };
}

// sounds: [{ bytes, loop }]. A loop keeps its length and ends (its ends must meet); other sounds lose silence at the ends.
async function finishKit(sounds, gap = 0.8) {
  return media.withCore(async (core) => {
    const finished = [];
    sounds.forEach((sound, index) => {
      core.FS.writeFile(`in${index}`, sound.bytes);
      let cut = [];
      let shape = LOUDNESS;
      if (!sound.loop) {
        run(core, '-i', `in${index}`, '-ac', '1', '-ar', '8000', '-f', 'f32le', `mono${index}.raw`);
        const raw = core.FS.readFile(`mono${index}.raw`);
        const range = audibleRange(new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4)), 8000);
        if (!range) throw Error('A sound in the kit is silent.');
        const length = range.end - range.start;
        cut = ['-ss', fixed(range.start), '-t', fixed(length)];
        shape = `afade=t=in:d=0.01,afade=t=out:st=${fixed(Math.max(0, length - 0.03))}:d=0.03,${LOUDNESS}`;
      }
      run(core, ...cut, '-i', `in${index}`, '-af', shape, ...MP3, `out${index}.mp3`);
      finished.push({ bytes: Buffer.from(core.FS.readFile(`out${index}.mp3`)), seconds: Number(seconds(core, `out${index}.mp3`).toFixed(2)) });
    });
    const inputs = finished.flatMap((_, index) => ['-i', `out${index}.mp3`]);
    const graph = finished.map((_, index) => `[${index}:a]aformat=sample_rates=44100:channel_layouts=stereo,apad=pad_dur=${gap}[p${index}]`);
    graph.push(`${finished.map((_, index) => `[p${index}]`).join('')}concat=n=${finished.length}:v=0:a=1[out]`);
    run(core, ...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', ...MP3, 'preview.mp3');
    return { sounds: finished, preview: { bytes: Buffer.from(core.FS.readFile('preview.mp3')), seconds: Number(seconds(core, 'preview.mp3').toFixed(2)) } };
  });
}

module.exports = { readPart, mixSpot, finishSong, finishKit, loudestStart, audibleRange, SHORT_SECONDS, ALLOWED_HOSTS };
