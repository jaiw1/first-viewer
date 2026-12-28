'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Keep } = require('../src/main/keep');

const take = { version: 1, id: 'v-abc123', name: 'A', simulated: false };
function folders(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'first-viewer-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return ['a', 'b'].map((n) => { const f = path.join(root, n); fs.mkdirSync(f); return f; });
}

// The app once kept a copy in every folder the editor had picked, and Delete only reached the last one.
test('after a change of folder there is one copy, and Delete leaves nothing in either folder', (t) => {
  const [a, b] = folders(t), keep = new Keep();
  keep.open(a); keep.save(take);
  assert.deepEqual(fs.readdirSync(a), ['viewer-v-abc123.json']);
  keep.open(b); assert.deepEqual(keep.save(take), []);
  assert.deepEqual(fs.readdirSync(a), []);
  assert.deepEqual(fs.readdirSync(b), ['viewer-v-abc123.json']);
  assert.deepEqual(keep.delete(take.id), []);
  assert.deepEqual([...fs.readdirSync(a), ...fs.readdirSync(b)], []);
});

test('Delete also reaches a viewing that was loaded from one folder while another is open', (t) => {
  const [a, b] = folders(t);
  const first = new Keep(); first.open(a); first.save(take);
  const later = new Keep(); // the app was closed and opened again
  assert.equal(later.open(a).takes.length, 1);
  later.open(b);
  later.delete(take.id);
  assert.deepEqual(fs.readdirSync(a), []);
});

test('picking the same folder twice, spelled differently, does not lose the viewing', (t) => {
  const [a] = folders(t), keep = new Keep();
  keep.open(a); keep.save(take);
  keep.open(path.join(a, '..', 'a')); keep.save(take);
  if (process.platform === 'win32') { keep.open(a.toUpperCase()); keep.save(take); }
  assert.equal(fs.readdirSync(a).length, 1);
});

test('a file that cannot be removed is reported, and tried again next time', (t) => {
  const [a] = folders(t), keep = new Keep();
  keep.open(a); keep.save(take);
  const real = fs.rmSync;
  fs.rmSync = () => { throw new Error('in use'); };
  try { assert.equal(keep.delete(take.id).length, 1); } finally { fs.rmSync = real; }
  assert.deepEqual(keep.delete(take.id), []);
  assert.deepEqual(fs.readdirSync(a), []);
});

test('files that are not ours are left alone, and nothing is written without a folder', (t) => {
  const [a] = folders(t), keep = new Keep();
  assert.deepEqual(keep.save(take), []);
  fs.writeFileSync(path.join(a, 'viewer-other.json'), '{"version":1,"id":"someone-else"}');
  fs.writeFileSync(path.join(a, 'SIMULATED-viewer-sim-1.json'), '{"version":1,"id":"sim-1","simulated":true}');
  assert.equal(keep.open(a).takes.length, 0);
  assert.throws(() => keep.save({ ...take, id: '../x' }), /Bad viewer id/);
  assert.equal(fs.readdirSync(a).length, 2);
});
