'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, ReelClock } = require('../src/analysis');
const { shuffleBlinks, rng } = require('../src/analysis/group');
const { simulatedTake } = require('../src/adapter/simulated');

const FPS = 30;
// A hand-made take: say what the viewer does, get samples.
function take(id, { duration = 20, settle = 20, blinks = [], smiles = [], turned = [], talk = [], status = [], drop = [], settledFace = 10, smileScore = 90, chest = null } = {}) {
  const on = (list, t) => list.some(([a, b]) => t >= a && t < b);
  const s = { blink: [], happy: [], talk: [], turn: [], chest: [], status: [{ t: -settle, code: 0 }, ...status] };
  for (let i = -settle * FPS; i <= duration * FPS; i++) {
    const t = i / FPS;
    if (on(drop, t)) continue;
    s.blink.push({ t, on: blinks.some((b) => t >= b && t < b + 0.15), stable: true });
    s.happy.push({ t, value: on(smiles, t) ? smileScore : settledFace, stable: true });
    s.talk.push({ t, on: on(talk, t), stable: true });
    s.turn.push({ t, yaw: on(turned, t) ? 0.75 : 0.5, pitch: 0.55, stable: true });
    if (chest) s.chest.push({ t, value: chest(t), stable: t > -5 });
  }
  return { version: 1, id, name: `Viewer ${id}`, simulated: false, breathing: !!chest, reelDuration: duration, settleSeconds: settle, samples: s };
}
const steady = (offset) => Array.from({ length: 16 }, (_, i) => -19 + offset + i * 2.5);
const near = (a, b, tol = 0.12) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test('blinks are counted once each and a long eye closure is not a blink', () => {
  const t = take('A', { blinks: [1, 3, 5] });
  t.samples.blink.forEach((s) => { if (s.t >= 8 && s.t < 10) s.on = true; });
  assert.deepEqual(analyse([t]).viewers[0].blinks.map((b) => Math.round(b)), [1, 3, 5]);
});

// What the real SDK does with a long closing: a flag as the eyes shut, a flag as they open, silence between.
test('eyes shut for a while are not two blinks, and an ordinary blink still counts', () => {
  const t = take('A', { blinks: [1, 3, 5, 8, 9.45] });
  t.samples.turn.forEach((s) => { s.lids = [1, 3, 5].some((b) => s.t >= b && s.t < b + 0.15) || (s.t >= 8 && s.t < 9.5) ? 0.06 : 0.38; });
  assert.deepEqual(analyse([t]).viewers[0].blinks.map((b) => Math.round(b)), [1, 3, 5]);
});

// Real SDK output, recorded from two paintings. The SDK flags 16 of 18 and 15 of 17.
test('every blink planted on the two paintings is found, close pairs too, and nothing else', () => {
  for (const f of require('./fixtures/painted-faces.json').faces) {
    const v = analyse([{ version: 1, id: 'p', name: f.face, simulated: false, breathing: false, reelDuration: f.reelDuration, settleSeconds: 15, samples: {
      blink: f.blinkTimes.map(([t, on]) => ({ t, on: !!on, stable: true })),
      turn: f.lids.map(([t, yaw, pitch, lids]) => ({ t, yaw, pitch, lids, stable: true })),
      status: f.status.map(([t, code]) => ({ t, code })), happy: [], talk: [], chest: [],
    } }]).viewers[0];
    assert.equal(v.blinks.length, f.planted.length, f.face);
    f.planted.forEach((p, i) => near(v.blinks[i], p));
  }
});

test('a second blink the SDK did not flag is found from the lids, looking down is not a blink', () => {
  const t = take('A', { blinks: [1, 3, 5] });
  const shut = (s) => [1, 3, 5, 5.5].some((b) => s.t >= b + 0.05 && s.t < b + 0.2);
  // From 8 s the eyes slide down over a second, stay low for half a second, and slide up again.
  const gap = (x) => 0.38 * (x < 8 || x > 10.5 ? 1 : x < 9 ? 1.5 - (x - 7.5) : x < 9.5 ? 0.5 : 0.5 + (x - 9.5) / 2);
  t.samples.turn.forEach((s) => { s.lids = shut(s) ? 0.08 : gap(s.t); });
  const b = analyse([t]).viewers[0].blinks;
  assert.equal(b.length, 4); [1, 3, 5, 5.55].forEach((x, i) => near(b[i], x));
});

test('a smile is judged against the viewer\'s own settled face', () => {
  const cheerful = analyse([take('A', { settledFace: 55, smileScore: 70, smiles: [[4, 6]] })]).viewers[0];
  assert.equal(cheerful.smiles.length, 0);
  const plain = analyse([take('B', { settledFace: 10, smileScore: 70, smiles: [[4, 6]] })]).viewers[0];
  assert.equal(plain.smiles.length, 1);
  near(plain.smiles[0][0], 4); near(plain.smiles[0][1], 6);
});

test('a flicker shorter than the minimum is not a smile', () => {
  assert.equal(analyse([take('A', { smiles: [[4, 4.2]] })]).viewers[0].smiles.length, 0);
});

test('head turns and "face not forward" both count as turned away, and blinks there are ignored', () => {
  const v = analyse([take('A', { blinks: [5.5, 15], turned: [[5, 7]], status: [{ t: 10, code: 17 }, { t: 12, code: 0 }] })]).viewers[0];
  assert.equal(v.away.length, 2);
  near(v.away[0][0], 5); near(v.away[1][1], 12);
  assert.deepEqual(v.blinks.map(Math.round), [15]);
});

test('missing samples and bad light are shown as unread, never as calm', () => {
  const v = analyse([take('A', { drop: [[3, 5]], status: [{ t: 9, code: 5 }, { t: 11, code: 0 }] })]).viewers[0];
  assert.equal(v.unread.length, 2);
  near(v.unread[0][0], 3); near(v.unread[0][1], 5); near(v.unread[1][0], 9); near(v.unread[1][1], 11);
});

test('a lost face is unread, never "turned away", unless a head turn led into it', () => {
  const lost = { status: [{ t: 0.5, code: 1 }], drop: [[0.5, 21]] };
  const r = analyse([take('A', lost), take('B', lost), take('C', lost)]);
  assert.equal(r.notes.length, 0);
  assert.ok(r.viewers.every((v) => !v.usable && !v.away.length));
  const turned = analyse([take('A', { turned: [[8, 9]], status: [{ t: 9, code: 1 }, { t: 11, code: 0 }], drop: [[9, 11]] })]).viewers[0];
  assert.equal(turned.away.length, 1);
  near(turned.away[0][0], 8); near(turned.away[0][1], 11);
});

test('someone already grinning in the countdown is left out of the smile count and told so', () => {
  const smiles = [[6, 8]];
  const r = analyse([take('A', { smiles }), take('B', { smiles }), take('C', { smiles, settledFace: 80 })]);
  assert.equal(r.notes.find((n) => n.kind === 'smile').text, '2 of 2 smiled');
  assert.ok(r.caveats.some((c) => c.startsWith("Viewer C's smiles are left out")));
});

test('blinking together is counted out of the people who could be read right then', () => {
  const b = (o) => steady(o).filter((x) => x < 6 || x > 14);
  const r = analyse(['A', 'B', 'C', 'D'].map((id, i) => take(id, { blinks: [...b(i * 0.6), 10], drop: id === 'D' ? [[9, 11]] : [] })));
  const n = r.group.blinks.together.find((x) => Math.abs(x.at - 10) < 0.3);
  assert.equal(`${n.count} of ${n.of}`, '3 of 3');
});

test('unstable samples are not used', () => {
  const t = take('A', { blinks: [4] });
  t.samples.blink.forEach((s) => { if (s.t > 3 && s.t < 5) s.stable = false; });
  assert.equal(analyse([t]).viewers[0].blinks.length, 0);
});

test('a viewer who could not be read is left out of the count', () => {
  const smiles = [[6, 8]];
  const r = analyse([take('A', { smiles }), take('B', { smiles }), take('C', { smiles, drop: [[0, 15]] })]);
  assert.equal(r.viewers[2].usable, false);
  assert.equal(r.notes.find((n) => n.kind === 'smile').text, '2 of 2 smiled');
  assert.ok(r.caveats.some((c) => c.startsWith('Viewer C is left out')));
});

test('one viewer gets notes about that person and no blink claims', () => {
  const r = analyse([take('A', { blinks: steady(0), smiles: [[6, 8]] })]);
  assert.deepEqual(r.notes.map((n) => [n.text, n.strength, n.chance]), [['Viewer A smiled', 'one', null]]);
});

test('two viewers agreeing is never marked as standing out', () => {
  const r = analyse([take('A', { smiles: [[6, 8]] }), take('B', { smiles: [[6, 8]] })]);
  assert.equal(r.notes[0].strength, 'few');
  assert.equal(r.group.blinks.enough, false);
});

test('one smiling viewer out of three is not agreement', () => {
  assert.equal(analyse([take('A', { smiles: [[6, 8]] }), take('B'), take('C')]).notes.length, 0);
});

test('five people smiling at one moment stands out from slid timing', () => {
  const r = analyse(['A', 'B', 'C', 'D', 'E'].map((id) => take(id, { smiles: [[6, 7.5]] })));
  const n = r.notes.find((x) => x.kind === 'smile');
  assert.equal(n.text, '5 of 5 smiled');
  assert.ok(n.chance <= 0.05 && n.strength === 'standsOut');
});

test('people who smile all the way through do not stand out', () => {
  const r = analyse(['A', 'B', 'C'].map((id) => take(id, { smiles: [[0, 20]] })));
  assert.equal(r.notes[0].chance, 1);
  assert.equal(r.notes[0].strength, 'maybe');
});

test('a long shared gap in blinking stands out, an ordinary one does not', () => {
  const holdGap = (o) => steady(o).filter((b) => b < 5 || b > 12);
  const held = analyse([take('A', { blinks: holdGap(0) }), take('B', { blinks: holdGap(0.8) }), take('C', { blinks: holdGap(1.6) })]);
  const n = held.notes.find((x) => x.kind === 'held');
  assert.equal(n.text, '3 of 3 stopped blinking');
  assert.ok(n.out - n.in >= 6);
  assert.equal(n.strength, 'standsOut');
  const even = analyse([take('A', { blinks: steady(0) }), take('B', { blinks: steady(0.1) }), take('C', { blinks: steady(0.2) })]);
  assert.ok(even.notes.filter((x) => x.kind === 'held').every((x) => x.strength !== 'standsOut'));
});

test('a held blink is not claimed across a stretch nobody could read', () => {
  const b = (o) => steady(o).filter((x) => x < 5 || x > 12);
  const r = analyse([take('A', { blinks: b(0), drop: [[7, 9]] }), take('B', { blinks: b(0.8) }), take('C', { blinks: b(1.6) })]);
  assert.equal(r.notes.filter((x) => x.kind === 'held' && x.in < 7 && x.out > 9).length, 0);
});

test('a viewer with too few blinks is left out of blink notes and told so', () => {
  const r = analyse([take('A', { blinks: steady(0) }), take('B', { blinks: steady(0.7) }), take('C', { blinks: [2] })]);
  assert.equal(r.group.blinks.enough, false);
  assert.ok(r.caveats.some((c) => c.includes("Viewer C's blinks are left out: only 1 blink seen")));
});

test('independent random blinkers are rarely told they stand out', () => {
  // 40 made-up groups of four who have nothing to do with each other.
  let flagged = 0;
  const r = rng(5);
  for (let g = 0; g < 40; g++) {
    const takes = ['A', 'B', 'C', 'D'].map((id) => {
      const blinks = []; let t = -20;
      while ((t += 1 + r() * 4) < 20) blinks.push(t);
      return take(id, { blinks });
    });
    if (analyse(takes).notes.some((n) => n.strength === 'standsOut')) flagged++;
  }
  assert.ok(flagged <= 6, `${flagged} of 40 unrelated groups were flagged`);
});

test('shuffling keeps the number of blinks and the gaps between them', () => {
  const b = [1, 2.5, 6, 11];
  const s = shuffleBlinks(b, 20, rng(1));
  assert.equal(s.length, 4);
  const gaps = (x) => [x[0], ...x.slice(1).map((v, i) => v - x[i]), 20 - x[x.length - 1]].map((v) => v.toFixed(3)).sort();
  assert.deepEqual(gaps(s), gaps(b));
});

test('breathing needs enough trusted signal, then finds the small stretch', () => {
  const chest = (t) => (t > 8 && t < 15 ? 0.2 : 1) * Math.sin(2 * Math.PI * 0.28 * t);
  const v = analyse([take('A', { chest })]).viewers[0];
  assert.equal(v.breathing.enough, true);
  assert.equal(v.breathing.low.length, 1);
  assert.ok(v.breathing.low[0][0] > 7 && v.breathing.low[0][1] < 16);
  const short = analyse([take('B', { chest, duration: 8 })]).viewers[0];
  assert.equal(short.breathing.enough, false);
});

test('real and simulated viewers cannot be mixed', () => {
  assert.throws(() => analyse([take('A'), simulatedTake(0, 20)]), /cannot be mixed/);
});

test('viewers of different reels cannot be mixed', () => {
  assert.throws(() => analyse([take('A'), take('B', { duration: 12 })]), /different reels/);
});

test('the reel clock survives a stall', () => {
  const c = new ReelClock();
  assert.equal(c.toReel(1000), null);
  c.add(1000, 0); c.add(2000, 1); c.add(5000, 1.1); c.add(6000, 2.1);
  assert.equal(c.toReel(500), -0.5);
  near(c.toReel(1500), 0.5, 1e-9); near(c.toReel(3500), 1.05, 1e-9); near(c.toReel(6500), 2.6, 1e-9);
});

test('same takes, same answer', () => {
  const t = [0, 1, 2, 3].map((i) => simulatedTake(i, 20));
  assert.deepEqual(analyse(t).notes, analyse(t).notes);
});
