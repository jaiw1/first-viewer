'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Metrics, decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { normaliseMetrics, eyeOpening } = require('../src/adapter/normalise');
const { simulatedTake } = require('../src/adapter/simulated');
const path = require('node:path');
const { readKey } = require('../src/main/key');
const { whatIsMissing } = require('../scripts/start');
const { analyse } = require('../src/analysis');
const X = require('../src/analysis/exports');

test('a message built with the SDK\'s own schema decodes into our samples', () => {
  const us = 1798180000123456;
  const points = Array.from({ length: 478 }, () => ({ x: 300, y: 300 }));
  points[234] = { x: 200, y: 300 }; points[454] = { x: 400, y: 300 }; points[1] = { x: 350, y: 310 };
  points[10] = { x: 300, y: 200 }; points[152] = { x: 300, y: 420 };
  const buf = Metrics.encode({
    face: {
      blinking: [{ detected: true, stable: true, timestamp: us }],
      talking: [{ detected: false, stable: true, timestamp: us }],
      expression: [{ stable: true, timestamp: us, scores: [{ type: 6, confidence: 12 }, { type: 5, confidence: 81.5 }] }],
      landmarks: [{ value: points, stable: true, timestamp: us }],
    },
    breathing: { upperTrace: [{ value: 0.25, stable: false, timestamp: us }] },
  }).finish();
  const s = Object.fromEntries(normaliseMetrics(decodeMetrics(buf)).map((x) => [x.kind, x]));
  assert.deepEqual(s.blink, { kind: 'blink', us, on: true, stable: true });
  assert.equal(s.talk.on, false);
  assert.equal(s.happy.value, 81.5);
  assert.equal(s.turn.yaw, 0.75);
  assert.equal(s.turn.pitch, 0.5);
  assert.deepEqual(s.chest, { kind: 'chest', us, value: 0.25, stable: false });
});

test('an empty message gives no samples', () => {
  assert.deepEqual(normaliseMetrics(decodeMetrics(Metrics.encode({}).finish())), []);
});

test('the gap between the lids is measured against the width of the eye', () => {
  const points = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  points[133] = { x: 40, y: 0 }; points[263] = { x: 40, y: 0 };
  [159, 158, 160, 386, 385, 387].forEach((i) => { points[i] = { x: 0, y: 14 }; });
  assert.equal(eyeOpening(points), 0.35);
  assert.equal(eyeOpening(points.slice(0, 5)), null);
});

// The SDK ends the session when the pictures come too slowly. The app once called that passing trouble.
test('a session ended by a low frame rate is an error with another go, a single bad frame is not', () => {
  const { SmartSpectraReader, fake } = readerWithFakeSdk();
  const seen = [];
  const reader = new SmartSpectraReader({ apiKey: 'x', breathing: false });
  reader.on('trouble', (m) => seen.push(['trouble', m])).on('error', (m, again) => seen.push(['error', m, again]));
  fake.handlers.error(9, 'one frame', true);
  fake.handlers.error(14, 'too slow', true);
  fake.handlers.error(4, 'credits', false);
  assert.deepEqual(seen.map((s) => s[0]), ['trouble', 'error', 'error']);
  assert.match(seen[1][1], /Close other programs.*kSustainedLowFrameRate/);
  assert.equal(seen[1][2], true);
  assert.equal(seen[2][2], false);
});

test('the camera is asked for small pictures unless breathing is read, and is always closed again', async () => {
  const { SmartSpectraReader, fake } = readerWithFakeSdk();
  const asked = [], tracks = [];
  let opened = null;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async ({ video }) => {
    asked.push(video.width.ideal);
    if (opened) await opened;
    const track = { live: true, stop() { this.live = false; } };
    tracks.push(track);
    return { getTracks: () => [track] };
  } } } });
  for (const breathing of [false, true]) {
    const reader = new SmartSpectraReader({ apiKey: 'x', breathing });
    await reader.start();
    assert.ok(fake.stream);
    await reader.stop();
  }
  assert.deepEqual(asked, [848, 1280]);
  // Esc while the camera is still opening
  fake.started = false;
  let open; opened = new Promise((ok) => { open = ok; });
  const reader = new SmartSpectraReader({ apiKey: 'x', breathing: false });
  const starting = reader.start();
  await reader.stop();
  open(); await starting;
  assert.equal(fake.started, false);
  assert.ok(tracks.every((t) => !t.live));
});

function readerWithFakeSdk() {
  const sdk = require.resolve('@smartspectra/node-sdk/renderer'), ours = require.resolve('../src/adapter/smartspectra');
  const real = require(sdk);
  const fake = { handlers: {} };
  class SmartSpectraSDK {
    on(name, fn) { fake.handlers[name] = fn; }
    useMediaStream(stream) { fake.stream = stream; }
    async start() { fake.started = true; }
    async stop() {}
    destroy() {}
  }
  const before = require.cache[sdk]; // the real one, put back below
  require.cache[sdk] = { id: sdk, filename: sdk, loaded: true, exports: { ...real, SmartSpectraSDK } };
  delete require.cache[ours];
  const { SmartSpectraReader } = require(ours);
  delete require.cache[ours];
  require.cache[sdk] = before;
  return { SmartSpectraReader, fake };
}

test('the double-click starter says in plain words what is missing', () => {
  const root = path.join(__dirname, '..');
  assert.match(whatIsMissing({ version: '20.1.0', root, key: 'x' }), /Node\.js 22\.12/);
  assert.match(whatIsMissing({ version: '24.0.0', root: path.join(root, 'nowhere'), key: 'x' }), /npm install/);
  assert.match(whatIsMissing({ version: '24.0.0', root, key: '' }), /presage\.key/);
  assert.equal(whatIsMissing({ version: '22.12.0', root, key: 'x' }), null);
});

test('the key comes from the environment first, then the file, else nothing', () => {
  assert.equal(readKey({ SMARTSPECTRA_API_KEY: ' abc ' }, 'nope').key, 'abc');
  assert.deepEqual(readKey({}, 'nope'), { key: '', source: null });
});

const notes = analyse([0, 1, 2, 3].map((i) => simulatedTake(i, 20))).notes;

test('timecode and frame rates', () => {
  assert.equal(X.timecode(X.toFrame(12.5, 30), 30), '00:00:12:15');
  assert.equal(X.timecode(X.toFrame(61, 25), 25, 1), '01:01:01:00');
  assert.equal(X.snapFps(29.9), 29.97);
  assert.equal(X.snapFps(NaN), 30);
});

test('every simulated export says so on every row', () => {
  const o = { fps: 30, simulated: true, title: 'x', duration: 20, width: 1080, height: 1920, path: 'C:\\a b\\x.mp4' };
  X.toCsv(notes, o).trim().split('\r\n').slice(1).forEach((r) => assert.ok(r.startsWith('"SIMULATED, NOT REAL PEOPLE"')));
  const markers = X.toEdl(notes, o).split('\r\n').filter((l) => l.startsWith(' |C:'));
  assert.equal(markers.length, notes.length);
  markers.forEach((l) => assert.match(l, /\|M:SIMULATED /));
  const names = X.toFcpXml(notes, o).match(/<marker>.*<\/marker>/g);
  assert.equal(names.length, notes.length);
  names.forEach((l) => assert.match(l, /<name>SIMULATED /));
});

test('the marker EDL keeps the three-lines-per-marker shape Resolve writes', () => {
  const lines = X.toEdl(notes, { fps: 30, title: 'cut', simulated: false }).split('\r\n');
  assert.equal(lines[1], 'FCM: NON-DROP FRAME');
  assert.match(lines[3], /^001  001      V     C        01:00:\d\d:\d\d 01:00:\d\d:\d\d 01:00:\d\d:\d\d 01:00:\d\d:\d\d  $/);
  assert.match(lines[4], /^ \|C:ResolveColor\w+ \|M:[^|]+ \|D:\d+$/);
  assert.equal(lines[5], '');
});

test('spreadsheet formulas typed as text are defused, and XML is escaped', () => {
  const n = [{ ...notes[0], text: '=cmd()', evidence: 'a < b & c', hint: '' }];
  assert.ok(X.toCsv(n, { fps: 30 }).includes("'=cmd()"));
  assert.ok(X.toFcpXml(n, { fps: 29.97, title: 'a&b', duration: 20, width: 1, height: 1, path: '/x' }).includes('a &lt; b &amp; c'));
});
