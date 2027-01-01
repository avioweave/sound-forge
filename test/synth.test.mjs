import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeRng,
  oscillatorSample,
  adsrGainAt,
  frequencyAt,
  lowPassFilter,
  renderBuffer,
  peakAmplitude,
  WAVEFORM_NAMES,
} from '../src/synth.js';

test('makeRng is deterministic for a given seed', () => {
  const a = makeRng(42);
  const b = makeRng(42);
  const seqA = [a(), a(), a()];
  const seqB = [b(), b(), b()];
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

test('oscillatorSample: sine/square/sawtooth/triangle stay in [-1, 1] and wrap phase', () => {
  for (const wf of ['sine', 'square', 'sawtooth', 'triangle']) {
    for (let i = 0; i <= 10; i++) {
      const phase = i / 10 + 7; // offset to prove wrapping works
      const v = oscillatorSample(wf, phase);
      assert.ok(v >= -1 - 1e-9 && v <= 1 + 1e-9, `${wf} at phase ${phase} -> ${v}`);
    }
  }
});

test('oscillatorSample: square is a hard two-level wave', () => {
  assert.equal(oscillatorSample('square', 0.1), 1);
  assert.equal(oscillatorSample('square', 0.6), -1);
});

test('oscillatorSample: noise uses the provided rng, not Math.random, when given', () => {
  const rng = makeRng(7);
  const direct = makeRng(7)();
  const sample = oscillatorSample('noise', 0, makeRng(7));
  assert.equal(sample, direct * 2 - 1);
});

test('oscillatorSample: unknown waveform throws', () => {
  assert.throws(() => oscillatorSample('bogus', 0));
});

test('WAVEFORM_NAMES includes all five supported types', () => {
  for (const wf of ['sine', 'square', 'sawtooth', 'triangle', 'noise']) {
    assert.ok(WAVEFORM_NAMES.includes(wf));
  }
});

test('adsrGainAt: attack ramps 0 -> 1', () => {
  const env = { attack: 0.1, decay: 0.1, sustain: 0.5, release: 0.1 };
  assert.equal(adsrGainAt(0, env, 1), 0);
  assert.ok(Math.abs(adsrGainAt(0.05, env, 1) - 0.5) < 1e-9);
  assert.ok(Math.abs(adsrGainAt(0.1, env, 1) - 1) < 1e-9);
});

test('adsrGainAt: decay ramps 1 -> sustain level', () => {
  const env = { attack: 0, decay: 0.2, sustain: 0.4, release: 0 };
  assert.ok(Math.abs(adsrGainAt(0.1, env, 1) - 0.7) < 1e-9);
  assert.ok(Math.abs(adsrGainAt(0.2, env, 1) - 0.4) < 1e-9);
});

test('adsrGainAt: sustain holds flat between decay end and release start', () => {
  const env = { attack: 0.01, decay: 0.01, sustain: 0.6, release: 0.01 };
  assert.equal(adsrGainAt(0.5, env, 1), 0.6);
});

test('adsrGainAt: release ramps sustain -> 0, and clamps past duration', () => {
  const env = { attack: 0, decay: 0, sustain: 1, release: 0.2 };
  assert.ok(Math.abs(adsrGainAt(0.9, env, 1) - 0.5) < 1e-9);
  assert.equal(adsrGainAt(1.5, env, 1), 0);
  assert.equal(adsrGainAt(-1, env, 1), 0);
});

test('adsrGainAt: degrades gracefully when attack+decay+release exceeds duration', () => {
  const env = { attack: 0.5, decay: 0.5, sustain: 0.5, release: 0.5 };
  for (let t = 0; t <= 1; t += 0.1) {
    const v = adsrGainAt(t, env, 1);
    assert.ok(v >= -1e-9 && v <= 1 + 1e-9, `t=${t} -> ${v}`);
  }
});

test('frequencyAt: linear sweep reaches base+sweepHz at the end of duration', () => {
  const v0 = frequencyAt(0, { frequency: 440, sweepHz: 220 }, 1);
  const v1 = frequencyAt(1, { frequency: 440, sweepHz: 220 }, 1);
  assert.ok(Math.abs(v0 - 440) < 1e-9);
  assert.ok(Math.abs(v1 - 660) < 1e-9);
});

test('frequencyAt: vibrato oscillates around the swept base', () => {
  const params = { frequency: 440, vibratoHz: 5, vibratoDepth: 0.1 };
  const samples = [];
  for (let t = 0; t < 1; t += 0.01) samples.push(frequencyAt(t, params, 1));
  assert.ok(Math.max(...samples) > 440);
  assert.ok(Math.min(...samples) < 440);
});

test('lowPassFilter: passes through unchanged when cutoff is 0/invalid', () => {
  const samples = new Float32Array([1, -1, 1, -1]);
  assert.equal(lowPassFilter(samples, 44100, 0), samples);
});

test('lowPassFilter: smooths a square wave (reduces high-frequency energy)', () => {
  const n = 4410;
  const square = new Float32Array(n);
  for (let i = 0; i < n; i++) square[i] = i % 100 < 50 ? 1 : -1;
  const filtered = lowPassFilter(square, 44100, 500);
  let squareVariation = 0;
  let filteredVariation = 0;
  for (let i = 1; i < n; i++) {
    squareVariation += Math.abs(square[i] - square[i - 1]);
    filteredVariation += Math.abs(filtered[i] - filtered[i - 1]);
  }
  assert.ok(filteredVariation < squareVariation);
});

test('renderBuffer: produces the expected sample count for sampleRate*duration', () => {
  const buf = renderBuffer({ waveform: 'sine', frequency: 440, duration: 0.5 }, 1000);
  assert.equal(buf.length, 500);
});

test('renderBuffer: non-silent output for a plain tone', () => {
  const buf = renderBuffer({ waveform: 'sine', frequency: 440, duration: 0.2, attack: 0, decay: 0, sustain: 1, release: 0 }, 8000);
  assert.ok(peakAmplitude(buf) > 0.5);
});

test('renderBuffer: noiseMix blends noise into a tonal waveform without erroring', () => {
  const buf = renderBuffer({ waveform: 'square', frequency: 300, duration: 0.1, noiseMix: 0.5, seed: 1 }, 8000);
  assert.equal(buf.length, 800);
  assert.ok(peakAmplitude(buf) > 0);
});

test('renderBuffer: same seed renders byte-identical output (determinism)', () => {
  const params = { waveform: 'noise', frequency: 200, duration: 0.05, seed: 99 };
  const a = renderBuffer(params, 4000);
  const b = renderBuffer(params, 4000);
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('renderBuffer: rejects unknown waveform and non-positive duration', () => {
  assert.throws(() => renderBuffer({ waveform: 'bogus', frequency: 1, duration: 1 }));
  assert.throws(() => renderBuffer({ waveform: 'sine', frequency: 1, duration: 0 }));
});

test('peakAmplitude: 0 for silence, 1 for a full-scale sample', () => {
  assert.equal(peakAmplitude(new Float32Array([0, 0, 0])), 0);
  assert.equal(peakAmplitude(new Float32Array([0.2, -1, 0.5])), 1);
});

test('oversized envelopes fit all stages and release to zero before playback stops', () => {
  const env = { attack: 0.2, decay: 0.2, sustain: 0.6, release: 0.2 };
  const duration = 0.03;
  assert.ok(Math.abs(adsrGainAt(0.01, env, duration) - 1) < 1e-9);
  assert.ok(Math.abs(adsrGainAt(0.025, env, duration) - 0.3) < 1e-9);
  assert.equal(adsrGainAt(duration, env, duration), 0);
  const samples = renderBuffer({ ...env, duration, frequency: 440, waveform: 'square' });
  assert.ok(Math.abs(samples.at(-1)) < 0.002);
});
