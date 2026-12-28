'use strict';

const { h, deleteButton, clock } = require('./dom');
const { openReel } = require('./reel');
const { RecorderStrip } = require('./recorder-strip');
const { editRoom, gutter } = require('./edit-room');
const { Timeline } = require('./timeline');
const { Recorder } = require('../adapter/recorder');
const { SimulatedReader, simulatedTake } = require('../adapter/simulated');
const { analyse, KINDS } = require('../analysis');
const settings = require('../analysis/settings');

const api = window.firstViewer;
const root = document.getElementById('app');
const MAX_VIEWERS = 5;
const state = { info: null, reel: null, takes: [], folder: null, error: null, busy: null };
let leave = null; // cleanup for the screen being shown

function show(el, onLeave) {
  if (leave) leave();
  root.querySelectorAll('video').forEach((v) => v.pause()); // a removed video would keep playing
  leave = onLeave || null;
  root.replaceChildren(el);
  window.scrollTo(0, 0);
}

const newId = () => (state.info.simulated ? 'sim-' : 'v-') + Math.random().toString(36).slice(2, 8);
function nextLetter() {
  const used = new Set(state.takes.map((t) => t.name));
  const l = 'ABCDEFGHIJ'.split('').find((x) => ![...used].some((u) => u.endsWith(` ${x}`))) || String(state.takes.length + 1);
  return `${state.info.simulated ? 'Sim' : 'Viewer'} ${l}`;
}

const stillThere = (left) => (left.length ? `This file could not be deleted, so please delete it yourself: ${left.join(', ')}` : null);

async function deleteTake(id) {
  const left = stillThere(await api.deleteTake(id));
  state.takes = state.takes.filter((t) => t.id !== id);
  state.error = left;
}

// Saves into the open folder, if there is one.
async function keepTake(take) {
  try { return stillThere(await api.saveTake(take)); } catch (e) { return `${take.name}'s viewing was not saved to the folder. It is still in memory. (${e.message.replace(/^Error invoking.*?Error: /, '')})`; }
}

// ---------- the slate ----------

function sticks() { return h('div.sticks', { 'aria-hidden': 'true' }, h('div.stick.top'), h('div.stick.bottom')); }

async function loadReel(getter) {
  state.error = null; state.busy = 'Reading the reel...'; slate();
  try {
    const file = await getter();
    if (file) {
      const reel = await openReel(file);
      if (state.takes.length && Math.abs(state.takes[0].reelDuration - reel.duration) > 0.25) {
        state.error = 'That reel is a different length from the one your viewers saw. Delete those viewings first, or open the same cut.';
      } else { state.reel = reel; state.clap = true; }
    }
  } catch (e) { state.error = e.message.replace(/^Error invoking.*?Error: /, ''); }
  state.busy = null; slate();
}

function field(label, value, cls = '') { return h(`div.field${cls}`, h('span.label', label), h('span.chalk', value)); }

function slate() {
  const { reel, takes, info } = state;
  const blocked = !info.simulated && (info.nativeError || !info.hasKey);
  const canSeat = reel && !blocked && takes.length < MAX_VIEWERS;

  const viewers = takes.map((t, i) => h('li', h('span.take', `Take ${i + 1}`), h('span.chalk', t.name), deleteButton('Delete', async () => { await deleteTake(t.id); slate(); })));
  if (takes.length < MAX_VIEWERS) viewers.push(h('li.empty', h('span.take', `Take ${takes.length + 1}`), h('span', takes.length ? 'Seat someone else, or stop here' : 'Nobody has watched yet')));

  const notice = blocked ? h('div.notice',
    h('strong', info.nativeError ? 'The SmartSpectra SDK did not load.' : 'No Presage key yet, so the camera reader cannot start.'),
    h('p', info.nativeError ? info.nativeError : 'Get a free key, put it in a file called presage.key next to package.json, and start the app again. README.md has the steps.'),
    h('div.row', h('button', { type: 'button', onclick: () => api.openLink('key') }, 'Get a key'),
      h('button', { type: 'button', onclick: () => api.restartSimulated() }, 'Look around with simulated viewers'))) : null;

  const el = h('section.slate-screen',
    h(`div.board${state.clap ? '.clap' : ''}`, sticks(),
      h('div.face',
        h('div.fields',
          field('Production', 'First Viewer'),
          field('Reel', reel ? reel.name : 'none open', '.wide'),
          field('Length', reel ? clock(reel.duration) : '--'),
          field('Frame', reel ? `${reel.width} x ${reel.height}` : '--'),
          field('Rate', reel ? `${reel.fps} fps` : '--')),
        h('ol.takes', viewers))),
    h('div.side',
      h('div.gate', reel ? h('video', { src: reel.url, muted: true, loop: true, autoplay: true, playsInline: true }) : h('p', state.busy || 'Open the reel you are about to post.')),
      h('div.stack',
        h('button', { type: 'button', disabled: !!state.busy, onclick: () => loadReel(api.pickReel) }, reel ? 'Open a different reel' : 'Open a reel'),
        reel ? null : h('button.quiet', { type: 'button', disabled: !!state.busy, onclick: () => loadReel(api.sampleReel) }, 'Use the sample, "The Egg"'))),
    h('div.foot',
      state.error ? h('p.error', { role: 'alert' }, state.error) : null,
      notice,
      blocked ? null : h('p.lede', 'Play your reel to one to five people who say yes. First Viewer reads their faces while they watch and gives you a cut list.'),
      h('div.row',
        h('button.primary', { type: 'button', disabled: !canSeat, onclick: consent }, takes.length ? 'Seat the next viewer' : 'Seat the first viewer'),
        h('button', { type: 'button', disabled: !(reel && takes.length), onclick: openEditRoom }, 'Open the edit room'),
        info.simulated && reel && takes.length < 4 ? h('button', { type: 'button', onclick: () => {
          for (let i = takes.length; i < 4; i++) state.takes.push({ ...simulatedTake(i, reel.duration), id: newId(), name: nextLetter() });
          slate();
        } }, 'Fill with four simulated viewers') : null,
        h('button.quiet', { type: 'button', onclick: pickFolder }, state.folder ? `Keeping viewings in ${state.folder}` : 'Keep viewings in a folder')),
      h('p.small', state.folder ? 'Each viewing is one JSON file of numbers. Deleting a viewer deletes the file. Changing the folder moves the files.' : 'Viewings are in memory only and are gone when you close the app.')));
  state.clap = false;
  show(el);
}

async function pickFolder() {
  const r = await api.pickFolder();
  if (!r) return;
  state.folder = r.folder;
  const have = new Set(state.takes.map((t) => t.id));
  const length = state.reel ? state.reel.duration : state.takes[0]?.reelDuration ?? r.takes[0]?.reelDuration;
  const fits = r.takes.filter((t) => !have.has(t.id) && Math.abs(t.reelDuration - length) < 0.25);
  state.takes = [...state.takes, ...fits].slice(0, MAX_VIEWERS);
  const trouble = [];
  for (const t of state.takes) trouble.push(await keepTake(t));
  state.error = trouble.filter(Boolean).join(' ') || null;
  slate();
}

// ---------- the release form ----------

function consent() {
  const name = h('input', { type: 'text', id: 'who', maxLength: 24, placeholder: nextLetter(), autocomplete: 'off' });
  const yes = h('input', { type: 'checkbox', id: 'yes' });
  const breath = h('input', { type: 'checkbox', id: 'breath' });
  const go = h('button.primary', { type: 'button', disabled: true, onclick: () => begin({ name: name.value.trim() || nextLetter(), breathing: breath.checked }) },
    state.info.simulated ? 'Agree and start the simulated viewer' : 'Agree and turn the camera on');
  yes.addEventListener('change', () => { go.disabled = !yes.checked; });

  show(h('section.release',
    h('div.sheet',
      h('h1', 'Viewer release'),
      h('p.big', `You are about to watch a ${Math.round(state.reel.duration)} second video. The camera will read your face during a short check, a ${settings.settleSeconds} second countdown and the video. Please read this before you say yes.`),
      h('div.cols',
        h('div',
          h('h2', 'What it reads'),
          h('ul', h('li', 'When you blink, and how open your eyes are'), h('li', 'When you smile, as a score from 0 to 100'), h('li', 'Which way your head points. Not where your eyes look.'), h('li', 'When you are talking. It does not listen: there is no microphone.')),
          h('h2', 'What it does not do'),
          h('ul', h('li', 'It does not record or save video of you.'), h('li', 'It does not judge your health, your honesty or who you are.')),
          h('h2', 'You are in charge'),
          h('ul', h('li', 'Press Esc at any time. The camera stops and the viewing is deleted.'), h('li', 'Afterwards you see what was read, and choose to keep or delete it.'), h('li', 'Saying no is fine.'))),
        h('div',
          h('h2', 'Where it goes'),
          h('ul',
            h('li', 'What is kept: numbers only, about 25 times a second from the countdown on. Blinks, how open your eyes are, a smile score, which way your head points, whether your mouth is talking, and the name you type. No pictures.'),
            h('li', state.folder ? 'They are saved in a folder on this computer until the editor deletes them.' : 'They are held in memory and go when the app closes, unless the editor saves them in a folder on this computer.'),
            h('li', 'The editor may export a list of notes for the edit and share it. It gives counts, not names, unless you are the only viewer.'),
            h('li', 'The Presage SmartSpectra SDK reads your face on this computer. Presage, in the US, gets no picture of you. It gets a record that a session ran: this computer\'s IP address and scrambled device ID, the time, and how many readings were made. It keeps usage records for up to a year, and device records until up to 60 days after the editor closes their Presage account. Its security records can be kept for up to seven years. ', h('button.link', { type: 'button', onclick: () => api.openLink('privacy') }, 'Presage\'s privacy policy'))))),
      h('div.sign',
        h('label.tick', yes, h('span', 'I am 18 or over, and I agree to my face being read from now until the video ends.')),
        h('label.tick', breath, h('span', h('strong', 'Optional: '), 'also read my breathing from my chest movement. This takes about 20 seconds more, and Presage\'s SDK sends my breathing rate, as numbers, to Presage and to the AI company Anthropic. Presage keeps them until up to 60 days after the editor closes their Presage account. It may also use information that no longer points to me to improve its models, and keep that with no time limit.')),
        h('label.name', { for: 'who' }, 'Name or initials on the timeline (optional)', name)),
      h('div.row', go, h('button', { type: 'button', onclick: slate }, 'No thanks'))),
  ));
}

// ---------- camera on: signal check, leader, reel ----------

const HINTS = {
  0: 'Good. Stay like this.',
  11: 'Pictures are arriving slowly. Close other programs, add light.',
};
const LIGHT = new Set([5, 6, 10]), DISTANCE = new Set([4, 13, 14]), PLACE = new Set([3, 15, 16, 17]);

async function begin({ name, breathing }) {
  const { info, reel } = state;
  const session = { name, breathing, over: false, startedAt: Date.now(), live: false };
  const recorder = new Recorder();
  const strip = new RecorderStrip({ breathing });
  const preview = h('video.preview', { muted: true, playsInline: true, autoplay: true });
  let reader = null;

  const finishCamera = async () => {
    if (session.over) return;
    session.over = true;
    window.removeEventListener('keydown', onKey);
    strip.stop();
    try { if (reader) await reader.stop(); } catch (e) { console.error(e); }
    preview.srcObject = null;
    await api.consentEnd();
  };
  const abandon = async (message) => { await finishCamera(); state.error = message || null; slate(); };
  // Same person, same yes: another go without filling in the form again. The camera is off until they press the button.
  const offerAgain = async (message) => {
    await finishCamera();
    show(h('section.thanks',
      h('h1', 'The camera is off.'),
      h('p.big', { role: 'alert' }, `${message} Nothing was kept.`),
      h('div.row',
        h('button.primary', { type: 'button', onclick: () => begin({ name, breathing }) }, 'Try again'),
        h('button', { type: 'button', onclick: slate }, 'Stop here'))));
  };
  const onKey = (e) => { if (e.key === 'Escape') abandon('Stopped. That viewing was deleted.'); };
  window.addEventListener('keydown', onKey);

  // --- signal check ---
  const lamp = (label) => { const el = h('li.lamp', h('i'), h('span', label)); el.set = (s) => { el.dataset.s = s; }; el.set('wait'); return el; };
  const lamps = { face: lamp('One face, facing the camera'), light: lamp('Enough light'), distance: lamp('Right distance') };
  const tries = { blink: h('li', 'Blink'), happy: h('li', 'Smile'), turn: h('li', 'Look over your shoulder, then back') };
  const hint = h('p.hint', { role: 'status' }, info.simulated ? 'Starting the simulated viewer...' : 'Checking the key with Presage and turning the camera on. This takes a few seconds.');
  const live = h('input', { type: 'checkbox' });
  const roll = h('button.primary', { type: 'button', disabled: true, onclick: () => leader() }, 'Start the reel');

  // The chest only matters if this viewer said yes to breathing. A slow camera or some movement is worth
  // a hint, but blinks and smiles can still be read, so those do not block the reel.
  const canRead = (code) => code === 0 || code === 11 || code === 12 || (code === 7 && !breathing);
  const onStatus = ({ code, hint: text }) => {
    lamps.face.set([1, 2].includes(code) || PLACE.has(code) ? 'bad' : 'ok');
    lamps.light.set(LIGHT.has(code) ? 'bad' : code === 1 ? 'wait' : 'ok');
    lamps.distance.set(DISTANCE.has(code) ? 'bad' : code === 1 ? 'wait' : 'ok');
    hint.textContent = HINTS[code] || text || HINTS[0];
    // The SDK can flicker between "good" and a warning, so a good reading keeps the button alive for a moment.
    clearTimeout(session.rollTimer);
    // A full turn makes the SDK lose the face points, so its own "not forward" status counts here too.
    if (code === 17) tries.turn.classList.add('seen');
    if (canRead(code)) roll.disabled = false;
    else session.rollTimer = setTimeout(() => { roll.disabled = true; }, 1500);
    if (session.warn) session.warn(code, text);
  };
  let turnMid = null;
  const onSample = (s) => {
    strip.add(s); recorder.sample(s);
    if (s.kind === 'blink' && s.on && s.stable) tries.blink.classList.add('seen');
    if (s.kind === 'happy' && s.value > settings.smileFloor && s.stable) tries.happy.classList.add('seen');
    if (s.kind === 'turn' && s.stable) {
      turnMid = turnMid === null ? s.yaw : turnMid * 0.995 + s.yaw * 0.005;
      if (Math.abs(s.yaw - turnMid) > settings.turnDeviation) tries.turn.classList.add('seen');
    }
  };

  show(h('section.check',
    h('div.camera', info.simulated ? h('div.nocam', h('strong', 'No camera'), h('span', 'Simulated viewer. Nobody is being read.')) : [preview, h('div.cross')], light()),
    h('div.checklist',
      h('h1', 'Signal check'), hint,
      h('ul.lamps', Object.values(lamps)),
      h('h2', 'Try it, so you can see what it sees'),
      h('ul.tries', Object.values(tries)),
      h('label.tick', live, h('span', 'Show these tracks beside the reel. Good for a demo, distracting for a real viewer.')),
      h('div.row', roll, h('button', { type: 'button', onclick: () => abandon('Stopped. Nothing was kept.') }, 'Stop and delete'))),
    h('div.paper', strip.canvas)), null);
  strip.start();

  try {
    const apiKey = await api.consentBegin();
    if (info.simulated) reader = new SimulatedReader({ index: state.takes.length, breathing, duration: reel.duration });
    else {
      const { SmartSpectraReader } = require('../adapter/smartspectra');
      reader = new SmartSpectraReader({ apiKey, breathing });
    }
    reader.on('stream', (s) => { preview.srcObject = s; preview.play().catch(() => {}); hint.textContent = 'The camera is on. Waiting for the first reading...'; });
    reader.on('status', onStatus);
    reader.on('sample', onSample);
    reader.on('trouble', (m) => { console.warn(m); hint.textContent = m; });
    reader.on('error', (m, mayTryAgain) => { if (!session.over) (mayTryAgain ? offerAgain : abandon)(m); });
    await reader.start();
    session.startedAt = Date.now();
  } catch (e) { if (!session.over) abandon(e.message); return; }

  // --- film leader: the viewer settles, and we learn their ordinary face ---
  function leader() {
    session.live = live.checked;
    const ran = (Date.now() - session.startedAt) / 1000;
    const seconds = breathing ? Math.max(settings.settleSeconds, Math.ceil(settings.settleSecondsWithBreathing - ran)) : settings.settleSeconds;
    session.settle = seconds;
    const number = h('span', String(seconds)), sweep = h('div.sweep'), warn = h('p.warn', { role: 'status' });
    session.warn = (code, text) => { warn.textContent = canRead(code) ? '' : text; };
    const video = h('video', { src: reel.url, playsInline: true, preload: 'auto' });
    const began = performance.now();
    let raf;
    const tick = () => {
      if (session.over) return;
      const gone = (performance.now() - began) / 1000, leftOver = Math.max(0, seconds - gone);
      number.textContent = String(Math.ceil(leftOver));
      sweep.style.setProperty('--a', `${(gone % 1) * 360}deg`);
      if (gone >= seconds) { screening(video); return; }
      raf = requestAnimationFrame(tick);
    };
    show(h('section.leader', h('div.dial', sweep, h('i.h'), h('i.v'), h('div.ring'), number),
      h('p', 'Sit back and look at the screen. The reel starts by itself.'), warn, light()), () => cancelAnimationFrame(raf));
    tick();
  }

  function light() { return h('p.onair', h('i'), info.simulated ? 'Simulated viewer. Esc stops and deletes.' : 'The camera is reading your face. Esc stops and deletes.'); }

  async function screening(video) {
    session.warn = null;
    show(h(`section.screening${session.live ? '.live' : ''}`, h('div.picture', video), session.live ? h('div.beside', strip.canvas) : null, light()));
    // Everything the SDK sends is stamped with the wall clock, so log the wall clock for each frame shown.
    const wall = Date.now() - performance.now();
    const onFrame = (_, m) => { if (session.over) return; recorder.frameShown(wall + m.expectedDisplayTime, m.mediaTime); video.requestVideoFrameCallback(onFrame); };
    video.requestVideoFrameCallback(onFrame);
    if (reader.simulated) reader.reelTime = (ms) => recorder.clock.toReel(ms);
    video.addEventListener('ended', async () => {
      if (session.over) return;
      await new Promise((r) => setTimeout(r, 900)); // the last samples arrive a moment late
      if (session.over) return;
      await finishCamera();
      const take = recorder.finish({ id: newId(), name, simulated: info.simulated, breathing, reelDuration: reel.duration, settleSeconds: session.settle });
      thanks(take);
    }, { once: true });
    try { await video.play(); } catch (e) { abandon(`The reel would not play: ${e.message}`); }
  }
}

// The viewer sees their own viewing first, and decides whether the editor gets it.
function thanks(take) {
  const result = analyse([take]), v = result.viewers[0];
  const chart = new Timeline({ reel: state.reel, result, takes: [take], onSeek() {}, onNote() {} });
  chart.time = null; // nothing to play here, so no playhead
  const blinks = `${v.blinks.length} blink${v.blinks.length === 1 ? '' : 's'}`;
  const moments = result.notes.map((n) => h('li', h('b', `${clock(n.in)} to ${clock(n.out)}`), h('span', KINDS[n.kind].label)));
  show(h('section.thanks.mine',
    h('h1', state.info.simulated ? 'Cut. Simulated viewing done.' : 'Cut. The camera is off.'),
    h('p.big', `Thank you, ${take.name}. This is what was read. Your viewing is a list of numbers, and no picture of you was kept. The editor gets it only if you say so.`),
    h('div.lower', gutter([v], chart.lay), chart.canvas),
    h('div.found', h('h2', v.usable ? `${blinks}, and ${moments.length ? 'these moments' : 'no smile, head turn or talking'}` : 'Your face could not be read for enough of the reel, so this viewing will not be counted'),
      moments.length ? h('ul.moments', moments) : null),
    h('div.row',
      h('button.primary', { type: 'button', onclick: async () => { state.takes.push(take); state.error = await keepTake(take); slate(); } }, 'Keep it for the editor'),
      h('button', { type: 'button', onclick: () => { state.error = 'Deleted. Nothing was kept.'; slate(); } }, 'Delete it'))), () => chart.destroy());
}

function openEditRoom() {
  state.error = null;
  const room = editRoom({
    api, reel: state.reel, takes: state.takes, simulated: state.info.simulated,
    onBack: slate,
    onDelete: async (id) => { await deleteTake(id); if (state.takes.length && !state.error) openEditRoom(); else slate(); },
  });
  show(room.el, room.destroy);
}

(async () => {
  state.info = await api.info();
  if (state.info.simulated) {
    document.documentElement.classList.add('simulated');
    document.getElementById('sim-band').hidden = false;
    document.getElementById('sim-mark').hidden = false;
  }
  slate();
})();
