'use strict';

const { analyseViewer, CODE } = require('./viewer');
const { analyseGroup } = require('./group');
const { buildNotes, buildCaveats, KINDS } = require('./notes');
const { ReelClock } = require('./clock');
const settings = require('./settings');

function analyse(takes) {
  if (!takes.length) return { viewers: [], group: null, notes: [], caveats: [], simulated: false };
  const sim = takes.filter((t) => t.simulated).length;
  if (sim && sim !== takes.length) throw new Error('Simulated and real viewers cannot be mixed.');
  const duration = takes[0].reelDuration;
  if (takes.some((t) => Math.abs(t.reelDuration - duration) > 0.25)) throw new Error('These viewers watched different reels.');
  const viewers = takes.map(analyseViewer);
  const group = analyseGroup(viewers, duration);
  return { viewers, group, notes: buildNotes(viewers, group), caveats: buildCaveats(viewers, group), simulated: sim > 0 };
}

module.exports = { analyse, analyseViewer, analyseGroup, ReelClock, KINDS, CODE, settings };
