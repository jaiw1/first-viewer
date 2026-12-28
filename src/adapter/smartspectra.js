// The real reader: Presage SmartSpectra, camera frames in, normalised samples out.
// This is the only file in the interface that knows the SDK exists.
'use strict';

const { SmartSpectraSDK, MetricType, ProcessingStatus, SmartSpectraErrorCode } = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { normaliseMetrics } = require('./normalise');

const FACE = [MetricType.BLINKING, MetricType.EXPRESSIONS, MetricType.TALKING, MetricType.FACE_LANDMARKS];
// Asked for only when a viewer ticks the breathing box. See "What the SDK sends to Presage" in the README.
const BREATHING = [MetricType.CHEST_BREATHING, MetricType.BREATHING_RATE];

// The SDK copies every picture whole, from the window to its own process, and stops for good when too few arrive. On a
// laptop at 100% we measured about 14 pictures a second at 1280 x 720 (it stopped) and 25 at 848 x 480 (it kept going),
// with the same blinks, smile and head turn. So we ask the camera for its own size nearest 848 x 480.
// Breathing is read from small movements of the chest, so that keeps the size the SDK itself asks for.
const FULL = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' };
const SMALL = { ...FULL, width: { ideal: 848 }, height: { ideal: 480 }, resizeMode: 'none' };

// Passing trouble with single frames. The samples that go missing show up as "could not read", so the viewing goes on.
// kSustainedLowFrameRate is not one of them: the SDK ends the session when it sends that.
const PASSING = new Set([SmartSpectraErrorCode.kFrameConversionFailed, SmartSpectraErrorCode.kNonMonotonicTimestamp,
  SmartSpectraErrorCode.kTimestampGap]);

const ERROR_NAME = Object.fromEntries(Object.entries(SmartSpectraErrorCode).map(([k, v]) => [v, k]));
const ERROR_HELP = {
  kAuthenticationFailed: 'Presage did not accept the key. Check SMARTSPECTRA_API_KEY or presage.key, and that you are online.',
  kCreditExhausted: 'This Presage account has no credits left.',
  kNetworkError: 'Presage could not be reached. The key is checked online, so the app needs a connection to start.',
  kMetricNotAuthorized: 'This Presage plan does not include one of the signals we ask for.',
  kInputUnavailable: 'The camera could not be opened. Close other apps that use it, and check that Windows lets apps use it (Settings, Privacy and security, Camera).',
  kSustainedLowFrameRate: 'Too few pictures a second reached the reader, so it stopped. Usually the laptop is busy or the room is dark. Close other programs, put a lamp in front of you, and try again.',
};

class SmartSpectraReader {
  constructor({ apiKey, breathing }) {
    this.simulated = false;
    this.listeners = {};
    this.camera = null;
    this.wanted = breathing ? FULL : SMALL;
    this.sdk = new SmartSpectraSDK({
      apiKey,
      requestedMetrics: breathing ? [...FACE, ...BREATHING] : FACE,
      enableTelemetry: false,
    });
    this.sdk.on('metrics', (buf) => normaliseMetrics(decodeMetrics(buf)).forEach((s) => this.emit('sample', s)));
    this.sdk.on('validationStatus', (code, us, hint) => {
      this.emit('status', { code, hint });
      this.emit('sample', { kind: 'status', us, code });
    });
    this.sdk.on('processingStatus', (s) => { if (s === ProcessingStatus.kError) this.emit('error', this.lastTrouble || 'The SmartSpectra SDK stopped with an error.', false); });
    this.sdk.on('error', (code, message, retryable) => {
      this.lastTrouble = describe(code, message);
      this.emit(PASSING.has(code) ? 'trouble' : 'error', this.lastTrouble, code === SmartSpectraErrorCode.kSustainedLowFrameRate && retryable);
    });
  }

  on(event, fn) { this.listeners[event] = fn; return this; }
  emit(event, ...args) { if (this.listeners[event]) this.listeners[event](...args); }

  async start() {
    try { this.camera = await navigator.mediaDevices.getUserMedia({ video: this.wanted }); } catch (e) { throw new Error(`${ERROR_HELP.kInputUnavailable} (${e.name})`); }
    if (this.stopped) { this.closeCamera(); return; } // Esc was pressed while the camera was opening
    this.sdk.useMediaStream(this.camera);
    this.emit('stream', this.camera);
    try { await this.sdk.start(); } catch (e) { throw new Error(describe(e.code, e.message)); }
  }

  closeCamera() { if (this.camera) this.camera.getTracks().forEach((t) => t.stop()); }

  async stop() {
    this.stopped = true;
    try { await this.sdk.stop(); } finally { this.closeCamera(); this.sdk.destroy(); }
  }
}

function describe(code, message) {
  const name = ERROR_NAME[code];
  return ERROR_HELP[name] ? `${ERROR_HELP[name]} (${name})` : String(message);
}

module.exports = { SmartSpectraReader };
