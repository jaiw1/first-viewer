// The edit-room timeline: film, sound, agreement, then one track group per viewer.
'use strict';

const C = require('./colours');
const { timecode, toFrame } = require('../analysis/exports');

const RULER = 26, FILM = 70, SOUND = 22, AGREE = 52, VIEWER = 66, GAP = 4;
const FONT = 'Bahnschrift, "DIN Alternate", sans-serif';
const BLINK_KINDS = new Set(['held', 'together']);

function layout(viewers) {
  let y = RULER;
  const film = y; y += FILM + GAP;
  const sound = y; y += SOUND + GAP;
  const agree = viewers.length > 1 ? y : null; if (agree !== null) y += AGREE + GAP;
  const rows = viewers.map((v) => { const top = y; y += VIEWER + GAP; return top; });
  return { film, sound, agree, rows, height: y };
}

class Timeline {
  constructor({ reel, result, takes, onSeek, onNote }) {
    Object.assign(this, { reel, result, takes, onSeek, onNote });
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'timeline';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Timeline of the reel with each viewer\'s reactions. The cut list above holds the same notes as text.');
    this.time = 0; this.note = null;
    this.lay = layout(result.viewers);
    this.canvas.style.height = `${this.lay.height}px`;
    const seek = (e) => {
      const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (e.type === 'pointerdown' && this.lay.agree !== null && y >= this.lay.agree && y < this.lay.agree + AGREE) {
        const hit = this.blocks.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        if (hit) { this.onNote(hit.note); return; }
      }
      this.onSeek(Math.min(reel.duration, Math.max(0, (x / r.width) * reel.duration)));
    };
    this.canvas.addEventListener('pointerdown', (e) => { this.canvas.setPointerCapture(e.pointerId); this.dragging = true; seek(e); });
    this.canvas.addEventListener('pointermove', (e) => { if (this.dragging) seek(e); });
    this.canvas.addEventListener('pointerup', () => { this.dragging = false; });
    this.resize = new ResizeObserver(() => { this.back = null; this.draw(); });
    this.resize.observe(this.canvas);
  }

  set(time, note) { this.time = time; if (note !== undefined) this.note = note; this.draw(); }

  draw() {
    const c = this.canvas, dpr = devicePixelRatio || 1, W = c.clientWidth, H = this.lay.height;
    if (!W) return;
    if (!this.back || this.backWidth !== W) this.drawBack(W, H, dpr);
    c.width = this.back.width; c.height = this.back.height;
    const g = c.getContext('2d');
    g.drawImage(this.back, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const x = (t) => (t / this.reel.duration) * W;
    if (this.note) {
      const a = x(this.note.in), b = Math.max(a + 3, x(this.note.out));
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, RULER, a, H); g.fillRect(b, RULER, W - b, H);
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(a, RULER - 1, b - a, H - RULER);
    }
    if (this.time === null) return;
    const p = Math.round(x(this.time));
    g.fillStyle = '#ff4b32'; g.fillRect(p - 0.75, 12, 1.5, H);
    g.beginPath(); g.moveTo(p - 7, 4); g.lineTo(p + 7, 4); g.lineTo(p + 7, 12); g.lineTo(p, 20); g.lineTo(p - 7, 12); g.fill();
  }

  drawBack(W, H, dpr) {
    const b = this.back = document.createElement('canvas');
    this.backWidth = W; b.width = Math.round(W * dpr); b.height = Math.round(H * dpr);
    const g = b.getContext('2d'); g.scale(dpr, dpr);
    const { reel, lay, result } = this, D = reel.duration, x = (t) => (t / D) * W;
    g.fillStyle = '#232322'; g.fillRect(0, 0, W, H);

    // Ruler
    const step = [0.5, 1, 2, 5, 10, 15, 30].find((s) => x(s) >= 84) || 30;
    g.font = `12px ${FONT}`; g.textBaseline = 'top';
    for (let t = 0; t < D; t += step / 5) {
      const major = Math.abs(t / step - Math.round(t / step)) < 1e-6, px = Math.round(x(t)) + 0.5;
      g.strokeStyle = major ? '#a8a8a4' : '#5c5c5a'; g.beginPath(); g.moveTo(px, major ? 8 : 18); g.lineTo(px, RULER); g.stroke();
      if (major && x(t) + 74 < W) { g.fillStyle = '#c9c9c5'; g.fillText(timecode(toFrame(t, reel.fps), reel.fps).slice(3), px + 5, 5); }
    }

    // Film: the reel's own frames
    const fw = Math.max(20, (reel.width / reel.height) * FILM);
    for (let px = 0; px < W; px += fw) {
      const i = Math.min(reel.strip.length - 1, Math.floor(((px + fw / 2) / W) * reel.strip.length));
      g.drawImage(reel.strip[Math.max(0, i)], px, lay.film, fw - 1, FILM);
    }

    // Sound
    g.fillStyle = '#3a3a39'; g.fillRect(0, lay.sound, W, SOUND);
    if (reel.peaks) {
      g.fillStyle = '#9d9d99'; const mid = lay.sound + SOUND / 2;
      for (let px = 0; px < W; px += 2) { const a = Math.max(0.5, reel.peaks[Math.floor((px / W) * reel.peaks.length)] * (SOUND / 2 - 2)); g.fillRect(px, mid - a, 1.3, a * 2); }
    } else { g.fillStyle = '#a8a8a4'; g.fillText('No sound in this reel', 10, lay.sound + 8); }

    // Agreement
    this.blocks = [];
    if (lay.agree !== null) {
      g.fillStyle = '#3a3a39'; g.fillRect(0, lay.agree, W, AGREE);
      const rowH = AGREE / 2 - 3;
      for (const n of result.notes) {
        const top = lay.agree + (BLINK_KINDS.has(n.kind) ? 2 : AGREE / 2 + 1);
        const w = Math.max(n.kind === 'together' ? 7 : 5, x(n.out) - x(n.in) - 1), px = n.kind === 'together' ? x(n.at) - w / 2 : x(n.in);
        const strong = n.strength === 'standsOut';
        g.fillStyle = C[n.kind]; g.strokeStyle = C[n.kind]; g.lineWidth = 1.5;
        if (strong) g.fillRect(px, top, w, rowH); else g.strokeRect(px + 0.75, top + 0.75, w - 1.5, rowH - 1.5);
        const full = `${n.count} of ${n.of} ${{ held: 'no blinks', smile: 'smiled', away: 'turned away', talk: 'talked', breathLow: 'small breaths', breathHigh: 'big breaths' }[n.kind] || ''}`;
        g.font = `600 13px ${FONT}`; g.fillStyle = strong ? '#161615' : C[n.kind];
        const text = g.measureText(full).width + 12 < w ? full : g.measureText(`${n.count}/${n.of}`).width + 8 < w ? `${n.count}/${n.of}` : '';
        if (text) { g.textBaseline = 'middle'; g.fillText(text, px + 6, top + rowH / 2 + 1); g.textBaseline = 'top'; }
        this.blocks.push({ x: px, y: top, w, h: rowH, note: n });
      }
    }

    result.viewers.forEach((v, i) => this.drawViewer(g, v, this.takes[i], lay.rows[i], x, W));
  }

  drawViewer(g, v, take, top, x, W) {
    g.fillStyle = '#4b4b49'; g.fillRect(0, top, W, VIEWER);
    const row = { blink: [top + 3, 13], smile: [top + 18, 22], act: [top + 42, 8], breath: [top + 52, 12] };
    g.fillStyle = '#414140'; for (const [y, h] of Object.values(row)) g.fillRect(0, y, W, h);

    g.fillStyle = C.blink; for (const b of v.blinks) g.fillRect(x(b) - 1.25, row.blink[0] + 1, 2.5, row.blink[1] - 2);

    // Smile score, filled only where it counted as a smile
    const [sy, sh] = row.smile, py = (val) => sy + sh - 1 - (Math.min(100, val) / 100) * (sh - 3);
    const pts = take.samples.happy.filter((s) => s.stable && s.t >= 0);
    g.fillStyle = C.smile;
    for (const [a, b] of v.smiles) {
      const seg = pts.filter((s) => s.t >= a && s.t <= b); if (!seg.length) continue;
      g.beginPath(); g.moveTo(x(seg[0].t), sy + sh); seg.forEach((s) => g.lineTo(x(s.t), py(s.value))); g.lineTo(x(seg[seg.length - 1].t), sy + sh); g.fill();
    }
    g.strokeStyle = C.smile; g.globalAlpha = 0.75; g.lineWidth = 1.2; this.line(g, pts, (s) => x(s.t), (s) => py(s.value)); g.globalAlpha = 1;

    g.fillStyle = C.away; for (const [a, b] of v.away) g.fillRect(x(a), row.act[0], Math.max(3, x(b) - x(a)), row.act[1]);
    g.fillStyle = C.talk; for (const [a, b] of v.talk) g.fillRect(x(a), row.act[0], Math.max(3, x(b) - x(a)), row.act[1]);

    const [by, bh] = row.breath;
    if (v.breathing && v.breathing.enough) {
      const ch = take.samples.chest.filter((s) => s.stable && s.t >= 0), m = Math.max(...ch.map((s) => Math.abs(s.value)), 1e-6);
      g.strokeStyle = C.breath; g.lineWidth = 1.4; this.line(g, ch, (s) => x(s.t), (s) => by + bh / 2 - (s.value / m) * (bh / 2 - 1.5));
      g.fillStyle = 'rgba(179,166,230,.28)'; [...v.breathing.low, ...v.breathing.high].forEach(([a, b]) => g.fillRect(x(a), by, x(b) - x(a), bh));
    } else {
      g.fillStyle = '#b9b9b5'; g.font = `12px ${FONT}`; g.textBaseline = 'middle';
      g.fillText(v.breathing ? 'Breathing: not enough the SDK was sure about' : 'Breathing: not asked for', 8, by + bh / 2 + 1); g.textBaseline = 'top';
    }

    for (const [a, b] of v.unread) {
      const px = x(a), w = x(b) - px; if (w < 1.5) continue;
      g.save(); g.beginPath(); g.rect(px, top, w, VIEWER); g.clip();
      g.fillStyle = '#2b2b2a'; g.fillRect(px, top, w, VIEWER);
      g.strokeStyle = '#6d6d6a'; g.lineWidth = 1; for (let k = -VIEWER; k < w; k += 8) { g.beginPath(); g.moveTo(px + k, top + VIEWER); g.lineTo(px + k + VIEWER, top); g.stroke(); }
      const label = w > 140 ? 'could not read this part' : w > 62 ? 'not read' : '';
      if (label) { g.font = `13px ${FONT}`; const tw = g.measureText(label).width; g.fillStyle = '#2b2b2a'; g.fillRect(px + (w - tw) / 2 - 6, top + VIEWER / 2 - 11, tw + 12, 22); g.fillStyle = '#e4e4e0'; g.textBaseline = 'middle'; g.fillText(label, px + (w - tw) / 2, top + VIEWER / 2 + 1); g.textBaseline = 'top'; }
      g.restore();
    }
  }

  line(g, pts, fx, fy) {
    g.beginPath(); let prev = null;
    for (const p of pts) { if (prev !== null && p.t - prev < 0.5) g.lineTo(fx(p), fy(p)); else g.moveTo(fx(p), fy(p)); prev = p.t; }
    g.stroke();
  }

  destroy() { this.resize.disconnect(); }
}

module.exports = { Timeline, layout, sizes: { RULER, FILM, SOUND, AGREE, VIEWER, GAP } };
