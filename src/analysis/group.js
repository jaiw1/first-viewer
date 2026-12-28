// Several viewers: where did they do the same thing, and would shuffled people have done that too?
'use strict';

const iv = require('./intervals');
const S = require('./settings');

// Small seeded generator, so the same viewing always gives the same answer.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function needed(readable) { return Math.max(2, Math.ceil(S.agreeShare * readable)); }

function toBins(intervals, bins) {
  const out = new Uint8Array(bins);
  for (const [a, b] of intervals) {
    for (let i = Math.max(0, Math.round(a / S.bin)); i < Math.min(bins, Math.round(b / S.bin)); i++) out[i] = 1;
  }
  return out;
}

// Longest run of bins with at least k viewers active, for every k at once.
function longestRuns(tracks, shifts, bins) {
  const n = tracks.length;
  const best = new Float64Array(n + 1), run = new Float64Array(n + 1);
  for (let i = 0; i < bins; i++) {
    let c = 0;
    for (let v = 0; v < n; v++) c += tracks[v][(i + shifts[v]) % bins];
    for (let k = 1; k <= n; k++) {
      run[k] = c >= k ? run[k] + 1 : 0;
      if (run[k] > best[k]) best[k] = run[k];
    }
  }
  return best;
}

// Agreement on things that last (smiles, turning away, talking, breathing changes).
function agreeOnIntervals(viewers, pick, pickReadable, duration) {
  if (viewers.length < 2) return [];
  const bins = Math.max(1, Math.round(duration / S.bin));
  const tracks = viewers.map((v) => toBins(pick(v), bins));
  const readable = viewers.map((v) => toBins(pickReadable(v), bins));
  const found = [];
  let cur = null;
  for (let i = 0; i <= bins; i++) {
    let c = 0, r = 0; const who = [];
    if (i < bins) viewers.forEach((v, j) => {
      if (readable[j][i]) r++;
      if (tracks[j][i]) { c++; who.push(v.id); }
    });
    const on = i < bins && r >= 2 && c >= needed(r);
    if (on) {
      if (!cur) cur = { from: i, count: 0, of: 0, who: new Set() };
      if (c > cur.count) { cur.count = c; cur.of = r; cur.peak = i; }
      who.forEach((w) => cur.who.add(w));
    } else if (cur) {
      if ((i - cur.from) * S.bin >= S.agreeMin - 1e-9) found.push({ ...cur, to: i });
      cur = null;
    }
  }
  if (!found.length) return [];

  // Chance check: slide each viewer's whole track by a random amount and see how often
  // as many viewers still overlap for as long.
  const rand = rng(S.seed);
  const runs = [];
  for (let s = 0; s < S.shuffles; s++) runs.push(longestRuns(tracks, tracks.map(() => Math.floor(rand() * bins)), bins));
  return found.map((f) => {
    const real = longestRunIn(tracks, f, bins);
    return {
      in: f.from * S.bin, out: f.to * S.bin, at: (f.peak + 0.5) * S.bin,
      count: f.count, of: f.of, who: [...f.who],
      chance: runs.filter((r) => r[f.count] >= real).length / S.shuffles,
    };
  });
}

function longestRunIn(tracks, f, bins) {
  let best = 0, run = 0;
  for (let i = f.from; i < Math.min(bins, f.to); i++) {
    let c = 0;
    for (const t of tracks) c += t[i];
    run = c >= f.count ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function shuffleBlinks(blinks, duration, rand) {
  const gaps = [];
  let prev = 0;
  for (const b of blinks) { gaps.push(b - prev); prev = b; }
  gaps.push(duration - prev);
  for (let i = gaps.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [gaps[i], gaps[j]] = [gaps[j], gaps[i]];
  }
  const out = [];
  let t = 0;
  for (let i = 0; i < gaps.length - 1; i++) { t += gaps[i]; out.push(t); }
  return out;
}

function mergeBlinks(tracks) {
  return tracks.flatMap((bs, who) => bs.map((t) => ({ t, who }))).sort((a, b) => a.t - b.t);
}

// Moments where different viewers blink within one short window.
function clusters(tracks, min) {
  const all = mergeBlinks(tracks);
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const who = new Set();
    let j = i;
    while (j < all.length && all[j].t - all[i].t <= S.blinkTogether) who.add(all[j++].who);
    if (who.size >= min) out.push({ in: all[i].t, out: all[j - 1].t, who, count: who.size });
  }
  // Keep the fullest of any that overlap.
  out.sort((a, b) => b.count - a.count || (a.out - a.in) - (b.out - b.in));
  const kept = [];
  for (const c of out) if (!kept.some((k) => c.in <= k.out + S.blinkTogether && c.out >= k.in - S.blinkTogether)) kept.push(c);
  return kept.sort((a, b) => a.in - b.in);
}

function maxCluster(tracks) {
  const all = mergeBlinks(tracks);
  let best = 0;
  for (let i = 0; i < all.length; i++) {
    const who = new Set();
    for (let j = i; j < all.length && all[j].t - all[i].t <= S.blinkTogether; j++) who.add(all[j].who);
    best = Math.max(best, who.size);
  }
  return best;
}

function quietStretches(tracks, duration) {
  const times = [0, ...mergeBlinks(tracks).map((b) => b.t), duration];
  const out = [];
  for (let i = 1; i < times.length; i++) if (times[i] - times[i - 1] > 0) out.push([times[i - 1], times[i]]);
  return out;
}

function agreeOnBlinks(viewers, duration) {
  const usable = viewers.filter((v) => v.blinkUsable);
  const result = { usable: usable.map((v) => v.id), together: [], held: [], enough: usable.length >= S.minViewersForBlinks };
  if (!result.enough) return result;

  const tracks = usable.map((v) => v.blinks);
  const together = clusters(tracks, needed(usable.length));
  // A held blink only counts where every one of these viewers could be read the whole time.
  const held = quietStretches(tracks, duration).filter(([a, b]) => b - a >= S.holdMin
    && usable.every((v) => v.face.some(([x, y]) => x <= a + S.bin && y >= b - S.bin)));

  const rand = rng(S.seed);
  const maxes = [], longest = [];
  for (let s = 0; s < S.shuffles; s++) {
    const shuffled = tracks.map((b) => shuffleBlinks(b, duration, rand));
    maxes.push(maxCluster(shuffled));
    longest.push(Math.max(...quietStretches(shuffled, duration).map(([a, b]) => b - a)));
  }
  result.together = together.map((c) => ({
    in: c.in, out: c.out, at: (c.in + c.out) / 2, count: c.count,
    of: usable.filter((v, i) => c.who.has(i) || iv.contains(v.face, (c.in + c.out) / 2)).length, // readable right then
    who: [...c.who].map((i) => usable[i].id),
    chance: maxes.filter((m) => m >= c.count).length / S.shuffles,
  }));
  result.held = held.map(([a, b]) => ({
    in: a, out: b, at: (a + b) / 2, count: usable.length, of: usable.length, who: usable.map((v) => v.id),
    chance: longest.filter((l) => l >= b - a - 1e-9).length / S.shuffles,
  }));
  return result;
}

function analyseGroup(viewers, duration) {
  const usable = viewers.filter((v) => v.usable);
  const breathers = usable.filter((v) => v.breathing && v.breathing.enough);
  return {
    viewers: viewers.length, usable: usable.map((v) => v.id),
    smile: agreeOnIntervals(usable.filter((v) => !v.smileReason), (v) => v.smiles, (v) => v.face, duration),
    away: agreeOnIntervals(usable, (v) => v.away, (v) => v.awayReadable, duration),
    talk: agreeOnIntervals(usable, (v) => v.talk, (v) => v.face, duration),
    breathLow: agreeOnIntervals(breathers, (v) => v.breathing.low, (v) => v.breathing.readable, duration),
    breathHigh: agreeOnIntervals(breathers, (v) => v.breathing.high, (v) => v.breathing.readable, duration),
    blinks: agreeOnBlinks(usable, duration),
  };
}

module.exports = { analyseGroup, agreeOnIntervals, agreeOnBlinks, shuffleBlinks, clusters, rng, needed };
