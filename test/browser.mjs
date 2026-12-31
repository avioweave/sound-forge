// Headless browser smoke test for the Sound Forge demo (docs/index.html).
// Web Audio is mocked (no real audio hardware in headless Chromium) but we
// still exercise the real demo.js: preset switching, play (renders a real
// AudioBuffer via the pure synth engine), randomize, waveform canvas draw,
// and both export buttons (WAV bytes + catalog JSON), using the demo's own
// vendor copies of the pure render/encode functions — not a reimplementation.
//
//   node test/browser.mjs http://127.0.0.1:PORT/ [screenshot-dir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8000/';
const shots = process.argv[3] || '';
if (shots) mkdirSync(shots, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log('ok   ' + name);
  } else {
    failed++;
    console.log('FAIL ' + name + (extra ? ' :: ' + extra : ''));
  }
}

// Minimal Web Audio mock: real AudioBuffer storage so copyToChannel/getChannelData
// actually work (the demo checks real rendered sample data), but no real
// audio hardware output.
const MOCKS = `
(() => {
  window.__audio = { buffersCreated: 0, sourcesStarted: 0, ctxCreated: 0, lastSamples: null };
  class FakeAudioBuffer {
    constructor(numCh, length, sampleRate) {
      this.numberOfChannels = numCh;
      this.length = length;
      this.sampleRate = sampleRate;
      this._data = [new Float32Array(length)];
    }
    copyToChannel(arr, ch) { this._data[ch].set(arr); }
    getChannelData(ch) { return this._data[ch]; }
  }
  class Node { connect() { return this; } disconnect() {} }
  class FakeSource extends Node {
    constructor() { super(); this.buffer = null; this.onended = null; }
    start() {
      window.__audio.sourcesStarted++;
      window.__audio.lastSamples = this.buffer ? this.buffer.getChannelData(0).slice() : null;
      if (this.onended) setTimeout(() => this.onended(), 20);
    }
    stop() {}
  }
  class FakeCtx {
    constructor() { window.__audio.ctxCreated++; this.state = 'running'; this.sampleRate = 44100; this.destination = new Node(); }
    get currentTime() { return performance.now() / 1000; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createBuffer(ch, length, rate) { window.__audio.buffersCreated++; return new FakeAudioBuffer(ch, length, rate); }
    createBufferSource() { return new FakeSource(); }
  }
  window.AudioContext = FakeCtx;
  window.webkitAudioContext = FakeCtx;
})();`;

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR', m.text()); });

  await page.addInitScript(MOCKS);
  await page.goto(base, { waitUntil: 'load' });

  check('demo hook exists', await page.evaluate(() => typeof window.__soundForgeDemo === 'object'));

  const presetButtons = await page.$$('.preset-btn');
  check('preset buttons rendered', presetButtons.length >= 6, `got ${presetButtons.length}`);

  const initialPreset = await page.evaluate(() => window.__soundForgeDemo.getPresetId());
  check('default preset is set', typeof initialPreset === 'string' && initialPreset.length > 0);

  // Waveform canvas should have drawn a real line for the initial preset.
  const drewInitial = await page.evaluate(() => {
    const canvas = document.getElementById('viz');
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) return true;
    }
    return false;
  });
  check('waveform preview canvas drew something for the default preset', drewInitial);

  // Switch preset via the real UI click.
  await presetButtons[2].click();
  const afterClickPreset = await page.evaluate(() => window.__soundForgeDemo.getPresetId());
  check('clicking a preset button switches to it', afterClickPreset !== initialPreset);

  // Move a slider via the real control, confirm params actually changed.
  const freqBefore = await page.evaluate(() => window.__soundForgeDemo.getParams().frequency);
  const freqInput = await page.$('.control[data-key="frequency"] input');
  await freqInput.evaluate((el) => { el.value = '2500'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const freqAfter = await page.evaluate(() => window.__soundForgeDemo.getParams().frequency);
  check('dragging the frequency slider updates params', freqAfter === 2500 && freqAfter !== freqBefore, `${freqBefore} -> ${freqAfter}`);

  // Play: a real AudioBuffer should get created and a source started with
  // genuinely non-silent sample data (proves renderBuffer actually ran).
  await page.click('#playBtn');
  await page.waitForTimeout(100);
  const playState = await page.evaluate(() => ({
    buffersCreated: window.__audio.buffersCreated,
    sourcesStarted: window.__audio.sourcesStarted,
    audioState: window.__soundForgeDemo.getAudioState(),
    peak: window.__audio.lastSamples ? Math.max(...window.__audio.lastSamples.map(Math.abs)) : 0,
  }));
  check('play creates a real AudioBuffer', playState.buffersCreated > 0, JSON.stringify(playState));
  check('play starts a buffer source', playState.sourcesStarted > 0);
  check('audio context is running', playState.audioState === 'running');
  check('rendered buffer is non-silent (synthesis actually ran)', playState.peak > 0.05, JSON.stringify(playState));

  if (shots) await page.screenshot({ path: `${shots}/preview.png` });

  // Randomize changes params and redraws.
  const beforeRandom = await page.evaluate(() => JSON.stringify(window.__soundForgeDemo.getParams()));
  await page.click('#randomizeBtn');
  const afterRandom = await page.evaluate(() => JSON.stringify(window.__soundForgeDemo.getParams()));
  check('randomize button changes params', beforeRandom !== afterRandom);
  const presetAfterRandom = await page.evaluate(() => window.__soundForgeDemo.getPresetId());
  check('randomize clears the active preset selection', presetAfterRandom === null);

  // Export WAV: call through the real hook (download() in a headless page
  // has no click-through UI to verify, so we verify the underlying bytes).
  const wavInfo = await page.evaluate(() => {
    const buf = window.__soundForgeDemo.exportWav();
    const view = new DataView(buf);
    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    return { byteLength: buf.byteLength, riff };
  });
  check('exportWav produces a real RIFF WAV buffer', wavInfo.riff === 'RIFF' && wavInfo.byteLength > 44, JSON.stringify(wavInfo));

  // Export catalog JSON: real reproducible params come back out, wrapped in
  // the versioned catalog-FILE shape (schemaVersion + a `sounds` array —
  // see src/catalog.js toCatalogFile), not a bare entry.
  const catalog = await page.evaluate(() => window.__soundForgeDemo.exportJson());
  const entry = catalog.sounds && catalog.sounds[0];
  check('exportJson returns a schema-versioned catalog file with one entry', catalog.schemaVersion === 1 && entry && entry.generatedBy === 'sound-forge', JSON.stringify(catalog));
  check('exported catalog entry params match the live params', JSON.stringify(entry.params) === JSON.stringify(await page.evaluate(() => window.__soundForgeDemo.getParams())));

  check('no third-party audio file requests were made', await page.evaluate(() => {
    return performance.getEntriesByType('resource').every((r) => !/\.(mp3|wav|ogg|m4a|flac)$/i.test(r.name));
  }));

  if (shots) await page.screenshot({ path: `${shots}/after-randomize.png` });

  await browser.close();

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
