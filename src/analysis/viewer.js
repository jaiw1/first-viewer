// One viewer: raw samples in, blinks / smiles / turned away / talking / breathing changes out.
// Everything is compared with that viewer's own settled face, never with an average person.
'use strict';

const iv = require('./intervals');
const S = require('./settings');

// SDK ValidationCode values (see README for the list).
const CODE = { ok: 0, noFace: 1, manyFaces: 2, tooDark: 5, tooBright: 6, noChest: 7, tuning: 10, notForward: 17 };
const FACE_BLOCKED = new Set([CODE.manyFaces, CODE.tooDark, CODE.tooBright, CODE.tuning]);

// Stretches in which stable samples keep arriving.
function readableFrom(samples, maxGap) {
  const out = [];
  let start = null, prev = null;
  for (const s of samples) {
    if (!s.stable) { if (start !== null) out.push([start, prev]); start = prev = null; continue; }
    if (start === null) start = s.t;
    else if (s.t - prev > maxGap) { out.push([start, prev]); start = s.t; }
    prev = s.t;
  }
  if (start !== null) out.push([start, prev]);
  return iv.normalise(out);
}

// The SDK sends its status with every picture. Each one holds until the next.
function statusIntervals(status, codes, end) {
  const out = [];
  status.forEach((s, i) => {
    if (codes.has(s.code)) out.push([s.t, i + 1 < status.length ? status[i + 1].t : end]);
  });
  return iv.normalise(out);
}

function trueRuns(samples, isOn, maxGap) {
  const out = [];
  let start = null, prev = null;
  for (const s of samples) {
    const on = s.stable && isOn(s);
    if (on && start !== null && s.t - prev > maxGap) { out.push([start, prev]); start = s.t; }
    else if (on && start === null) start = s.t;
    else if (!on && start !== null) { out.push([start, s.stable && s.t - prev <= maxGap ? s.t : prev]); start = null; }
    if (on) prev = s.t;
  }
  if (start !== null) out.push([start, prev]);
  return out;
}

// The gap between the lids, from the SDK's own face points, against this viewer's own usual gap.
function lidsOf(turnSamples) {
  const seen = turnSamples.filter((s) => s.stable && typeof s.lids === 'number');
  return { seen, usual: iv.median(seen.map((s) => s.lids)) };
}

// The SDK flags the moment the eyes close and the moment they open, and nothing in between. So someone who
// shuts their eyes for two seconds would be written down as two blinks. The lids themselves settle it.
function eyesShutFor({ seen, usual }, seconds) {
  return iv.longerThan(trueRuns(seen, (s) => s.lids < usual * S.eyesShut, S.maxSampleGap), seconds);
}

// The SDK does not flag a second blink that comes soon after another. The lids show it: they were open, they
// dropped for a moment, and they opened again.
function lidDips({ seen, usual }) {
  const open = (from, to) => seen.some((s) => s.t >= from && s.t <= to && s.lids >= usual * S.lidOpen);
  return trueRuns(seen, (s) => s.lids < usual * S.lidDip, S.maxSampleGap)
    .filter(([a, b]) => b - a <= S.blinkMaxClosed && open(a - S.lidEdge, a) && open(b, b + S.lidEdge));
}

function findBlinks(samples, readable, turnSamples) {
  const lids = lidsOf(turnSamples);
  const asleep = eyesShutFor(lids, S.blinkMaxClosed).map(([a, b]) => [a - 0.2, b + 0.2]);
  const flags = trueRuns(samples, (s) => s.on, S.maxSampleGap).filter(([a, b]) => b - a <= S.blinkMaxClosed).map(([a]) => a);
  const unflagged = lidDips(lids).filter(([a, b]) => !flags.some((f) => f >= a - S.flagLead && f <= b)).map(([a]) => a);
  const blinks = [];
  for (const t of [...flags, ...unflagged].sort((x, y) => x - y)) {
    if (!iv.contains(readable, t) || iv.contains(asleep, t)) continue;
    if (blinks.length && t - blinks[blinks.length - 1] < S.blinkMinSpacing) continue;
    blinks.push(t);
  }
  return blinks;
}

function findSmiles(samples) {
  const before = samples.filter((s) => s.stable && s.t < 0);
  const settled = iv.median(before.map((s) => s.value)) ?? 0;
  const on = Math.max(S.smileFloor, settled + S.smileRise);
  const off = on - S.smileRelease;
  const reason = before.length < S.minSettledSamples ? 'their face could not be read during the countdown, so there is nothing to compare with'
    : on > S.smileLineMax ? 'they were already smiling in the countdown' : null;
  if (reason) return { settled, on, reason, intervals: [] };
  let smiling = false;
  const runs = trueRuns(samples, (s) => {
    smiling = smiling ? s.value >= off : s.value >= on;
    return smiling;
  }, S.maxSampleGap);
  return { settled, on, reason, intervals: iv.longerThan(iv.normalise(runs, 0.3), S.smileMin) };
}

function findTurns(samples) {
  const settled = samples.filter((s) => s.stable && s.t < 0);
  const from = settled.length >= S.minSettledSamples ? settled : samples.filter((s) => s.stable);
  const yaw0 = iv.median(from.map((s) => s.yaw)), pitch0 = iv.median(from.map((s) => s.pitch));
  if (yaw0 === null) return [];
  const runs = trueRuns(samples, (s) => Math.max(Math.abs(s.yaw - yaw0), Math.abs(s.pitch - pitch0)) >= S.turnDeviation, S.maxSampleGap);
  return iv.normalise(runs, 0.2);
}

// Size of chest movement in a sliding window, against this viewer's own median.
function findBreathing(samples, talk, reelDuration) {
  const stable = samples.filter((s) => s.stable && !iv.contains(talk, s.t));
  const readable = iv.subtract(readableFrom(samples, S.maxSampleGap), talk);
  if (iv.total(readable) < S.minBreathReadable) return { readable: [], low: [], high: [], envelope: [], enough: false };
  const env = [];
  const half = S.breathWindow / 2;
  let lo = 0, hi = 0;
  for (let t = stable[0].t; t <= stable[stable.length - 1].t; t += 0.25) {
    while (lo < stable.length && stable[lo].t < t - half) lo++;
    while (hi < stable.length && stable[hi].t <= t + half) hi++;
    const win = stable.slice(lo, hi);
    if (!iv.contains(readable, t) || win.length < 20) continue;
    const mean = win.reduce((s, x) => s + x.value, 0) / win.length;
    env.push({ t, size: Math.sqrt(win.reduce((s, x) => s + (x.value - mean) ** 2, 0) / win.length), stable: true });
  }
  const usual = iv.median(env.map((e) => e.size));
  if (!usual) return { readable, low: [], high: [], envelope: [], enough: false };
  const envelope = env.map((e) => ({ ...e, ratio: e.size / usual }));
  const pick = (f) => iv.longerThan(iv.clip(trueRuns(envelope, f, 0.6), 0, reelDuration), S.breathMin);
  return {
    readable: iv.clip(readable, 0, reelDuration), enough: true, envelope,
    low: pick((e) => e.ratio < S.breathLow), high: pick((e) => e.ratio > S.breathHigh),
  };
}

function analyseViewer(take) {
  const end = take.reelDuration;
  const { blink, happy, talk, turn, chest, status } = take.samples;

  const gone = statusIntervals(status, new Set([CODE.noFace]), end);
  const notForward = statusIntervals(status, new Set([CODE.notForward]), end);
  const blocked = statusIntervals(status, FACE_BLOCKED, end);

  const tracked = iv.subtract(readableFrom(blink, S.maxSampleGap), iv.union(gone, notForward, blocked));
  const turns = iv.subtract(iv.union(findTurns(turn), notForward), blocked);
  const turned = iv.longerThan(turns, S.awayMin);
  // The camera can lose a face for many reasons (light, a hand, someone leaning). It only counts as
  // turning away when a head turn led into it. Any other lost face is "could not read".
  const left = iv.longerThan(gone, S.awayMin).filter(([a]) => turns.some(([x, y]) => x < a && y >= a - S.turnLeadIn));
  const away = iv.clip(iv.normalise([...turned, ...left], S.maxSampleGap), 0, end);
  // While the head is turned the blink and expression reads are not trusted.
  const face = iv.subtract(tracked, turned);

  const allBlinks = findBlinks(blink, face, turn);
  const blinks = allBlinks.filter((t) => t >= 0 && t <= end);
  const faceReel = iv.clip(face, 0, end);
  const faceSeconds = iv.total(face);
  const smile = findSmiles(happy);
  const talking = iv.longerThan(iv.normalise(trueRuns(talk, (s) => s.on, S.maxSampleGap), 0.3), S.talkMin);
  const breathing = take.breathing ? findBreathing(chest, talking, end) : null;

  const readableShare = end ? iv.total(faceReel) / end : 0;
  const awayReadable = iv.union(faceReel, away);
  const reasons = [];
  if (iv.total(awayReadable) / end < S.minReadableShare) reasons.push('the camera lost the face for too much of the reel');
  const usable = reasons.length === 0;
  const blinkUsable = usable && readableShare >= S.minReadableShare && blinks.length >= S.minBlinksForGroup;

  return {
    id: take.id, name: take.name, simulated: !!take.simulated, duration: end,
    usable, reasons, blinkUsable,
    blinkReason: !usable || blinkUsable ? null
      : blinks.length < S.minBlinksForGroup ? `only ${blinks.length} blink${blinks.length === 1 ? '' : 's'} seen, too few to compare`
        : 'the face was readable for too little of the reel',
    readableShare,
    face: faceReel, awayReadable,
    unread: iv.subtract([[0, end]], awayReadable),
    blinks,
    blinksPerMinute: faceSeconds >= 20 ? (allBlinks.length / faceSeconds) * 60 : null,
    smiles: iv.clip(smile.intervals, 0, end), smileLine: smile.on, smileSettled: smile.settled, smileReason: smile.reason,
    away, turned: iv.clip(turned, 0, end), left: iv.clip(left, 0, end),
    talk: iv.clip(talking, 0, end),
    breathing,
  };
}

module.exports = { analyseViewer, CODE };
