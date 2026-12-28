// Small helpers for lists of [start, end] intervals in reel seconds. Pure functions.
'use strict';

const EPS = 1e-9;

function normalise(list, mergeGap = 0) {
  const sorted = list.filter(([a, b]) => b > a + EPS).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + mergeGap + EPS) last[1] = Math.max(last[1], iv[1]);
    else out.push(iv);
  }
  return out;
}

function union(...lists) { return normalise([].concat(...lists)); }

function subtract(list, holes) {
  let cur = normalise(list);
  for (const [ha, hb] of normalise(holes)) {
    const next = [];
    for (const [a, b] of cur) {
      if (hb <= a || ha >= b) { next.push([a, b]); continue; }
      if (ha > a) next.push([a, ha]);
      if (hb < b) next.push([hb, b]);
    }
    cur = next;
  }
  return cur.filter(([a, b]) => b > a + EPS);
}

function clip(list, from, to) {
  return normalise(list.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]));
}

function total(list) { return list.reduce((s, [a, b]) => s + (b - a), 0); }
function contains(list, t) { return list.some(([a, b]) => t >= a - EPS && t <= b + EPS); }
function longerThan(list, min) { return list.filter(([a, b]) => b - a >= min - EPS); }

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

module.exports = { normalise, union, subtract, clip, total, contains, longerThan, median };
