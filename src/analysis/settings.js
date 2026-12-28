// Every threshold in one place, so they can be argued with.
'use strict';

module.exports = Object.freeze({
  // How long the viewer sits still before the reel. Breathing needs 30 s of data before the SDK trusts it.
  settleSeconds: 15,
  settleSecondsWithBreathing: 35,

  maxSampleGap: 0.5,        // a longer silence from the SDK is "could not read"
  minReadableShare: 0.6,    // below this share of the reel, the viewer is left out of the group

  blinkMaxClosed: 1.0,      // eyes shut longer than this is not counted as a blink
  eyesShut: 0.4,            // lids closer than this share of the viewer's own usual gap: the eyes are shut
  blinkMinSpacing: 0.12,
  lidDip: 0.6,              // lids closer than this share of the usual gap, for a moment: a blink, even if the SDK did not flag it
  lidOpen: 0.75,            // and open at least this far just before and just after, so looking down is not a blink
  lidEdge: 0.3,             // how soon before and after
  flagLead: 0.25,           // an SDK flag this close before a dip is the same blink
  minBlinksForGroup: 3,     // too few blinks to shuffle

  smileRise: 25,            // points above this viewer's own settled face, on the SDK's 0 to 100 score
  smileFloor: 50,
  smileRelease: 15,         // lets go this many points below the start line
  smileMin: 0.4,
  smileLineMax: 95,         // someone already grinning in the countdown leaves no room to see a smile start
  minSettledSamples: 30,

  turnDeviation: 0.16,      // nose position between the face edges, compared with the viewer's own middle
  awayMin: 0.4,
  turnLeadIn: 0.7,          // a lost face is "turned away" only if a head turn ended this close before it
  talkMin: 0.4,

  breathWindow: 4,
  breathLow: 0.5,           // chest movement under half of this viewer's usual
  breathHigh: 1.8,
  breathMin: 2,
  minBreathReadable: 15,

  bin: 0.1,
  agreeShare: 0.6,          // at least this share of readable viewers, and never fewer than two
  agreeMin: 0.3,
  blinkTogether: 0.4,       // the time bin used in Nakano et al. 2009
  holdMin: 2,
  minViewersForBlinks: 3,

  shuffles: 1000,
  standsOut: 0.05,
  mostlyLuck: 0.5,
  seed: 2009,
});
