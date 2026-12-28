// The live chart: what the reader is saying right now, sliding left like a paper recorder.
'use strict';

const C = require('./colours');
const SECONDS = 8;
const ROWS = [['blink', 'Blinks'], ['happy', 'Smile'], ['turn', 'Head turn'], ['talk', 'Talking'], ['chest', 'Chest']];

class RecorderStrip {
  constructor({ breathing }) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'strip';
    this.rows = ROWS.filter(([k]) => k !== 'chest' || breathing);
    this.data = Object.fromEntries(this.rows.map(([k]) => [k, []]));
    this.yaw = []; this.latest = 0;
  }

  add(s) {
    if (!this.data[s.kind]) return;
    const t = s.us / 1e6;
    let v;
    if (s.kind === 'happy') v = s.value / 100;
    else if (s.kind === 'turn') {
      this.yaw.push(s.yaw); if (this.yaw.length > 600) this.yaw.shift();
      const mid = [...this.yaw].sort((a, b) => a - b)[this.yaw.length >> 1];
      v = Math.min(1, Math.abs(s.yaw - mid) / 0.32);
    } else if (s.kind === 'chest') v = s.value;
    else v = s.on ? 1 : 0;
    const list = this.data[s.kind];
    list.push({ t, v, stable: s.stable });
    this.latest = Math.max(this.latest, t);
    while (list.length && list[0].t < t - SECONDS - 1) list.shift();
  }

  // Thirty times a second is smooth enough, and this shares a thread with the camera pictures on their way to the SDK.
  start() {
    let last = 0;
    const loop = (now) => { if (now - last > 30) { last = now; this.draw(); } this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop); return this;
  }
  stop() { cancelAnimationFrame(this.raf); }

  draw() {
    const c = this.canvas, dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#1b1b1a'; g.fillRect(0, 0, W, H);
    const left = 92, h = H / this.rows.length, now = Date.now() / 1000;
    const x = (t) => W - 6 - ((now - t) / SECONDS) * (W - left - 6);
    g.strokeStyle = '#2f2f2e';
    for (let s = Math.ceil(now - SECONDS); s <= now; s++) { const px = Math.round(x(s)) + 0.5; if (px > left) { g.beginPath(); g.moveTo(px, 0); g.lineTo(px, H); g.stroke(); } }
    this.rows.forEach(([k, label], i) => {
      const top = i * h, base = top + h - 7, amp = h - 16, colour = C[{ blink: 'blink', happy: 'smile', turn: 'away', talk: 'talk', chest: 'breath' }[k]];
      const pts = this.data[k];
      g.save(); g.beginPath(); g.rect(left, top, W - left, h); g.clip();
      g.strokeStyle = colour; g.lineWidth = 2; g.beginPath();
      let lo = 0, hi = 1;
      if (k === 'chest' && pts.length) { lo = Math.min(...pts.map((p) => p.v)); hi = Math.max(...pts.map((p) => p.v)); if (hi - lo < 1e-6) hi = lo + 1; }
      let prev = null;
      for (const p of pts) {
        const px = x(p.t), py = base - ((p.v - lo) / (hi - lo)) * amp;
        if (prev && p.t - prev.t < 0.5) { if (k === 'blink' || k === 'talk') g.lineTo(px, prev.py); g.lineTo(px, py); } else g.moveTo(px, py);
        prev = { t: p.t, py };
      }
      g.stroke(); g.restore();
      g.fillStyle = '#d9d9d6'; g.font = '14px Bahnschrift, "DIN Alternate", sans-serif'; g.textBaseline = 'middle'; g.fillText(label, 14, top + h / 2);
      if (i) { g.strokeStyle = '#3a3a39'; g.beginPath(); g.moveTo(0, Math.round(top) + 0.5); g.lineTo(W, Math.round(top) + 0.5); g.stroke(); }
    });
  }
}

module.exports = { RecorderStrip };
