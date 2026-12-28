// SIMULATED reader, for working on the app without a key or a camera.
// It invents viewers. Its takes carry simulated: true, which the interface stamps on every screen and export,
// and the analysis refuses to mix them with real ones.
'use strict';

const { rng } = require('../analysis/group');

const FRAME = 1 / 30;

// What the invented people do during the sample reel, as shares of its length.
// 0.32 to 0.58 is the egg wobbling, 0.65 to 0.76 the bounce, 0.79 to 0.94 the shot that is too long.
function script(index, duration) {
  const r = rng(77 + index * 131);
  const at = (share) => share * duration;
  const j = (amount) => (r() - 0.5) * 2 * amount;
  const people = [
    { smile: [[0.665, 0.77]], away: [[0.835, 0.915]], talk: [], breath: [0.29, 0.6] },
    { smile: [[0.67, 0.75]], away: [[0.845, 0.93]], talk: [[0.7, 0.735]], breath: [0.3, 0.59] },
    { smile: [[0.655, 0.785], [0.945, 0.995]], away: [], talk: [], breath: null },
    { smile: [[0.68, 0.74]], away: [[0.825, 0.9]], talk: [], breath: [0.31, 0.61] },
    { smile: [[0.17, 0.2]], away: [[0.4, 0.46]], talk: [], breath: null },
  ];
  const p = people[index % people.length];
  const move = (list) => list.map(([a, b]) => [at(a) + j(0.12), at(b) + j(0.12)]);
  const blinks = [];
  let t = -60;
  while (t < duration) {
    t += 1.3 + r() * 3.2;
    const share = t / duration;
    if (index % 5 !== 4 && share > 0.31 && share < 0.59) continue; // nobody blinks while the egg wobbles
    blinks.push(t);
  }
  const shared = [at(0.598), at(0.79)];
  const kept = blinks.filter((b) => shared.every((s) => Math.abs(b - s) > 0.7));
  if (index % 5 !== 4) shared.forEach((s) => kept.push(s + j(0.13)));
  return {
    blinks: kept.sort((a, b) => a - b), smile: move(p.smile), away: move(p.away), talk: move(p.talk),
    breath: p.breath ? [at(p.breath[0]), at(p.breath[1])] : null,
    rate: 0.22 + r() * 0.08, face: 8 + r() * 12, noise: r,
    lost: index % 5 === 2 ? [at(0.21), at(0.25)] : null,
  };
}

const inside = (list, t) => list.some(([a, b]) => t >= a && t <= b);
const ease = (list, t, ramp) => Math.max(0, ...list.map(([a, b]) => Math.min(1, Math.max(0, (t - a) / ramp + 0.5), Math.max(0, (b - t) / ramp + 0.5))));

// The samples one invented viewer gives at reel time t (negative while settling).
function sampleAt(p, t, us, { breathing, settled }) {
  const n = () => p.noise() - 0.5;
  if (p.lost && t >= p.lost[0] && t <= p.lost[1]) return [];
  const away = ease(p.away, t, 0.3);
  const smile = ease(p.smile, t, 0.5);
  const out = [
    { kind: 'blink', us, on: p.blinks.some((b) => t >= b && t < b + 0.16), stable: true },
    { kind: 'talk', us, on: inside(p.talk, t), stable: true },
    { kind: 'happy', us, value: Math.min(100, Math.max(0, p.face + smile * 74 + n() * 7)), stable: true },
    { kind: 'turn', us, yaw: 0.5 + away * 0.27 + n() * 0.02, pitch: 0.55 + n() * 0.02, faceHeight: 260, stable: true },
  ];
  if (breathing) {
    const small = p.breath && t > p.breath[0] && t < p.breath[1] ? 0.3 : 1;
    out.push({ kind: 'chest', us, value: small * Math.sin(2 * Math.PI * p.rate * t) + n() * 0.08, stable: settled });
  }
  return out;
}

// Same shape as the real reader in smartspectra.js.
class SimulatedReader {
  constructor({ index, breathing, duration }) {
    this.simulated = true;
    this.index = index; this.breathing = breathing;
    this.person = script(index, duration);
    this.listeners = {};
    this.reelTime = null; // set by the interface once the reel has a clock
  }

  on(event, fn) { this.listeners[event] = fn; return this; }
  emit(event, ...args) { if (this.listeners[event]) this.listeners[event](...args); }

  async start() {
    this.began = Date.now();
    this.next = this.began;
    this.emit('status', { code: 10, hint: 'Simulated: camera settling' });
    this.emit('sample', { kind: 'status', us: this.began * 1000, code: 10 });
    this.timer = setInterval(() => this.tick(), 60);
  }

  tick() {
    const now = Date.now();
    if (!this.ok && now - this.began > 900) {
      this.ok = true;
      this.emit('status', { code: 0, hint: 'Simulated: good to go' });
      this.emit('sample', { kind: 'status', us: now * 1000, code: 0 });
    }
    for (; this.next <= now; this.next += FRAME * 1000) {
      const reel = this.reelTime ? this.reelTime(this.next) : null;
      // In the signal check there is no reel yet, so show a blink, a smile and a head turn on a loop.
      const t = reel === null ? null : reel;
      const samples = t === null ? this.demo((this.next - this.began) / 1000) : sampleAt(this.person, t, this.next * 1000, { breathing: this.breathing, settled: this.next - this.began > 30000 });
      samples.forEach((s) => this.emit('sample', s));
    }
  }

  demo(s) {
    const loop = s % 9;
    const p = { ...this.person, lost: null, breath: null, blinks: [1.2, 1.6, 4.4, 7.7], smile: [[2.4, 3.9]], away: [[5.4, 6.6]], talk: [[8, 8.6]] };
    return sampleAt(p, loop, (this.began + s * 1000) * 1000, { breathing: this.breathing, settled: false });
  }

  async stop() { clearInterval(this.timer); }
}

// A whole take at once, for tests and for filling the timeline quickly.
function simulatedTake(index, duration, { breathing = true, settleSeconds = 35 } = {}) {
  const { Recorder } = require('./recorder');
  const rec = new Recorder();
  const p = script(index, duration);
  const t0 = 1.8e12;
  rec.sample({ kind: 'status', us: (t0 - settleSeconds * 1000) * 1000, code: 0 });
  for (let t = -settleSeconds; t <= duration; t += FRAME) {
    if (t >= 0) rec.frameShown(t0 + t * 1000, t);
    sampleAt(p, t, (t0 + t * 1000) * 1000, { breathing, settled: t + settleSeconds > 30 }).forEach((s) => rec.sample(s));
  }
  return rec.finish({ id: `sim-${index + 1}`, name: `Sim ${'ABCDE'[index % 5]}`, simulated: true, breathing, reelDuration: duration, settleSeconds });
}

module.exports = { SimulatedReader, simulatedTake, script };
