// Opens First Viewer in real mode, or says in plain words what is missing. "Start First Viewer.cmd" runs this.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// Returns what to tell the editor, or null when everything is there.
function whatIsMissing({ version = process.versions.node, root = ROOT, key } = {}) {
  const [major, minor] = version.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) return `This needs Node.js 22.12 or newer, and you have ${version}. Get it from https://nodejs.org and try again.`;
  const has = (p) => fs.existsSync(path.join(root, 'node_modules', p));
  if (!has('electron/package.json') || !has('esbuild/package.json') || !has('@smartspectra/node-sdk/package.json')) {
    return 'The app is not installed yet. Open a terminal in this folder, type  npm install  and wait for it to finish. It downloads a few hundred MB, once.';
  }
  if (!key) return 'There is no Presage key yet. Make a file called presage.key in this folder with only your key in it (in Notepad, choose "All files" when you save, or it becomes presage.key.txt), then try again. To look around without a key, type  npm run simulate  in a terminal here.';
  return null;
}

function main() {
  const missing = whatIsMissing({ key: require('../src/main/key').readKey().key });
  if (missing) { console.log(`\n  ${missing}\n`); process.exit(1); }
  console.log('\n  Opening First Viewer. Keep this window open while you use it.\n');
  require('./build');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; // some editors set this, and then no window appears
  const app = require('child_process').spawn(require('electron'), [ROOT], { stdio: 'inherit', env });
  app.on('error', (e) => { console.log(`\n  The app did not open: ${e.message}\n`); process.exit(1); });
  app.on('exit', (code) => process.exit(code || 0));
}

if (require.main === module) main();
module.exports = { whatIsMissing };
