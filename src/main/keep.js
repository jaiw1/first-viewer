// The folder of viewings: one JSON file per viewer, and never a second copy left behind.
// Every path this app has read or written is remembered per viewer, so that Delete can reach all of them.
'use strict';

const fs = require('fs');
const path = require('path');

class Keep {
  constructor({ simulated = false } = {}) {
    this.simulated = simulated;
    this.folder = null;
    this.paths = new Map(); // viewer id -> Set of full paths
  }

  file(id) {
    if (!/^[a-z0-9-]{1,40}$/i.test(id)) throw new Error('Bad viewer id');
    return path.join(this.folder, `${this.simulated ? 'SIMULATED-' : ''}viewer-${id}.json`);
  }

  remember(id, file) { this.paths.set(id, (this.paths.get(id) || new Set()).add(file)); }

  // Removes these files. Returns the ones that are still there, for example because another program holds them.
  remove(id, files) {
    const known = this.paths.get(id) || new Set();
    const left = [];
    for (const f of files) {
      try { fs.rmSync(f, { force: true }); known.delete(f); } catch { left.push(f); }
    }
    if (!known.size) this.paths.delete(id);
    return left;
  }

  open(folder) {
    this.folder = fs.realpathSync.native(folder); // one folder, one spelling: the old copy must not be the new one
    const takes = [];
    for (const f of fs.readdirSync(this.folder).filter((n) => /^(SIMULATED-)?viewer-[a-z0-9-]+\.json$/i.test(n))) {
      try {
        const file = path.join(this.folder, f);
        const take = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (take.version !== 1 || !!take.simulated !== this.simulated || file !== this.file(take.id)) continue;
        this.remember(take.id, file);
        takes.push(take);
      } catch { /* not one of ours */ }
    }
    return { folder: this.folder, takes };
  }

  // Writes the viewing into the open folder, then takes away any copy in a folder used earlier.
  save(take) {
    if (!this.folder) return [];
    const id = String(take.id), file = this.file(id);
    this.remember(id, file); // before writing, so a half-written file can be deleted too
    fs.writeFileSync(file, JSON.stringify({ ...take, simulated: this.simulated }));
    return this.remove(id, [...this.paths.get(id)].filter((f) => f !== file));
  }

  delete(id) { return this.remove(String(id), [...(this.paths.get(String(id)) || [])]); }
}

module.exports = { Keep };
