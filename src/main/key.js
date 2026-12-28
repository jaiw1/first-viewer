// Where the Presage API key comes from. Never logged, never written, never in git.
'use strict';
const fs = require('fs');
const path = require('path');

const KEY_FILE = path.join(__dirname, '..', '..', 'presage.key');

function readKey(env = process.env, file = KEY_FILE) {
  const fromEnv = (env.SMARTSPECTRA_API_KEY || '').trim();
  if (fromEnv) return { key: fromEnv, source: 'the SMARTSPECTRA_API_KEY variable' };
  try {
    const fromFile = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
    if (fromFile) return { key: fromFile, source: 'presage.key' };
  } catch { /* no file is a normal state */ }
  return { key: '', source: null };
}
module.exports = { readKey, KEY_FILE };
