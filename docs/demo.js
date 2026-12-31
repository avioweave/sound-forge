// AvioWeave Sound Forge — browser demo.
// All audio here is synthesized live via Web Audio (see README "Audio
// provenance"). The pure render function in vendor/synth.js (a flat mirror
// of src/synth.js, kept identical by test/public-files.test.mjs) renders
// the exact Float32Array both for live playback (poured into an
// AudioBuffer) and for the WAV/JSON export buttons, so there is only one
// code path for "what this sound actually is."

import { renderBuffer, WAVEFORM_NAMES } from './vendor/synth.js';
import { PRESETS, getPreset } from './vendor/presets.js';
import { encodeWav } from './vendor/wav.js';
import { toCatalogEntry, toCatalogFile } from './vendor/catalog.js';

const PARAM_FIELDS = [
  { key: 'waveform', label: 'Waveform', type: 'select', options: WAVEFORM_NAMES },
  { key: 'frequency', label: 'Frequency (Hz)', type: 'range', min: 40, max: 4000, step: 1 },
  { key: 'duration', label: 'Duration (s)', type: 'range', min: 0.02, max: 2, step: 0.01 },
  { key: 'attack', label: 'Attack (s)', type: 'range', min: 0, max: 0.5, step: 0.001 },
  { key: 'decay', label: 'Decay (s)', type: 'range', min: 0, max: 0.5, step: 0.001 },
  { key: 'sustain', label: 'Sustain', type: 'range', min: 0, max: 1, step: 0.01 },
  { key: 'release', label: 'Release (s)', type: 'range', min: 0, max: 0.5, step: 0.001 },
  { key: 'sweepHz', label: 'Pitch sweep (Hz)', type: 'range', min: -1000, max: 1000, step: 1 },
  { key: 'vibratoHz', label: 'Vibrato rate (Hz)', type: 'range', min: 0, max: 20, step: 0.1 },
  { key: 'vibratoDepth', label: 'Vibrato depth', type: 'range', min: 0, max: 0.2, step: 0.005 },
  { key: 'filterHz', label: 'Low-pass cutoff (Hz)', type: 'range', min: 0, max: 8000, step: 10 },
  { key: 'noiseMix', label: 'Noise mix', type: 'range', min: 0, max: 1, step: 0.01 },
];

const presetsEl = document.getElementById('presets');
const controlsEl = document.getElementById('controls');
const playBtn = document.getElementById('playBtn');
const randomizeBtn = document.getElementById('randomizeBtn');
const exportWavBtn = document.getElementById('exportWavBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const logEl = document.getElementById('log');
const canvas = document.getElementById('viz');
const ctx2d = canvas.getContext('2d');

let audioCtx = null;
let currentPresetId = PRESETS[0].id;
let params = { ...PRESETS[0].params };
let playing = false;

function log(msg) {
  const line = document.createElement('div');
  const t = new Date().toLocaleTimeString();
  line.textContent = `[${t}] ${msg}`;
  logEl.prepend(line);
  while (logEl.childElementCount > 40) logEl.lastChild.remove();
}

function ensureAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function renderCurrentBuffer(sampleRate) {
  return renderBuffer(params, sampleRate);
}

function drawWaveform(samples) {
  const w = canvas.width;
  const h = canvas.height;
  ctx2d.clearRect(0, 0, w, h);
  ctx2d.fillStyle = '#05090f';
  ctx2d.fillRect(0, 0, w, h);
  if (!samples || samples.length === 0) return;
  ctx2d.strokeStyle = '#2de3ff';
  ctx2d.lineWidth = 1.5;
  ctx2d.beginPath();
  const mid = h / 2;
  const step = Math.max(1, Math.floor(samples.length / w));
  for (let x = 0; x < w; x++) {
    const idx = Math.min(samples.length - 1, x * step);
    const y = mid - samples[idx] * mid * 0.95;
    if (x === 0) ctx2d.moveTo(x, y);
    else ctx2d.lineTo(x, y);
  }
  ctx2d.stroke();
}

function refreshPreview() {
  const samples = renderCurrentBuffer(44100);
  drawWaveform(samples);
}

function renderControls() {
  controlsEl.innerHTML = '';
  for (const field of PARAM_FIELDS) {
    const wrap = document.createElement('label');
    wrap.className = 'control';
    wrap.dataset.key = field.key;
    const top = document.createElement('div');
    top.textContent = field.label;
    const out = document.createElement('output');
    top.appendChild(out);
    wrap.appendChild(top);

    let input;
    if (field.type === 'select') {
      input = document.createElement('select');
      for (const opt of field.options) {
        const o = document.createElement('option');
        o.value = opt;
        o.textContent = opt;
        input.appendChild(o);
      }
      input.value = params[field.key];
      out.textContent = params[field.key];
    } else {
      input = document.createElement('input');
      input.type = 'range';
      input.min = field.min;
      input.max = field.max;
      input.step = field.step;
      input.value = params[field.key] ?? field.min;
      out.textContent = formatValue(params[field.key] ?? field.min);
    }
    input.addEventListener('input', () => {
      const raw = field.type === 'select' ? input.value : Number(input.value);
      params = { ...params, [field.key]: raw };
      out.textContent = field.type === 'select' ? raw : formatValue(raw);
      refreshPreview();
    });
    wrap.appendChild(input);
    controlsEl.appendChild(wrap);
  }
}

function formatValue(v) {
  return Math.round(v * 1000) / 1000;
}

function renderPresetButtons() {
  presetsEl.innerHTML = '';
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn' + (preset.id === currentPresetId ? ' active' : '');
    const strong = document.createElement('strong');
    strong.textContent = preset.name;
    const small = document.createElement('small');
    small.textContent = preset.category;
    btn.append(strong, small);
    btn.addEventListener('click', () => selectPreset(preset.id));
    presetsEl.appendChild(btn);
  }
}

function selectPreset(id) {
  currentPresetId = id;
  params = { ...getPreset(id).params };
  renderPresetButtons();
  renderControls();
  refreshPreview();
  log(`Preset: ${getPreset(id).name}`);
}

function randomize() {
  const next = { ...params };
  for (const field of PARAM_FIELDS) {
    if (field.type !== 'range') continue;
    const r = Math.random();
    next[field.key] = field.min + r * (field.max - field.min);
  }
  next.waveform = WAVEFORM_NAMES[Math.floor(Math.random() * WAVEFORM_NAMES.length)];
  next.seed = Math.floor(Math.random() * 1e9);
  params = next;
  currentPresetId = null;
  renderPresetButtons();
  renderControls();
  refreshPreview();
  log('Randomized parameters');
}

function play() {
  ensureAudio();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const samples = renderCurrentBuffer(audioCtx.sampleRate);
  const buffer = audioCtx.createBuffer(1, samples.length, audioCtx.sampleRate);
  if (buffer.copyToChannel) buffer.copyToChannel(samples, 0);
  else buffer.getChannelData(0).set(samples);
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  playing = true;
  source.onended = () => {
    playing = false;
  };
  source.start();
  log(`Playing "${currentPresetId ? getPreset(currentPresetId).name : 'custom'}" (${params.waveform}, ${params.duration.toFixed(2)}s)`);
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportWav() {
  const samples = renderCurrentBuffer(44100);
  const wavBuffer = encodeWav(samples, 44100);
  const blob = new Blob([wavBuffer], { type: 'audio/wav' });
  const name = (currentPresetId || 'custom-sound') + '.wav';
  download(blob, name);
  log(`Exported WAV: ${name} (${wavBuffer.byteLength} bytes)`);
  return wavBuffer;
}

function exportJson() {
  const id = currentPresetId || `custom-${Date.now()}`;
  const name = currentPresetId ? getPreset(currentPresetId).name : 'Custom sound';
  const category = currentPresetId ? getPreset(currentPresetId).category : 'uncategorized';
  const entry = toCatalogEntry({ id, name, category, params });
  const json = toCatalogFile(entry);
  const blob = new Blob([json], { type: 'application/json' });
  const filename = `${id}.catalog.json`;
  download(blob, filename);
  log(`Exported catalog JSON: ${filename}`);
  return JSON.parse(json);
}

playBtn.addEventListener('click', play);
randomizeBtn.addEventListener('click', randomize);
exportWavBtn.addEventListener('click', exportWav);
exportJsonBtn.addEventListener('click', exportJson);

renderPresetButtons();
renderControls();
refreshPreview();

// Expose a small hook for the headless browser test (test/browser.mjs).
window.__soundForgeDemo = {
  isPlaying: () => playing,
  getAudioState: () => (audioCtx ? audioCtx.state : 'none'),
  getPresetId: () => currentPresetId,
  getParams: () => ({ ...params }),
  play,
  randomize,
  selectPreset,
  exportWav,
  exportJson,
};
