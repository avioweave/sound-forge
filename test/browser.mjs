// Run against a local docs/ server or the deployed Pages URL.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { PRESETS, decodeWav, renderBuffer, peakAmplitude } from '../src/index.js';

const base = process.argv[2] || 'http://127.0.0.1:8000/';
const shots = process.argv[3];
if (shots) await mkdir(shots, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', msg => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('response', res => {
  if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`);
});
page.on('request', req => {
  if (/\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(new URL(req.url()).pathname)) {
    errors.push(`Unexpected audio request: ${req.url()}`);
  }
});

async function download(button) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(button)]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

async function checkControls(id) {
  const state = await page.evaluate(() => {
    const demo = window.__soundForgeDemo;
    const params = demo.getParams();
    const mismatches = [];
    for (const label of document.querySelectorAll('.control')) {
      const key = label.dataset.key;
      const value = String(params[key] ?? 0);
      if (label.querySelector('input, select').value !== value ||
          label.querySelector('output').value !== value) mismatches.push(key);
    }
    return {
      params, mismatches, id: demo.getPresetId(),
      active: document.querySelector('.preset-btn.active strong')?.textContent,
    };
  });
  assert.equal(state.id, id);
  assert.equal(state.active, PRESETS.find(p => p.id === id)?.name);
  assert.deepEqual(state.mismatches, [], `Controls disagree with params for ${id}`);
  return state.params;
}

async function checkPlaybackAndDownloads(id, params) {
  await page.click('#playBtn');
  await page.waitForFunction(() => window.__source?.context.state === 'running');
  const preview = await page.evaluate(() => {
    const { buffer, context } = window.__source;
    return { outputRate: context.sampleRate, rate: buffer.sampleRate, samples: Array.from(buffer.getChannelData(0)) };
  });
  assert.equal(preview.outputRate, 48000);
  assert.equal(preview.rate, 44100);
  assert.ok(peakAmplitude(preview.samples) > 0);

  const wav = await download('#exportWavBtn');
  assert.equal(wav.name, (id || 'custom-sound') + '.wav');
  assert.equal(wav.bytes.readUInt16LE(20), 1); // PCM
  assert.equal(wav.bytes.readUInt16LE(22), 1); // mono
  assert.equal(wav.bytes.readUInt16LE(34), 16);
  assert.equal(wav.bytes.length, 44 + preview.samples.length * 2);
  const decoded = decodeWav(Uint8Array.from(wav.bytes).buffer);
  assert.equal(decoded.sampleRate, preview.rate);
  assert.equal(decoded.samples.length, preview.samples.length);
  assert.ok(decoded.samples.every((v, i) => Math.abs(v - preview.samples[i]) <= 1 / 32767));

  const json = await download('#exportJsonBtn');
  const catalog = JSON.parse(json.bytes);
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.sounds.length, 1);
  const [entry] = catalog.sounds;
  assert.equal(entry.generatedBy, 'sound-forge');
  if (id) assert.equal(entry.id, id);
  else assert.match(entry.id, /^custom-\d+$/);
  assert.equal(json.name, entry.id + '.catalog.json');
  assert.deepEqual(entry.params, params);
  assert.equal(entry.sampleRate, preview.rate);
  const regenerated = renderBuffer(entry.params, entry.sampleRate);
  assert.equal(regenerated.length, preview.samples.length);
  assert.ok(regenerated.every((v, i) => Math.abs(v - preview.samples[i]) < 1e-6));
  console.log('ok  playback, WAV and recipe', entry.id);
}

try {
  // Exercise native Web Audio at a different output rate from the WAV.
  // Observe each started source while letting Chromium play it normally.
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor() { super({ sampleRate: 48000 }); }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      window.__source = this;
    };
  });
  await page.goto(base);
  assert.equal(await page.evaluate(async () => (await fetch(document.querySelector('link[rel=icon]').href)).status), 200);
  await checkControls(PRESETS[0].id);
  assert.deepEqual(await page.locator('.preset-btn strong').allTextContents(), PRESETS.map(p => p.name));
  const waveform = await page.evaluate(() => {
    const canvas = document.querySelector('#viz');
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    let peak = 0, tail = 0;
    for (let i = 0; i < width * height; i++) {
      if (pixels[4 * i + 1] < 100) continue; // cyan trace, excluding background
      const distance = Math.abs(Math.floor(i / width) - height / 2);
      peak = Math.max(peak, distance);
      if (i % width >= width - 5) tail = Math.max(tail, distance);
    }
    return { peak, tail };
  });
  assert.ok(waveform.peak > 20 && waveform.tail <= 2, 'Switch click should show its full decay');
  if (shots) await page.screenshot({ path: `${shots}/preview.png`, fullPage: true });

  for (const preset of PRESETS) {
    await page.getByText(preset.name, { exact: true }).click();
    const params = await checkControls(preset.id);
    assert.deepEqual(params, preset.params);
    await checkPlaybackAndDownloads(preset.id, params);
  }

  await page.locator('[data-key="frequency"] input').press('End');
  const edited = await checkControls(null);
  assert.equal(edited.frequency, 4000);
  await checkPlaybackAndDownloads(null, edited);

  await page.getByText('Laser', { exact: true }).click();
  const laser = await checkControls('laser');
  await page.click('#mutateBtn');
  const mutated = await checkControls(null);
  assert.equal(mutated.waveform, laser.waveform);
  assert.equal(mutated.seed, laser.seed);
  assert.notEqual(mutated.duration, laser.duration);
  await checkPlaybackAndDownloads(null, mutated);

  await page.click('#randomizeBtn');
  const random = await checkControls(null);
  assert.notDeepEqual(random, mutated);
  await checkPlaybackAndDownloads(null, random);
  if (shots) await page.screenshot({ path: `${shots}/after-randomize.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log('ok  controls, waveform, favicon, no audio requests or console/page/HTTP errors', page.url());
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
