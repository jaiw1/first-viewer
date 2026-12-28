// Turns the analysis into an editor's cut list.
'use strict';

const S = require('./settings');

const KINDS = {
  smile:      { label: 'Smile',        did: 'smiled',                        hint: 'Something landed here. Protect it when you trim.' },
  away:       { label: 'Turned away',  did: 'turned away',                   hint: 'Watch this bit again. Is it too long, or is the frame too busy?' },
  held:       { label: 'Blinks held',  did: 'stopped blinking',              hint: 'They held on, or the camera missed blinks. Look before you cut.' },
  together:   { label: 'Blinked together', did: 'blinked together',          hint: 'Often a small natural pause. A cut could sit here.' },
  talk:       { label: 'Talking',      did: 'talked over this',              hint: 'Ask what they said.' },
  breathLow:  { label: 'Breath small', did: 'breathed much smaller than usual', hint: 'Chest movement dropped. Ask them about this part.' },
  breathHigh: { label: 'Breath big',   did: 'breathed much bigger than usual',  hint: 'Chest movement grew. Ask them about this part.' },
};

function strengthOf(note, groupSize) {
  if (groupSize < 3) return 'few';            // two people agreeing is a hint to go and look, nothing more
  return note.chance <= S.standsOut ? 'standsOut' : 'maybe';
}

function chanceText(note, groupSize) {
  if (note.chance === null) return 'What one person did, not what people do.';
  const n = Math.round(note.chance * S.shuffles);
  const did = n === 0 ? 'never did this' : `did this ${n === 1 ? 'once' : `${n} times`}`;
  const line = `Shuffled timing ${did} in ${S.shuffles.toLocaleString('en')} tries.`;
  return groupSize < 3 ? `A hint to go and look. ${line}` : line;
}

// Blinks overlap all the time. If shuffled blinks do it more often than not, it is not worth an editor's minute.
const mostlyLuck = (n) => (n.kind === 'held' || n.kind === 'together') && n.chance > S.mostlyLuck;

function buildNotes(viewers, group) {
  const notes = [];
  const usable = viewers.filter((v) => v.usable);
  if (usable.length === 1) {
    const v = usable[0];
    const single = (kind, list) => list.forEach(([a, b]) => notes.push({
      kind, in: a, out: b, at: (a + b) / 2, count: 1, of: 1, who: [v.id], chance: null, strength: 'one',
      text: `${v.name} ${KINDS[kind].did}`,
    }));
    single('smile', v.smiles); single('away', v.away); single('talk', v.talk);
    if (v.breathing) { single('breathLow', v.breathing.low); single('breathHigh', v.breathing.high); }
  } else {
    const add = (kind, list, size) => list.forEach((n) => notes.push({
      kind, ...n, size, strength: strengthOf(n, size), text: `${n.count} of ${n.of} ${KINDS[kind].did}`,
    }));
    const breathers = usable.filter((v) => v.breathing && v.breathing.enough).length;
    add('smile', group.smile, usable.filter((v) => !v.smileReason).length);
    add('away', group.away, usable.length);
    add('talk', group.talk, usable.length);
    add('breathLow', group.breathLow, breathers);
    add('breathHigh', group.breathHigh, breathers);
    add('held', group.blinks.held, group.blinks.usable.length);
    add('together', group.blinks.together, group.blinks.usable.length);
  }
  const kept = notes.filter((n) => !mostlyLuck(n)).sort((a, b) => a.in - b.in || a.out - b.out);
  return kept.map((n, i) => ({
    ...n, id: i + 1, label: KINDS[n.kind].label, hint: KINDS[n.kind].hint,
    evidence: chanceText(n, n.size),
  }));
}

// What the app refuses to say, and why. Shown next to the cut list.
function buildCaveats(viewers, group) {
  const out = [];
  const usable = viewers.filter((v) => v.usable);
  viewers.filter((v) => !v.usable).forEach((v) => out.push(`${v.name} is left out: ${v.reasons.join('; ')}.`));
  usable.filter((v) => !v.blinkUsable).forEach((v) => out.push(`${v.name}'s blinks are left out: ${v.blinkReason}.`));
  usable.filter((v) => v.smileReason).forEach((v) => out.push(`${v.name}'s smiles are left out: ${v.smileReason}.`));
  usable.filter((v) => v.breathing && !v.breathing.enough).forEach((v) => out.push(`${v.name}'s breathing is left out: under ${S.minBreathReadable} seconds the SDK was sure about.`));
  if (usable.length === 1) out.push('With one viewer there is no agreement to look for. Two more would help.');
  if (usable.length === 2) out.push('With two viewers, agreement is a hint. Nothing here is marked as standing out.');
  if (usable.length >= 2 && !group.blinks.enough) out.push(`Blink notes need ${S.minViewersForBlinks} viewers with readable blinks. You have ${group.blinks.usable.length}.`);
  const luck = [...group.blinks.held, ...group.blinks.together].filter((n) => n.chance > S.mostlyLuck).length;
  if (luck) out.push(`${luck} blink overlap${luck === 1 ? ' was' : 's were'} left off the list: shuffled blinks do the same more than half the time.`);
  if (!usable.length && viewers.length) out.push('Nobody could be read well enough to say anything.');
  return out;
}

module.exports = { buildNotes, buildCaveats, KINDS };
