// Cut list as CSV, as a DaVinci Resolve marker EDL and as Final Cut Pro 7 XML (which Premiere Pro reads).
'use strict';

const RESOLVE = {
  smile: 'ResolveColorYellow', away: 'ResolveColorPink', held: 'ResolveColorCyan', together: 'ResolveColorBlue',
  talk: 'ResolveColorGreen', breathLow: 'ResolveColorLavender', breathHigh: 'ResolveColorLavender',
};
const STRENGTH = { standsOut: 'stands out', maybe: 'could be luck', few: 'two viewers only', one: 'one viewer' };

const COMMON_RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60];
function snapFps(fps) {
  if (!(fps > 0)) return 30;
  return COMMON_RATES.reduce((best, r) => (Math.abs(r - fps) < Math.abs(best - fps) ? r : best));
}
const base = (fps) => Math.round(fps);
const isNtsc = (fps) => Math.abs(fps - Math.round(fps)) > 0.001;
const exactRate = (fps) => (isNtsc(fps) ? (Math.round(fps) * 1000) / 1001 : fps);
const toFrame = (seconds, fps) => Math.round(seconds * exactRate(fps));

// Non-drop timecode.
function timecode(frames, fps, startHour = 0) {
  const b = base(fps);
  const f = Math.max(0, frames) + startHour * 3600 * b;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(f / (3600 * b)))}:${p(Math.floor(f / (60 * b)) % 60)}:${p(Math.floor(f / b) % 60)}:${p(f % b)}`;
}

const chanceCell = (n) => (n.chance === null ? '' : n.chance.toFixed(3));

function csvCell(v) {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets treating a typed name as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(notes, { fps, simulated }) {
  const head = ['source', 'number', 'in', 'out', 'in_seconds', 'out_seconds', 'type', 'note', 'viewers', 'readable', 'strength', 'share_of_shuffles', 'look_at'];
  const rows = notes.map((n) => [
    simulated ? 'SIMULATED, NOT REAL PEOPLE' : 'camera', n.id,
    timecode(toFrame(n.in, fps), fps), timecode(toFrame(n.out, fps), fps), n.in.toFixed(2), n.out.toFixed(2),
    n.label, n.text, n.count, n.of, STRENGTH[n.strength], chanceCell(n), n.hint,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const plain = (s) => s.replace(/[|\r\n]/g, ' ').replace(/[^\x20-\x7e]/g, '');
const markerName = (n, simulated) => `${simulated ? 'SIMULATED ' : ''}${n.text} (${STRENGTH[n.strength]})`;

function toEdl(notes, { fps, title, simulated, startHour = 1 }) {
  const lines = [`TITLE: ${plain((simulated ? 'SIMULATED ' : '') + title)}`, 'FCM: NON-DROP FRAME', ''];
  notes.forEach((n, i) => {
    const a = toFrame(n.in, fps);
    const len = Math.max(1, toFrame(n.out, fps) - a);
    const from = timecode(a, fps, startHour), to = timecode(a + 1, fps, startHour);
    const no = String(i + 1).padStart(3, '0');
    lines.push(`${no}  001      V     C        ${from} ${to} ${from} ${to}  `);
    lines.push(` |C:${RESOLVE[n.kind]} |M:${plain(markerName(n, simulated))} |D:${len}`);
    lines.push('');
  });
  return lines.join('\r\n');
}

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fileUrl(p) {
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean).map((s) => encodeURIComponent(s));
  return `file://localhost/${parts.join('/')}`;
}

function toFcpXml(notes, { fps, title, simulated, duration, width, height, path }) {
  const rate = `<rate><timebase>${base(fps)}</timebase><ntsc>${isNtsc(fps) ? 'TRUE' : 'FALSE'}</ntsc></rate>`;
  const total = toFrame(duration, fps);
  const name = xml(`${simulated ? 'SIMULATED ' : ''}${title}`);
  const size = `<width>${width}</width><height>${height}</height>`;
  const markers = notes.map((n) => {
    const a = toFrame(n.in, fps);
    return `    <marker><comment>${xml(`${n.evidence} ${n.hint}`)}</comment><name>${xml(markerName(n, simulated))}</name>`
      + `<in>${a}</in><out>${Math.max(a + 1, toFrame(n.out, fps))}</out></marker>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence id="first-viewer">
    <name>${name}</name>
    <duration>${total}</duration>
    ${rate}
    <timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>
    <media>
      <video>
        <format><samplecharacteristics>${rate}${size}<pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>
        <track>
          <clipitem id="reel-1">
            <name>${xml(title)}</name><duration>${total}</duration>${rate}
            <start>0</start><end>${total}</end><in>0</in><out>${total}</out>
            <file id="file-1"><name>${xml(title)}</name><pathurl>${xml(fileUrl(path))}</pathurl>${rate}<duration>${total}</duration>
              <media><video><samplecharacteristics>${rate}${size}</samplecharacteristics></video></media>
            </file>
          </clipitem>
        </track>
      </video>
    </media>
${markers}
  </sequence>
</xmeml>
`;
}

module.exports = { toCsv, toEdl, toFcpXml, timecode, toFrame, snapFps, STRENGTH };
