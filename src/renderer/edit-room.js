// The results: monitor, cut list, timeline.
'use strict';

const { h, deleteButton } = require('./dom');
const { Timeline, sizes: S } = require('./timeline');
const C = require('./colours');
const { analyse } = require('../analysis');
const X = require('../analysis/exports');

const STAMP = { standsOut: 'Stands out', maybe: 'Could be luck', few: 'Only two viewers', one: 'One viewer' };

// The names beside the timeline.
function gutter(viewers, lay, onDelete) {
  return h('div.gutter', { style: `height:${lay.height}px` },
    h('div.g', { style: `top:${lay.film}px;height:${S.FILM}px` }, h('b', 'Film')),
    h('div.g', { style: `top:${lay.sound}px;height:${S.SOUND}px` }, h('b', 'Sound')),
    lay.agree !== null ? h('div.g.agree', { style: `top:${lay.agree}px;height:${S.AGREE}px` }, h('b', 'Agree'), h('span', 'at the same moment')) : null,
    viewers.map((v, i) => h('div.g.viewer', { style: `top:${lay.rows[i]}px;height:${S.VIEWER}px` },
      h('b', v.name), onDelete ? deleteButton('Delete', () => onDelete(v.id)) : null,
      h('span.k', { style: `top:2px;color:${C.blink}` }, v.blinksPerMinute ? `Blinks, ${Math.round(v.blinksPerMinute)} a min` : 'Blinks'),
      h('span.k', { style: `top:21px;color:${C.smile}` }, 'Smile'),
      h('span.k', { style: 'top:37px' }, h('em', { style: `color:${C.away}` }, 'Away'), ' / ', h('em', { style: `color:${C.talk}` }, 'talk')),
      h('span.k', { style: `top:50px;color:${C.breath}` }, 'Breathing'))));
}

function editRoom({ api, reel, takes, simulated, onBack, onDelete }) {
  let result;
  try { result = analyse(takes); } catch (e) { return { el: h('section.thanks', h('h1', 'These viewings do not fit together'), h('p.big', e.message), h('button', { onclick: onBack }, 'Back to the slate')), destroy() {} }; }
  const { notes, viewers, caveats } = result;
  const tc = (t) => X.timecode(X.toFrame(t, reel.fps), reel.fps).slice(3);
  let current = null;

  const video = h('video', { src: reel.url, playsInline: true, preload: 'auto' });
  const readout = h('div.tc', tc(0));
  const saved = h('p.saved', { role: 'status' }, 'Space plays. Left and right step one frame. Up and down step through the notes. Solid bars stand out from chance, outlined bars could be luck.');

  const timeline = new Timeline({ reel, result, takes, onSeek: (t) => { select(null); seek(t); }, onNote: (n) => select(n, true) });
  function seek(t) { video.currentTime = Math.min(t, reel.duration - 0.02); update(t); }
  function update(t = video.currentTime) { readout.textContent = tc(t); timeline.set(t, current); }
  function select(n, jump) {
    current = n;
    rows.forEach((r) => r.el.setAttribute('aria-current', r.note === n ? 'true' : 'false'));
    if (n) { rows.find((r) => r.note === n).el.scrollIntoView({ block: 'nearest' }); if (jump) { video.pause(); seek(n.in + Math.min(0.05, (n.out - n.in) / 2)); } }
    timeline.set(video.currentTime, current);
  }
  function play() { if (video.paused) video.play(); else video.pause(); }

  const rows = notes.map((n) => {
    const still = h('span.still', { style: `aspect-ratio:${reel.width}/${reel.height}` });
    reel.grabber.grab(n.at, 168).then((c) => still.replaceChildren(c), () => {});
    const el = h('button.note', { type: 'button', onclick: () => select(n, true) },
      still,
      h('span.when', h('b', tc(n.in)), h('span', `to ${tc(n.out)}`)),
      h('span.what', h('b', { style: `--c:${C[n.kind]}` }, n.text), h('span.hintline', n.hint)),
      h('span.why', h(`span.stamp.${n.strength}`, STAMP[n.strength]), h('span.evidence', n.evidence)));
    return { note: n, el };
  });

  const stem = reel.name.replace(/\.[^.]+$/, '');
  const opts = { fps: reel.fps, title: stem, simulated, duration: reel.duration, width: reel.width, height: reel.height, path: reel.path };
  const save = (name, make) => async () => {
    try { const p = await api.saveExport({ name, content: make(notes, opts) }); if (p) saved.textContent = `Saved ${p}`; } catch (e) { saved.textContent = `Not saved: ${e.message}`; }
  };

  const onKey = (e) => {
    if (e.target.closest && e.target.closest('input')) return;
    const i = notes.indexOf(current);
    const f = 1 / reel.fps;
    const act = {
      ' ': play,
      ArrowLeft: () => { video.pause(); seek(Math.max(0, video.currentTime - f)); },
      ArrowRight: () => { video.pause(); seek(video.currentTime + f); },
      ArrowUp: () => notes.length && select(notes[Math.max(0, i - 1)], true),
      ArrowDown: () => notes.length && select(notes[Math.min(notes.length - 1, i + 1)], true),
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };
  window.addEventListener('keydown', onKey);
  let raf; const loop = () => { if (!video.paused) update(); raf = requestAnimationFrame(loop); }; loop();
  video.addEventListener('seeked', () => update());

  const strong = notes.filter((n) => n.strength === 'standsOut').length;
  const read = viewers.filter((v) => v.usable).length;
  const summary = !read ? 'Nobody could be read well enough.'
    : !notes.length ? (read === 1 ? 'No reactions found.' : 'No shared reactions found.')
    : read === 1 ? `${notes.length} note${notes.length === 1 ? '' : 's'} from one viewer.`
      : `${notes.length} note${notes.length === 1 ? '' : 's'} from ${read} viewers. ${strong} stand${strong === 1 ? 's' : ''} out from chance.`;

  const el = h('section.room',
    h('header', h('div.stripe', { 'aria-hidden': 'true' }),
      h('h1', stem), h('p', summary),
      h('div.row', h('button', { type: 'button', onclick: onBack }, 'Back to the slate'),
        h('button', { type: 'button', disabled: !notes.length, onclick: save(`${stem}-cut-list.csv`, X.toCsv) }, 'CSV'),
        h('button', { type: 'button', disabled: !notes.length, onclick: save(`${stem}-markers.edl`, X.toEdl) }, 'Resolve markers (EDL)'),
        h('button', { type: 'button', disabled: !notes.length, onclick: save(`${stem}-premiere.xml`, X.toFcpXml) }, 'Premiere markers (XML)'))),
    h('div.upper',
      h('div.monitor', h('div.screen', video), h('div.transport', readout, h('button', { type: 'button', onclick: play }, 'Play / pause'))),
      h('div.cutlist', { tabIndex: -1 },
        rows.length ? rows.map((r) => r.el) : h('p.none', !read ? 'The camera could not follow a face for enough of the reel, so there is nothing to report. That says nothing about the reel. Try more light and sit closer.'
          : read === 1 ? 'No smile, head turn or talking was picked up from this viewer. That can mean a calm viewer, not a dull reel.'
            : 'Nothing was shared strongly enough to write down. That is an answer too: these viewers did not visibly react together.'),
        h('div.caveats', caveats.map((c) => h('p', c)),
          h('p', 'A handful of viewers proves nothing by itself. Use this to pick what to rewatch, not to decide for you. ',
            h('button.link', { type: 'button', onclick: () => api.openLink('nakano') }, 'The blink research (Nakano et al. 2009)'), ' used 14 people and found a small effect.')))),
    h('div.lower', gutter(viewers, timeline.lay, onDelete), timeline.canvas),
    saved);

  requestAnimationFrame(() => { const first = notes.find((n) => n.strength === 'standsOut') || notes[0]; if (first) select(first, true); else update(0); });
  return { el, destroy() { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); timeline.destroy(); video.pause(); } };
}

module.exports = { editRoom, gutter };
