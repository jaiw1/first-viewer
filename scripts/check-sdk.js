// Checks the real-SDK path without opening a camera: does the native module load, and what happens at start()?
'use strict';
const { readKey } = require('../src/main/key');

async function main() {
  console.log(`Node ${process.version} on ${process.platform}-${process.arch}`);
  let sdkModule;
  try {
    sdkModule = require('@smartspectra/node-sdk');
  } catch (e) {
    console.error('The SmartSpectra native module did NOT load:\n  ' + e.message);
    process.exit(1);
  }
  const { SmartSpectraSDK, MetricType, SmartSpectraErrorCode, FrameTransform } = sdkModule;
  console.log(`SmartSpectra native module loaded, SDK ${SmartSpectraSDK.version}`);
  try {
    const cams = SmartSpectraSDK.availableCameras();
    console.log(`Cameras the SDK can list on this machine: ${cams.length}`);
  } catch (e) {
    console.log(`Camera listing failed: ${e.message}`);
  }

  const { key, source } = readKey();
  console.log(key ? `API key found in ${source}` : 'No API key found (looked at SMARTSPECTRA_API_KEY and presage.key)');

  const sdk = new SmartSpectraSDK({
    apiKey: key || '',
    requestedMetrics: [MetricType.BLINKING, MetricType.TALKING, MetricType.EXPRESSIONS, MetricType.FACE_LANDMARKS],
    enableTelemetry: false,
  });
  const names = Object.fromEntries(Object.entries(SmartSpectraErrorCode).map(([k, v]) => [v, k]));
  sdk.on('error', (code, message) => console.log(`error event: ${names[code] || code}: ${message}`));
  try {
    sdk.useCustomInput(FrameTransform.kNone);
    sdk.start();
    console.log('start() accepted. The key works and the pipeline is up. No frames were sent.');
    await sdk.stopAsync();
  } catch (e) {
    console.log(`start() refused: ${names[e.code] || e.code}: ${e.message}`);
    if (!key) console.log('That is the expected answer without a key. See README.md, "Get a key".');
  }
  await sdk.destroy();
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
