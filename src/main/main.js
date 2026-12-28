// Main process: window, camera permission, the SDK bridge, files. It never sees a video frame itself;
// frames go from the window straight into the SDK's own bridge.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron');
const { readKey } = require('./key');
const { Keep } = require('./keep');

const ROOT = path.join(__dirname, '..', '..');
const SIMULATED = process.argv.includes('--simulated');
const MAX_REEL_BYTES = 400 * 1024 * 1024;
const LINKS = {
  key: 'https://physiology.presagetech.com/auth/register',
  privacy: 'https://presagetech.com/legal/privacy-policy',
  nakano: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2817301/',
};

let win = null;
let consentGiven = false;   // true only between a viewer agreeing and that viewing ending
const kept = new Keep({ simulated: SIMULATED });
let nativeError = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#2e2e2d', autoHideMenuBar: true,
    title: SIMULATED ? 'First Viewer (SIMULATED, not real people)' : 'First Viewer',
    webPreferences: {
      preload: path.join(ROOT, 'dist', 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  if (!SIMULATED) {
    try {
      require('@smartspectra/node-sdk/main').bindSmartSpectraIpc(win);
    } catch (e) {
      nativeError = e.message;
      console.error('SmartSpectra did not load:', e.message);
    }
  }
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-start-loading', () => { consentGiven = false; hurry(false); });
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
}

// The camera opens only for our own page, only for video, and only while a viewer's consent is active.
function cameraAllowed(permission, details, url) {
  const types = (details && details.mediaTypes) || (details && details.mediaType ? [details.mediaType] : []);
  return permission === 'media' && !SIMULATED && consentGiven && url.startsWith('file://') && types.every((t) => t === 'video');
}

// The SDK stops for good after a few seconds under about 25 frames a second, and a busy laptop is enough to cause that.
// So while the camera is on, ask the computer to serve this app first. New helper processes appear as the camera opens.
let hurrying = null;
function hurry(on) {
  clearInterval(hurrying);
  const { PRIORITY_HIGH, PRIORITY_NORMAL } = os.constants.priority;
  const set = () => app.getAppMetrics().forEach(({ pid }) => { try { os.setPriority(pid, on ? PRIORITY_HIGH : PRIORITY_NORMAL); } catch { /* not allowed here: carry on as before */ } });
  set();
  hurrying = on ? setInterval(set, 1000) : null;
}

function handle(name, fn) {
  ipcMain.handle(name, (event, ...args) => {
    if (!win || event.sender !== win.webContents) throw new Error('Unknown sender');
    return fn(...args);
  });
}

function readReel(file) {
  const { size } = fs.statSync(file);
  if (size > MAX_REEL_BYTES) throw new Error('That file is over 400 MB. Export a smaller H.264 copy and try that.');
  return { name: path.basename(file), path: file, bytes: fs.readFileSync(file) };
}

handle('info', () => {
  const { key, source } = readKey();
  return { simulated: SIMULATED, hasKey: !!key, keySource: source, nativeError };
});
handle('consent:begin', () => { consentGiven = true; hurry(!SIMULATED); return SIMULATED ? '' : readKey().key; });
handle('consent:end', () => { consentGiven = false; hurry(false); });

handle('reel:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open a reel', properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'm4v', 'mov', 'webm'] }] });
  return r.canceled ? null : readReel(r.filePaths[0]);
});
handle('reel:sample', () => readReel(path.join(ROOT, 'samples', 'the-egg.mp4')));

handle('folder:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Folder to keep viewings in', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  return kept.open(r.filePaths[0]);
});
// Both answer with the files that could not be removed. Usually that is an empty list.
handle('take:save', (take) => kept.save(take));
handle('take:delete', (id) => kept.delete(id));

handle('export:save', async ({ name, content }) => {
  const safe = `${SIMULATED ? 'SIMULATED-' : ''}${String(name).replace(/[^\w.-]+/g, '-')}`;
  const r = await dialog.showSaveDialog(win, { title: 'Save', defaultPath: path.join(kept.folder || app.getPath('documents'), safe) });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, String(content), 'utf8');
  return r.filePath;
});
handle('open-link', (name) => { if (LINKS[name]) shell.openExternal(LINKS[name]); });
handle('restart-simulated', () => {
  app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== '--simulated'), '--simulated'] });
  app.quit();
});

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(cameraAllowed(permission, details, (details && details.requestingUrl) || wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => cameraAllowed(permission, details, (details && details.requestingUrl) || origin || ''));
  createWindow();
});
app.on('window-all-closed', () => app.quit());
