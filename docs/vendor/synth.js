// Pure, Web-Audio-free synthesis engine shared by the Node library and the
// browser demo. Nothing here touches AudioContext, so the exact same code
// that renders a preview in the browser also renders the offline sample
// buffer used for WAV export and runs (and is tested) in plain Node.
//
// This is the sfxr/bfxr-style parametric model: one oscillator (or noise
// source) run through an amplitude envelope (ADSR) and an optional one-pole
// low-pass filter, with simple pitch sweep/vibrato — re-tuned by the preset
// parameter sets in presets.js toward mechanical/aviation sounds (switch
// clicks, dial detents, clunks, servo whines, warning tones) rather than
// retro game "explosion/laser/powerup" sounds.

/** Small deterministic LCG (no Math.random) so a seeded noise burst renders
 * identically every time — needed for reproducible export + tests. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const WAVEFORMS = new Set(['sine', 'square', 'sawtooth', 'triangle', 'noise']);

/** One raw oscillator sample at `phase` (0..1, wraps) for a given waveform.
 * `rng`, if given, is used for the 'noise' waveform; otherwise Math.random. */
export function oscillatorSample(waveform, phase, rng) {
  const p = phase - Math.floor(phase); // wrap to [0,1)
  switch (waveform) {
    case 'sine':
      return Math.sin(p * 2 * Math.PI);
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'sawtooth':
      return 2 * p - 1;
    case 'triangle':
      return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
    case 'noise':
      return (rng ? rng() : Math.random()) * 2 - 1;
    default:
      throw new Error(`Unknown waveform: ${waveform}`);
  }
}

/** Linear ADSR envelope value (0..1) at time `t` seconds into a sound of
 * total `duration` seconds. attack/decay/release are seconds; sustain is a
 * 0..1 level held between decay and the release tail. Clamped so a
 * misconfigured preset (attack+decay+release > duration) degrades
 * gracefully instead of going negative. */
export function adsrGainAt(t, { attack, decay, sustain, release }, duration) {
  if (t < 0) return 0;
  const releaseStart = Math.max(duration - release, attack + decay);
  if (t < attack) {
    return attack <= 0 ? 1 : t / attack;
  }
  if (t < attack + decay) {
    const decayT = decay <= 0 ? 1 : (t - attack) / decay;
    return 1 + (sustain - 1) * decayT;
  }
  if (t < releaseStart) {
    return sustain;
  }
  if (t < duration) {
    const relT = release <= 0 ? 1 : (t - releaseStart) / release;
    return sustain * (1 - relT);
  }
  return 0;
}

/** Linear pitch sweep: base frequency plus a ramp toward (base + sweepHz)
 * over the sound's duration, in Hz at time `t`. sweepHz may be negative. */
export function frequencyAt(t, { frequency, sweepHz = 0, vibratoHz = 0, vibratoDepth = 0 }, duration) {
  const swept = frequency + sweepHz * Math.min(1, t / Math.max(duration, 1e-6));
  if (vibratoHz > 0 && vibratoDepth > 0) {
    return swept * (1 + vibratoDepth * Math.sin(2 * Math.PI * vibratoHz * t));
  }
  return swept;
}

/** One-pole low-pass filter run over a whole buffer in place (simple IIR,
 * good enough for the "dull a clunk / brighten a click" kind of shaping
 * this tool needs — not a replacement for a real BiquadFilter, but it
 * behaves consistently in both Node and the browser since it's pure math). */
export function lowPassFilter(samples, sampleRate, cutoffHz) {
  if (!(cutoffHz > 0) || cutoffHz >= sampleRate / 2) return samples;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  const out = new Float32Array(samples.length);
  let prev = 0;
  for (let i = 0; i < samples.length; i++) {
    prev = prev + alpha * (samples[i] - prev);
    out[i] = prev;
  }
  return out;
}

/**
 * Render a full sound to a Float32Array of samples in [-1, 1].
 *
 * params:
 *   waveform (one of WAVEFORMS), frequency (Hz), duration (seconds),
 *   attack/decay/release (seconds), sustain (0..1), sweepHz, vibratoHz,
 *   vibratoDepth, filterHz (0 = no filtering), noiseMix (0..1, blends in a
 *   noise layer alongside the tonal oscillator — useful for a mechanical
 *   clunk's thump plus clatter), seed (for deterministic noise).
 */
export function renderBuffer(params, sampleRate = 44100) {
  const p = {
    attack: 0,
    decay: 0,
    sustain: 1,
    release: 0,
    sweepHz: 0,
    vibratoHz: 0,
    vibratoDepth: 0,
    filterHz: 0,
    noiseMix: 0,
    seed: 1,
    ...params,
  };
  if (!WAVEFORMS.has(p.waveform)) throw new Error(`Unknown waveform: ${p.waveform}`);
  if (!(p.duration > 0)) throw new Error('duration must be > 0');
  const n = Math.max(1, Math.round(p.duration * sampleRate));
  const out = new Float32Array(n);
  const rng = makeRng(p.seed);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const freq = frequencyAt(t, p, p.duration);
    phase += freq / sampleRate;
    let sample = oscillatorSample(p.waveform, phase, rng);
    if (p.noiseMix > 0 && p.waveform !== 'noise') {
      const noise = oscillatorSample('noise', 0, rng);
      sample = sample * (1 - p.noiseMix) + noise * p.noiseMix;
    }
    const env = adsrGainAt(t, p, p.duration);
    out[i] = sample * env;
  }
  return p.filterHz > 0 ? lowPassFilter(out, sampleRate, p.filterHz) : out;
}

/** Peak absolute sample value — handy for a quick "did this render produce
 * actual non-silent audio" sanity check in tests and the demo UI. */
export function peakAmplitude(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  return peak;
}

export const WAVEFORM_NAMES = Array.from(WAVEFORMS);
