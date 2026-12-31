import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, decodeWav } from '../src/wav.js';
import { renderBuffer } from '../src/synth.js';

test('encodeWav produces a valid RIFF/WAVE header', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const buffer = encodeWav(samples, 44100);
  const view = new DataView(buffer);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  assert.equal(riff, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(buffer.byteLength, 44 + samples.length * 2);
});

test('encodeWav -> decodeWav round-trips samples within 16-bit quantization error', () => {
  const samples = renderBuffer({ waveform: 'sine', frequency: 440, duration: 0.05 }, 8000);
  const wav = encodeWav(samples, 8000);
  const { samples: decoded, sampleRate } = decodeWav(wav);
  assert.equal(sampleRate, 8000);
  assert.equal(decoded.length, samples.length);
  for (let i = 0; i < samples.length; i++) {
    assert.ok(Math.abs(decoded[i] - samples[i]) < 1e-3, `sample ${i}: ${decoded[i]} vs ${samples[i]}`);
  }
});

test('encodeWav clamps out-of-range samples instead of overflowing', () => {
  const wav = encodeWav(new Float32Array([5, -5]), 44100);
  const { samples } = decodeWav(wav);
  assert.ok(samples[0] <= 1 && samples[0] > 0.9);
  assert.ok(samples[1] >= -1 && samples[1] < -0.9);
});

test('decodeWav rejects a non-WAV buffer', () => {
  assert.throws(() => decodeWav(new ArrayBuffer(10)));
});
