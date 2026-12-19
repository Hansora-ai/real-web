import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cleanPlan, timeline, mapWords, cropBox, outputSize, captionLines, buildAss, assText, titleEvents, textWidth, roundRect, segmentGraph, joinGraph, probe, renderEdit, analyzeClips, measureClips,
} from '../../render-server/edit.mjs';

const info = (o = {}) => ({ duration: 10, width: 1920, height: 1080, has_audio: true, hdr: false, video: true, ...o });

test('the output frame has the asked shape with an even size', () => {
  assert.deepEqual(outputSize('9:16', info()), { width: 1080, height: 1920 });
  assert.deepEqual(outputSize('16:9', info(), 720), { width: 1280, height: 720 });
  assert.deepEqual(outputSize('1:1', info()), { width: 1080, height: 1080 });
  assert.deepEqual(outputSize('4:5', info()), { width: 1080, height: 1350 });
  assert.deepEqual(outputSize('source', info({ width: 1080, height: 1920 })), { width: 1080, height: 1920 });
});

test('reframing keeps the focus point inside the picture', () => {
  const out = { width: 1080, height: 1920 };
  assert.deepEqual(cropBox(info(), out), { w: 608, h: 1080, x: 656, y: 0 });
  assert.equal(cropBox(info(), out, { focus_x: 0 }).x, 0);
  assert.equal(cropBox(info(), out, { focus_x: 1 }).x, 1920 - 608);
  const zoomed = cropBox(info(), out, { zoom: 2 });
  assert.equal(zoomed.h, 540);
  assert.ok(zoomed.y >= 0 && zoomed.y + zoomed.h <= 1080);
});

test('the plan is clamped to the clips and to safe values', () => {
  const plan = cleanPlan({
    aspect: 'bad', resolution: 4000,
    segments: [
      { clip: 0, from: -5, to: 50, speed: 99, zoom: 9, transition: 'explode' },
      { clip: 7, from: 0, to: 3 },
      { clip: 1, from: 2, to: 2.1 },
      { clip: 1, from: 1, to: 3, transition: 'fade', transition_seconds: 9, color: 'neon' },
      { clip: 0, from: 0, to: 4 },
    ],
    texts: [{ text: 'Hi', start: 1, end: 3, position: 'side' }, { text: ' ', start: 0, end: 2 }],
    captions: { style: 'glitter' }, music: { url: 'http://insecure/a.mp3' },
  }, [info(), info({ duration: 5 })]);
  assert.equal(plan.aspect, 'source');
  assert.equal(plan.resolution, 1080);
  assert.equal(plan.segments.length, 3, 'unknown clips and tiny parts are dropped');
  assert.deepEqual([plan.segments[0].from, plan.segments[0].to, plan.segments[0].speed, plan.segments[0].zoom, plan.segments[0].transition], [0, 10, 4, 2.5, 'cut']);
  assert.equal(plan.segments[1].transition, 'fade');
  assert.equal(plan.segments[1].transition_seconds, 1, 'a transition is at most half of the shorter part');
  assert.equal(plan.segments[1].color, 'none');
  assert.equal(plan.segments[2].transition, 'cut', 'the last part has no transition');
  assert.deepEqual(plan.texts, [{ text: 'Hi', start: 1, end: 3, position: 'center', size: 'm', style: 'pop', color: 'yellow', subtitle: '' }]);
  assert.equal(plan.captions.style, 'none');
  assert.equal(plan.music, null, 'music only from https links');
  assert.throws(() => cleanPlan({ segments: [] }, [info()]), /empty_plan/);
});

test('transitions overlap the parts they join, so the finished length is right', () => {
  const plan = cleanPlan({ segments: [
    { clip: 0, from: 0, to: 4, transition: 'fade', transition_seconds: 0.5 },
    { clip: 0, from: 4, to: 6, speed: 2 },
    { clip: 0, from: 6, to: 8 },
  ] }, [info()]);
  const { parts, length } = timeline(plan.segments);
  assert.deepEqual(parts.map((p) => [p.start, p.duration]), [[0, 4], [3.5, 1], [4.5, 2]]);
  assert.equal(length, 6.5);
});

test('words move to the finished video time; muted parts have no captions', () => {
  const { parts } = timeline(cleanPlan({ segments: [
    { clip: 0, from: 2, to: 4, speed: 2 }, { clip: 1, from: 0, to: 2, mute: true }, { clip: 0, from: 0, to: 1 },
  ] }, [info(), info()]).segments);
  const words = mapWords(parts, [[['a', 0.2, 0.5], ['b', 2.5, 3], ['c', 5, 6]], [['muted', 0.5, 1]]]);
  assert.deepEqual(words, [['b', 0.25, 0.5], ['a', 3.2, 3.5]]);
});

test('captions come a few words at a time, and text can not break the subtitle file', () => {
  const words = [['one', 0, 0.3], ['two', 0.35, 0.6], ['three', 0.65, 0.9], ['four', 1, 1.2], ['five', 3, 3.2]];
  assert.deepEqual(captionLines(words, 'bold').map((l) => l.map((w) => w[0])), [['one', 'two', 'three'], ['four'], ['five']]);
  assert.deepEqual(captionLines(words, 'box').map((l) => l.length), [4, 1]);
  assert.equal(assText('a{\\b1}b\\N\nc'), 'a/b1b/N\\Nc');
  const ass = buildAss({ texts: [{ text: 'Title', start: 0, end: 2, position: 'top', size: 'l', style: 'box' }], words, captions: { style: 'bold', uppercase: true }, width: 1080, height: 1920, length: 4 });
  assert.match(ass, /PlayResX: 1080/);
  // An old "box" title becomes a card: a rounded drawing behind the text.
  assert.match(ass, /,Title,,0,0,0,,\{\\an5\\move\([^}]*\\p1\}m /);
  assert.match(ass, /\\fnPoppins SemiBold[^}]*\}Title/);
  assert.match(ass, /\{\\c&H00E6FF&\}ONE\{\\c&HFFFFFF&\} TWO THREE/);
  assert.equal(buildAss({ words, captions: { style: 'none' }, width: 1080, height: 1920, length: 4 }).includes('Dialogue'), false);
});

test('titles are designed, fit the frame and keep their style, colour and subtitle', () => {
  const plan = cleanPlan({ segments: [{ clip: 0, from: 0, to: 2 }], texts: [
    { text: 'My trip', start: 0, end: 2, style: 'pop', color: 'pink', subtitle: 'Paris 2026' },
    { text: 'Old box', start: 0, end: 2, style: 'box' }, { text: 'Odd', start: 0, end: 2, style: 'neon', color: 'gold' },
  ] }, [info()]);
  assert.deepEqual(plan.texts.map((t) => [t.style, t.color, t.subtitle]), [['pop', 'pink', 'Paris 2026'], ['card', 'yellow', ''], ['pop', 'yellow', '']]);
  // A long title is split into two balanced lines and every line fits inside the frame.
  const long = 'Three things I loved about this beautiful city';
  for (const [width, height] of [[1080, 1920], [1080, 1080], [1920, 1080]]) {
    const ev = titleEvents({ text: long, start: 0, end: 2, position: 'top', size: 'l', style: 'pop', color: 'yellow', subtitle: '' }, { width, height, length: 3 });
    const main = ev.find((l) => l.startsWith('Dialogue: 1') && !l.includes('\\p1'));
    const size = Number(main.match(/\\fs(\d+)/)[1]), lines = main.split('}')[1].split('\\N');
    assert.equal(lines.length, 2, `${width}x${height}`);
    for (const l of lines) assert.ok(textWidth(l, 'Poppins ExtraBold', size / 1.762) <= width * 0.86 + 1, `${width}x${height}: ${l}`);
  }
  // The accent bar takes the title's colour (pink, written BGR).
  const pop = titleEvents({ text: 'Hi', start: 0, end: 2, position: 'center', size: 'm', style: 'pop', color: 'pink', subtitle: '' }, { width: 1080, height: 1920, length: 3 });
  assert.ok(pop.some((l) => l.includes('\\1c&H9E4DFF&') && l.includes('\\p1')));
  assert.match(roundRect(100, 40, 10), /^m 10 0 l 90 0 b /);
});

test('the filter graphs use the right inputs', () => {
  const out = { width: 1080, height: 1920 };
  const seg = cleanPlan({ segments: [{ clip: 0, from: 0, to: 4, speed: 4, zoom: 1, zoom_to: 1.3 }] }, [info()]).segments[0];
  const g = segmentGraph(seg, info({ hdr: true }), out);
  assert.match(g, /zscale/);
  assert.match(g, /atempo=2,atempo=2/);
  assert.match(g, /zoompan/);
  assert.match(segmentGraph(seg, info({ has_audio: false }), out), /\[1:a\]anull\[a\]/);
  assert.match(segmentGraph({ ...seg, fit: 'blur', zoom_to: 1 }, info(), out), /boxblur/);
  const parts = timeline(cleanPlan({ segments: [{ clip: 0, from: 0, to: 4, transition: 'fade' }, { clip: 0, from: 4, to: 8 }] }, [info()]).segments).parts;
  const j = joinGraph(parts, { subtitles: true, music: { volume: 0.3, duck: true }, keepAudio: true, length: 7.5 });
  assert.match(j, /xfade=transition=fade:duration=0.5:offset=3.5/);
  assert.match(j, /ass=subs.ass/);
  assert.match(j, /\[2:a\]atrim=0:7.5/);
  assert.match(j, /sidechaincompress/);
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

test('a real edit: clips are cut, joined, captioned and given music', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 240000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 've-test-'));
  try {
    const make = (args) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir }).status, 0);
    make(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'a.mp4']);
    make(['-f', 'lavfi', '-i', 'testsrc=s=360x640:r=25:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'b.mp4']);
    make(['-f', 'lavfi', '-i', 'sine=f=220:d=2', '-c:a', 'libmp3lame', 'm.mp3']);
    await writeFile(join(dir, 'playlist'), '#EXTM3U\n#EXTINF:1,\na.mp4\n#EXT-X-ENDLIST\n');
    await assert.rejects(probe(join(dir, 'playlist')), /ffprobe failed/, 'a playlist posing as a video is refused');
    let uploaded = null;
    const fetchImpl = async (url, opts = {}) => {
      if (opts.method === 'PUT') { uploaded = opts.body; return new Response('{}'); }
      if (url.startsWith('https://api.elevenlabs.io')) return Response.json({ language_code: 'en', words: [{ type: 'word', text: 'hello', start: 1, end: 1.6 }, { type: 'word', text: 'there', start: 7.2, end: 7.6 }] });
      return new Response(await readFile(join(dir, url.split('/').pop())));
    };
    const clips = [{ url: 'https://files.test/a.mp4' }, { url: 'https://files.test/b.mp4' }];
    const measured = await measureClips({ clips: [{ url: join(dir, 'a.mp4') }] }).catch((e) => e);
    assert.match(String(measured?.message), /bad_link/, 'measure reads only https links');
    const analyzed = await analyzeClips({ clips, speech_token: 'single-use' }, { fetchImpl });
    assert.deepEqual(analyzed.clips.map((c) => [c.duration, c.width, c.height, c.has_audio]), [[6, 640, 360, true], [4, 360, 640, false]]);
    assert.deepEqual(analyzed.clips.map((c) => c.words), [[['hello', 1, 1.6]], [['there', 0.2, 0.6]]], 'words go back to their clip (one second apart)');
    assert.ok(analyzed.clips[0].sheets[0].data.length > 1000);
    const result = await renderEdit({
      clips: clips.map((c, i) => ({ ...c, words: analyzed.clips[i].words })), upload_url: 'https://files.test/upload',
      plan: { aspect: '9:16', resolution: 720, segments: [
        { clip: 0, from: 0, to: 3, zoom_to: 1.2, transition: 'fade', transition_seconds: 0.5 },
        { clip: 1, from: 0, to: 2, speed: 2, fit: 'blur' },
        { clip: 0, from: 3, to: 5, color: 'bw' },
      ], texts: [{ text: 'Hello', start: 0, end: 1 }], captions: { style: 'bold' }, music: { url: 'https://files.test/m.mp3', volume: 0.3 }, fade_out: true },
    }, { fetchImpl });
    assert.deepEqual([result.duration, result.width, result.height, result.words], [5.5, 720, 1280, 2]);
    assert.ok(uploaded?.length > 10000);
    await writeFile(join(dir, 'out.mp4'), uploaded);
    const out = await probe(join(dir, 'out.mp4'));
    assert.deepEqual([out.width, out.height, out.has_audio], [720, 1280, true]);
    assert.ok(Math.abs(out.duration - 5.5) < 0.1, `length ${out.duration}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// Picture and sound stay together through cuts, speed changes, a transition and the loudness step:
// a clip that flashes and beeps at the same moment every second is cut up, and every flash must meet its beep.
test('lip sync holds through cuts, speed changes and transitions', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 240000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 've-sync-'));
  try {
    const ff = (args) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir }); assert.equal(r.status, 0, String(r.stderr)); };
    ff(['-f', 'lavfi', '-i', "color=c=black:s=320x180:r=30:d=24,geq=lum='if(lt(mod(T\\,1)\\,0.1)\\,235\\,16)':cb=128:cr=128",
      '-f', 'lavfi', '-i', "sine=f=1000:d=24,volume='if(lt(mod(t\\,1)\\,0.1)\\,1\\,0)':eval=frame", '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'sync.mp4']);
    let uploaded;
    const fetchImpl = async (url, opts = {}) => (opts.method === 'PUT' ? ((uploaded = opts.body), new Response('{}')) : new Response(await readFile(join(dir, 'sync.mp4'))));
    const segments = [];
    for (let i = 0; i < 8; i++) segments.push({ clip: 0, from: +(i * 2.73).toFixed(2), to: +(i * 2.73 + 1.87).toFixed(2), speed: i % 3 === 1 ? 1.13 : 1, transition: i === 3 ? 'fade' : 'cut' });
    await renderEdit({ clips: [{ url: 'https://files.test/sync.mp4' }], plan: { aspect: '16:9', resolution: 720, segments }, upload_url: 'https://files.test/u' }, { fetchImpl });
    await writeFile(join(dir, 'out.mp4'), uploaded);
    ff(['-i', 'out.mp4', '-an', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=y.txt', '-f', 'null', '-']);
    ff(['-i', 'out.mp4', '-vn', '-af', 'astats=metadata=1:reset=1:length=0.0333,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=a.txt', '-f', 'null', '-']);
    const onsets = async (file, key, threshold) => {
      const found = [];
      let t = 0, was = false;
      for (const line of (await readFile(join(dir, file), 'utf8')).split('\n')) {
        const time = line.match(/pts_time:([\d.]+)/);
        if (time) { t = Number(time[1]); continue; }
        if (!line.includes(key)) continue;
        const value = Number(line.split('=')[1]);
        const on = Number.isFinite(value) && value > threshold;
        if (on && !was) found.push(t);
        was = on;
      }
      return found;
    };
    const flashes = await onsets('y.txt', 'YAVG', 100), beeps = await onsets('a.txt', 'RMS_level', -30);
    assert.ok(flashes.length >= 8, `flashes ${flashes.length}`);
    for (const f of flashes) {
      const gap = Math.min(...beeps.map((b) => Math.abs(b - f)));
      assert.ok(gap <= 0.05, `the beep is ${gap.toFixed(3)} s away from the flash at ${f}`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('parts that meet with cuts are joined as one run', async () => {
  const { runsOf } = await import('../../render-server/edit.mjs');
  const parts = timeline(cleanPlan({ segments: [
    { clip: 0, from: 0, to: 2 }, { clip: 0, from: 2, to: 4, transition: 'fade' }, { clip: 0, from: 4, to: 6 }, { clip: 0, from: 6, to: 8 },
  ] }, [info()]).segments).parts;
  assert.deepEqual(runsOf(parts).map((r) => [r.parts, r.duration, r.transition]), [[[0, 1], 4, 'fade'], [[2, 3], 4, 'cut']]);
});

// A steady tone cut at odd places: without soft edges every cut is a jump in the sound wave (a click).
test('cuts inside speech do not click, and shaky parts can be stabilised', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 240000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 've-click-'));
  try {
    const ff = (args, opts = {}) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: dir, ...opts }); assert.equal(r.status, 0, String(r.stderr)); return r; };
    ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8', '-f', 'lavfi', '-i', 'sine=f=440:d=8', '-vf', "crop=600:330:x='20+16*sin(n*1.7)':y='15+10*cos(n*2.3)',scale=640:360",
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'tone.mp4']);
    let uploaded;
    const fetchImpl = async (url, opts = {}) => (opts.method === 'PUT' ? ((uploaded = opts.body), new Response('{}')) : new Response(await readFile(join(dir, 'tone.mp4'))));
    const edit = async (segments) => { await renderEdit({ clips: [{ url: 'https://files.test/tone.mp4' }], plan: { aspect: '16:9', resolution: 720, segments }, upload_url: 'https://files.test/u' }, { fetchImpl }); return uploaded; };
    await writeFile(join(dir, 'cut.mp4'), await edit([0.37, 1.91, 3.03, 4.66, 6.12].map((from) => ({ clip: 0, from, to: from + 0.71 }))));
    const pcm = ff(['-i', 'cut.mp4', '-vn', '-ac', '1', '-f', 's16le', '-'], { maxBuffer: 64 * 1024 * 1024 }).stdout;
    let peak = 0, jump = 0;
    for (let i = 1; i < pcm.length / 2; i++) {
      const a = pcm.readInt16LE((i - 1) * 2), b = pcm.readInt16LE(i * 2);
      peak = Math.max(peak, Math.abs(b));
      jump = Math.max(jump, Math.abs(b - a));
    }
    // A clean 440 Hz wave moves at most 2π·440/48000 ≈ 0.058 of its height between two samples.
    assert.ok(jump / peak < 0.12, `sound jumps ${(jump / peak).toFixed(3)} of its height at a cut`);
    const ydif = async (file) => {
      ff(['-i', file, '-an', '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=ydif.txt', '-f', 'null', '-']);
      const v = (await readFile(join(dir, 'ydif.txt'), 'utf8')).split('\n').filter((l) => l.includes('YDIF')).map((l) => Number(l.split('=')[1]));
      return v.reduce((n, x) => n + x, 0) / v.length;
    };
    await writeFile(join(dir, 'shaky.mp4'), await edit([{ clip: 0, from: 0, to: 4 }]));
    await writeFile(join(dir, 'steady.mp4'), await edit([{ clip: 0, from: 0, to: 4, stabilize: true }]));
    const before = await ydif('shaky.mp4'), after = await ydif('steady.mp4');
    assert.ok(after < before * 0.6, `shake ${before.toFixed(1)} -> ${after.toFixed(1)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('shot scores tell steady, shaky, blurry, dark and quiet seconds apart', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 240000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 've-quality-'));
  try {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', "sine=f=440:d=6,volume='if(lt(t,4),1,0.01)':eval=frame",
      '-filter_complex', "[0:v]split=3[a][b][c];[a]trim=0:2,setpts=PTS-STARTPTS[a1];[b]trim=2:4,setpts=PTS-STARTPTS,crop=600:330:x='20+16*sin(n*1.7)':y='15+10*cos(n*2.3)',scale=640:360,setsar=1[b1];[c]trim=4:6,setpts=PTS-STARTPTS,boxblur=8,eq=brightness=-0.4[c1];[a1][b1][c1]concat=n=3:v=1:a=0[v]",
      '-map', '[v]', '-map', '1:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'mix.mp4'], { cwd: dir });
    assert.equal(r.status, 0, String(r.stderr));
    const fetchImpl = async () => new Response(await readFile(join(dir, 'mix.mp4')));
    const { clips } = await analyzeClips({ clips: [{ url: 'https://files.test/mix.mp4' }] }, { fetchImpl });
    const s = clips[0].quality.per_second;
    assert.equal(s.length, 6);
    assert.ok(s[3].shake > 3 * Math.max(1, s[0].shake), `shaky ${s[3].shake} vs steady ${s[0].shake}`);
    assert.ok(s[5].blur > s[0].blur * 1.4, `blurry ${s[5].blur} vs sharp ${s[0].blur}`);
    assert.ok(s[5].light < s[0].light - 15, `dark ${s[5].light} vs normal ${s[0].light}`);
    assert.ok(s[5].loud < s[0].loud - 20, `quiet ${s[5].loud} vs normal ${s[0].loud}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('caption lines end with their sentence and drop commas and full stops', () => {
  const words = [['to', 0, 0.2], ['Paris.', 0.2, 0.5], ['And', 0.55, 0.7], ['so,', 0.8, 0.9], ['beautiful.', 1, 1.3], ['Really?', 1.4, 1.6]];
  assert.deepEqual(captionLines(words, 'bold').map((l) => l.map((w) => w[0]).join(' ')), ['to Paris.', 'And so, beautiful.', 'Really?']);
  const lines = buildAss({ words, captions: { style: 'box' }, width: 1080, height: 1920, length: 2 }).split('\n').filter((l) => l.startsWith('Dialogue')).map((l) => l.split(',,0,0,0,,')[1]);
  assert.deepEqual(lines, ['to Paris', 'And so beautiful', 'Really?']);
});
