// Collects samples during one viewing and turns them into a "take" on the reel's timeline.
'use strict';

const { ReelClock } = require('../analysis/clock');

const KINDS = ['blink', 'happy', 'talk', 'turn', 'chest', 'status'];

class Recorder {
  constructor() { this.clock = new ReelClock(); this.raw = []; }

  sample(s) { if (KINDS.includes(s.kind)) this.raw.push(s); }
  frameShown(wallMs, reelSeconds) { this.clock.add(wallMs, reelSeconds); }

  finish({ id, name, simulated, breathing, reelDuration, settleSeconds }) {
    const samples = Object.fromEntries(KINDS.map((k) => [k, []]));
    const round = (x) => Math.round(x * 1000) / 1000;
    let lastStatusBefore = null;
    for (const { kind, us, ...rest } of this.raw) {
      const t = this.clock.toReel(us / 1000);
      if (t === null) continue;
      if (kind === 'status' && t < -settleSeconds) { lastStatusBefore = { t: -settleSeconds, ...rest }; continue; }
      if (t < -settleSeconds || t > reelDuration + 0.05) continue;
      delete rest.faceHeight; delete rest.hint;
      for (const k of Object.keys(rest)) if (typeof rest[k] === 'number') rest[k] = round(rest[k]);
      samples[kind].push({ t: round(Math.min(t, reelDuration)), ...rest });
    }
    if (lastStatusBefore) { delete lastStatusBefore.hint; samples.status.unshift(lastStatusBefore); }
    for (const k of KINDS) samples[k].sort((a, b) => a.t - b.t);
    return { version: 1, id, name, simulated: !!simulated, breathing: !!breathing, reelDuration, settleSeconds, samples };
  }
}

module.exports = { Recorder };
