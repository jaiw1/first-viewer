// Opens the reel locally and gets what the edit room needs: frames, sound level, frame rate.
'use strict';

const { snapFps } = require('../analysis/exports');

const MAX_SECONDS = 180;
const once = (el, ev, ms = 8000) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('This video could not be read. Try an H.264 MP4.')), ms);
  el.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true });
  el.addEventListener('error', () => { clearTimeout(t); no(new Error('This video could not be read. Try an H.264 MP4.')); }, { once: true });
});

function makeVideo(url) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = url;
  return v;
}

class FrameGrabber {
  constructor(url) { this.video = makeVideo(url); this.queue = once(this.video, 'loadeddata'); }

  // Resolves to a canvas holding the frame at t.
  grab(t, height) {
    const job = this.queue.then(async () => {
      const v = this.video;
      const target = Math.min(Math.max(0.001, t), v.duration - 0.05);
      if (Math.abs(v.currentTime - target) > 0.001) { const seeked = once(v, 'seeked'); v.currentTime = target; await seeked; }
      const c = document.createElement('canvas');
      c.height = height; c.width = Math.round((v.videoWidth / v.videoHeight) * height);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return c;
    });
    this.queue = job.catch(() => {});
    return job;
  }
}

async function measureFps(url) {
  const v = makeVideo(url);
  await once(v, 'loadeddata');
  const times = [];
  await new Promise((done) => {
    const stop = setTimeout(done, 2500);
    const step = (_, m) => {
      times.push(m.mediaTime);
      if (times.length > 20) { clearTimeout(stop); done(); } else v.requestVideoFrameCallback(step);
    };
    v.requestVideoFrameCallback(step);
    v.play().catch(done);
  });
  v.pause(); v.removeAttribute('src'); v.load();
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0.005).sort((a, b) => a - b);
  // Skipped frames make long gaps, so read the short end.
  return gaps.length >= 5 ? snapFps(1 / gaps[Math.floor(gaps.length / 4)]) : 30;
}

async function loudness(bytes, points) {
  try {
    const ctx = new OfflineAudioContext(1, 1, 22050);
    const audio = await ctx.decodeAudioData(bytes);
    const d = audio.getChannelData(0), out = new Float32Array(points), step = d.length / points;
    let top = 0;
    for (let i = 0; i < points; i++) {
      let m = 0;
      for (let j = Math.floor(i * step); j < (i + 1) * step; j += 4) m = Math.max(m, Math.abs(d[j]));
      out[i] = m; top = Math.max(top, m);
    }
    return top > 0.001 ? out.map((x) => x / top) : null;
  } catch { return null; } // a silent reel is fine
}

async function openReel({ name, path, bytes }) {
  const type = /\.webm$/i.test(name) ? 'video/webm' : 'video/mp4';
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  try {
    const grabber = new FrameGrabber(url);
    await grabber.queue;
    const { duration, videoWidth: width, videoHeight: height } = grabber.video;
    if (!width) throw new Error('This video could not be read. Try an H.264 MP4.');
    if (!(duration <= MAX_SECONDS)) throw new Error('First Viewer is for reels up to three minutes.');
    const fps = await measureFps(url);
    const count = 24;
    const strip = [];
    for (let i = 0; i < count; i++) strip.push(await grabber.grab(((i + 0.5) / count) * duration, 144));
    const peaks = await loudness(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), 900);
    return { name, path, url, duration, width, height, fps, strip, peaks, grabber };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

module.exports = { openReel };
