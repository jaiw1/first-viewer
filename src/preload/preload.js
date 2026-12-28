// Bundled into dist/preload.js. The first line is the SDK's own bridge for camera frames.
'use strict';

require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);
contextBridge.exposeInMainWorld('firstViewer', {
  info: call('info'),
  consentBegin: call('consent:begin'), consentEnd: call('consent:end'),
  pickReel: call('reel:pick'), sampleReel: call('reel:sample'),
  pickFolder: call('folder:pick'), saveTake: call('take:save'), deleteTake: call('take:delete'),
  saveExport: call('export:save'), openLink: call('open-link'), restartSimulated: call('restart-simulated'),
});
