// Maps the SDK's wall-clock timestamps onto the reel's own timeline.
// The interface logs (wall time, reel time) for frames as they reach the screen.
// Between two of those we interpolate, so a stall or a slow start does not shift the notes.
'use strict';

class ReelClock {
  constructor() { this.anchors = []; }

  add(wallMs, reelSeconds) {
    const last = this.anchors[this.anchors.length - 1];
    if (last && (wallMs <= last[0] || reelSeconds < last[1])) return;
    this.anchors.push([wallMs, reelSeconds]);
  }

  get started() { return this.anchors.length > 0; }

  // Before the reel starts the answer is negative: seconds of settling left.
  toReel(wallMs) {
    const a = this.anchors;
    if (!a.length) return null;
    if (wallMs <= a[0][0]) return a[0][1] + (wallMs - a[0][0]) / 1000;
    const last = a[a.length - 1];
    if (wallMs >= last[0]) return last[1] + (wallMs - last[0]) / 1000;
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a[mid][0] <= wallMs) lo = mid; else hi = mid; }
    const [w0, r0] = a[lo], [w1, r1] = a[hi];
    return r0 + ((wallMs - w0) / (w1 - w0)) * (r1 - r0);
  }
}

module.exports = { ReelClock };
