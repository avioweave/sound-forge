// The waveform, Web Audio source and WAV encoder share one rendered buffer.
import { renderBuffer } from './vendor/synth.js';
import { PRESETS, getPreset } from './vendor/presets.js';
import { encodeWav } from './vendor/wav.js';
import { toCatalogEntry, toCatalogFile } from './vendor/catalog.js';
import { PARAM_FIELDS, mutateParams, randomizeParams } from './parameters.js';

const SAMPLE_RATE = 44100;
const presetsEl = document.getElementById('presets');
const controlsEl = document.getElementById('controls');
const playBtn = document.getElementById('playBtn');
const mutateBtn = document.getElementById('mutateBtn');
const randomizeBtn = document.getElementById('randomizeBtn');
const exportWavBtn = document.getElementById('exportWavBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const logEl = document.getElementById('log');
const canvas = document.getElementById('viz');
const ctx2d = canvas.getContext('2d');

let audioCtx = null;
let currentPresetId = PRESETS[0].id;
let params = { ...PRESETS[0].params };
let samples;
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

function refreshPreview() {
  samples = renderBuffer(params, SAMPLE_RATE);
  const w = canvas.width;
  const h = canvas.height;
  ctx2d.clearRect(0, 0, w, h);
  ctx2d.fillStyle = '#05090f';
  ctx2d.fillRect(0, 0, w, h);
  ctx2d.strokeStyle = '#2de3ff';
  ctx2d.lineWidth = 1.5;
  ctx2d.beginPath();
  const mid = h / 2;
  // Cover the entire sound and keep short peaks between display pixels.
  for (let x = 0; x < w; x++) {
    const start = Math.floor(x * samples.length / w);
    const end = Math.floor((x + 1) * samples.length / w);
    let low = samples[start];
    let high = low;
    for (let i = start + 1; i < end; i++) {
      low = Math.min(low, samples[i]);
      high = Math.max(high, samples[i]);
    }
    ctx2d.lineTo(x, mid - high * mid * 0.95);
    ctx2d.lineTo(x, mid - low * mid * 0.95);
  }
  ctx2d.stroke();
}

function clearPreset() {
  currentPresetId = null;
  presetsEl.querySelector('.active')?.classList.remove('active');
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
      input.value = params[field.key] ?? 0;
      out.textContent = formatValue(params[field.key] ?? 0);
    }
    input.addEventListener('input', () => {
      const raw = field.type === 'select' ? input.value : Number(input.value);
      clearPreset();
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
    btn.title = preset.description;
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

function applyVariation(next, message) {
  clearPreset();
  params = next;
  renderControls();
  refreshPreview();
  log(message);
}

function randomize() {
  applyVariation(randomizeParams(), 'Randomized parameters');
}

function mutate() {
  applyVariation(mutateParams(params), 'Mutated parameters');
}

function play() {
  ensureAudio();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const buffer = audioCtx.createBuffer(1, samples.length, SAMPLE_RATE);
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
  log(`Playing "${currentPresetId ? getPreset(currentPresetId).name : 'custom'}" (${params.waveform}, ${params.duration.toFixed(3)}s)`);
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
  const wavBuffer = encodeWav(samples, SAMPLE_RATE);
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
  const entry = toCatalogEntry({ id, name, category, params, sampleRate: SAMPLE_RATE });
  const json = toCatalogFile(entry);
  const blob = new Blob([json], { type: 'application/json' });
  const filename = `${id}.catalog.json`;
  download(blob, filename);
  log(`Exported catalog JSON: ${filename}`);
  return JSON.parse(json);
}

playBtn.addEventListener('click', play);
mutateBtn.addEventListener('click', mutate);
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
  mutate,
  selectPreset,
  exportWav,
  exportJson,
};
