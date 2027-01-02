// The length written in a video file can be forged, and prices follow the length. Every place that prices a video
// checks the frames themselves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const media = require('../../lib/henshin/server-media.cjs');
const { inspectReferences } = require('../../lib/reapi/launch.cjs');
const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.mp4')); // 5 seconds
const URL_ = 'https://db.test/storage/v1/object/public/video/clip.mp4';
const MISMATCH = /length does not match its content/;

// Rewrites the length in the chosen headers of an MP4, as a cheater's tool does.
function forge(bytes, seconds, kinds) {
  const out = Buffer.from(bytes);
  let movieScale = 1000, changed = 0;
  const walk = (start, end) => {
    for (let at = start; at + 8 <= end;) {
      const size = out.readUInt32BE(at), type = out.toString('latin1', at + 4, at + 8), data = at + 8;
      if (size < 8) return;
      if (['moov', 'trak', 'mdia', 'edts'].includes(type)) walk(data, at + size);
      if (type === 'mvhd') movieScale = out.readUInt32BE(data + 12);
      if (kinds.includes(type)) {
        assert.equal(out[data], 0, `${type} version 0`);
        if (type === 'mvhd' || type === 'mdhd') out.writeUInt32BE(Math.round(seconds * out.readUInt32BE(data + 12)), data + 16);
        if (type === 'tkhd') out.writeUInt32BE(Math.round(seconds * movieScale), data + 20);
        if (type === 'elst') out.writeUInt32BE(Math.round(seconds * movieScale), data + 8);
        changed++;
      }
      at += size;
    }
  };
  walk(0, out.length);
  assert.ok(changed, 'the test changed the file');
  return out;
}
const serve = (bytes) => { globalThis.fetch = async () => new Response(bytes); };

test('a video whose length was forged is refused, whichever header was changed', async () => {
  for (const kinds of [['mdhd'], ['mvhd', 'mdhd', 'tkhd'], ['mvhd', 'mdhd', 'tkhd', 'elst']]) {
    serve(forge(source, 1, kinds));
    await assert.rejects(media.inspectVideo(URL_, { min: 0.1 }), MISMATCH, kinds.join());
  }
  serve(forge(source, 2.5, ['mvhd', 'mdhd', 'tkhd']));
  await assert.rejects(media.inspectVideo(URL_), MISMATCH);
  await assert.rejects(inspectReferences([URL_], [], 'seedance-2-6', 'user'), MISMATCH);
});

test('normal videos keep their length, and a small difference (a trimmed phone clip) is fine', async () => {
  for (const file of ['source.mp4', 'audio-tail.mp4', 'hd1080.mp4']) {
    serve(fs.readFileSync(path.join(__dirname, 'fixtures', file)));
    assert.ok((await media.inspectVideo(URL_, { min: 0.1 })).seconds > 1, file);
  }
  serve(forge(source, 4.2, ['mvhd', 'mdhd', 'tkhd', 'elst']));
  assert.ok((await media.inspectVideo(URL_)).seconds >= 4.1);
});

test('a video that needs a 4-30 second source is checked too', async () => {
  serve(forge(fs.readFileSync(path.join(__dirname, 'fixtures/audio-tail.mp4')), 4.5, ['mvhd', 'mdhd', 'tkhd']));
  await assert.rejects(media.prepareSource(URL_, { uid: 'user', id: 'row', keepAudio: false }), MISMATCH);
});

test('every tool that prices a video from its own measurement runs the check', () => {
  const root = path.join(__dirname, '../..');
  for (const file of ['lib/reapi/launch.cjs', 'lib/kie/upscale.cjs']) assert.match(fs.readFileSync(path.join(root, file), 'utf8'), /media\.assertHonestLength\(/, file);
});
