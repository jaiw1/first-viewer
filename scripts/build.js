'use strict';
const path = require('path');
const root = path.join(__dirname, '..');
require('esbuild').buildSync({
  absWorkingDir: root, bundle: true, outdir: 'dist', logLevel: 'warning', format: 'iife',
  entryPoints: { renderer: 'src/renderer/app.js', preload: 'src/preload/preload.js' },
  platform: 'browser', external: ['electron'], target: 'chrome140',
});
