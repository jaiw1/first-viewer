// SDK Metrics message in, plain samples out. No camera, no Electron, so it can be tested with the SDK's own schema.
'use strict';

const HAPPY = 5; // ExpressionType.HAPPY

// Points in the 478-point MediaPipe face mesh that the SDK documents.
const NOSE = 1, LEFT_EDGE = 234, RIGHT_EDGE = 454, FOREHEAD = 10, CHIN = 152;

function toNumber(ts) {
  if (ts == null) return 0;
  if (typeof ts === 'number') return ts;
  return typeof ts.toNumber === 'function' ? ts.toNumber() : Number(ts);
}

// Where the nose sits between the edges of the face: about 0.5 when facing the camera.
// This is head direction. It is NOT eye gaze: the SDK does not report where the eyes look.
function headDirection(points) {
  if (!points || points.length < 468) return null;
  const width = points[RIGHT_EDGE].x - points[LEFT_EDGE].x;
  const height = points[CHIN].y - points[FOREHEAD].y;
  if (Math.abs(width) < 1 || Math.abs(height) < 1) return null;
  return {
    yaw: (points[NOSE].x - points[LEFT_EDGE].x) / width,
    pitch: (points[NOSE].y - points[FOREHEAD].y) / height,
    faceHeight: Math.abs(height),
  };
}

// How open the eyes are: the gap between the lids over the width of the eye, both eyes together.
// About 0.3 to 0.4 when open, under 0.1 when shut. Used to tell a long closing from a blink, and to find a blink the SDK did not flag.
const LIDS = [[159, 145], [158, 153], [160, 144], [386, 374], [385, 380], [387, 373]];
const EYES = [[33, 133], [362, 263]];
function eyeOpening(points) {
  if (!points || points.length < 468) return null;
  const mean = (pairs) => pairs.reduce((s, [a, b]) => s + Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y), 0) / pairs.length;
  const width = mean(EYES);
  return width < 1 ? null : mean(LIDS) / width;
}

// Returns [{ kind, us, ... }]. `us` is microseconds since 1970, as stamped by the SDK.
function normaliseMetrics(m) {
  const out = [];
  const face = m.face || {};
  for (const b of face.blinking || []) out.push({ kind: 'blink', us: toNumber(b.timestamp), on: !!b.detected, stable: !!b.stable });
  for (const b of face.talking || []) out.push({ kind: 'talk', us: toNumber(b.timestamp), on: !!b.detected, stable: !!b.stable });
  for (const e of face.expression || []) {
    const happy = (e.scores || []).find((s) => s.type === HAPPY);
    out.push({ kind: 'happy', us: toNumber(e.timestamp), value: happy ? happy.confidence : 0, stable: !!e.stable });
  }
  for (const l of face.landmarks || []) {
    const d = headDirection(l.value);
    if (d) out.push({ kind: 'turn', us: toNumber(l.timestamp), ...d, lids: eyeOpening(l.value), stable: !!l.stable });
  }
  const breathing = m.breathing || {};
  for (const c of breathing.upperTrace || []) out.push({ kind: 'chest', us: toNumber(c.timestamp), value: c.value, stable: !!c.stable });
  return out;
}

module.exports = { normaliseMetrics, headDirection, eyeOpening, toNumber };
