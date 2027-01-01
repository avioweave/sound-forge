import { WAVEFORM_NAMES } from './vendor/synth.js';

export const PARAM_FIELDS = [
  { key: 'waveform', label: 'Waveform', type: 'select', options: WAVEFORM_NAMES },
  { key: 'frequency', label: 'Frequency (Hz)', type: 'range', min: 40, max: 4000, step: 1 },
  { key: 'duration', label: 'Duration (s)', type: 'range', min: 0.02, max: 2, step: 0.001 },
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

// Choose integer slider steps, then remove floating-point rounding noise.
function valueAtStep(field, index) {
  return Number((field.min + index * field.step).toFixed(3));
}

export function randomizeParams(rng = Math.random) {
  const params = {};
  for (const field of PARAM_FIELDS) {
    if (field.type === 'select') {
      params[field.key] = field.options[Math.floor(rng() * field.options.length)];
    } else {
      const steps = Math.round((field.max - field.min) / field.step);
      params[field.key] = valueAtStep(field, Math.floor(rng() * (steps + 1)));
    }
  }
  // An instantaneous attack and decay with zero sustain would be silent.
  if (!params.attack && !params.decay && !params.sustain) params.sustain = 0.5;
  params.seed = Math.floor(rng() * 1e9);
  return params;
}

// Preserve waveform, noise seed and disabled effects. Move active sliders
// by up to 10% of their current magnitude, with a minimum of one step.
export function mutateParams(params, rng = Math.random) {
  const next = { ...params };
  for (const field of PARAM_FIELDS) {
    const value = params[field.key];
    if (field.type !== 'range' || !value) continue;
    const index = Math.round((value - field.min) / field.step);
    const last = Math.round((field.max - field.min) / field.step);
    const radius = Math.max(1, Math.floor(Math.abs(value) * 0.1 / field.step));
    const delta = 1 + Math.floor(rng() * radius);
    const up = index === 0 || value === field.step || (index < last && rng() < 0.5);
    next[field.key] = valueAtStep(field, up ? Math.min(last, index + delta) : Math.max(0, index - delta));
  }
  return next;
}
