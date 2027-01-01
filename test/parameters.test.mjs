import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARAM_FIELDS, randomizeParams, mutateParams } from '../docs/parameters.js';
import { makeRng, PRESETS, renderBuffer, peakAmplitude } from '../src/index.js';

const sliders = PARAM_FIELDS.filter(field => field.type === 'range');

function checkSliders(params) {
  for (const { key, min, max, step } of sliders) {
    const value = params[key] ?? 0;
    assert.ok(value >= min && value <= max, key);
    const steps = (value - min) / step;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-8, key);
  }
}

test('randomize uses representable slider values, including at both limits', () => {
  const rng = makeRng(123);
  for (const draw of [() => 0, () => 1 - Number.EPSILON, rng]) {
    const params = randomizeParams(draw);
    checkSliders(params);
    assert.ok(Number.isInteger(params.seed));
    assert.ok(peakAmplitude(renderBuffer(params)) > 0);
  }
  for (let i = 0; i < 100; i++) checkSliders(randomizeParams(rng));
});

test('mutate makes small, bounded changes without modifying a preset or enabling effects', () => {
  const rng = makeRng(456);
  for (const { params } of PRESETS) {
    const original = { ...params };
    for (const draw of [() => 0, () => 1 - Number.EPSILON, rng]) {
      const next = mutateParams(params, draw);
      checkSliders(next);
      assert.equal(next.seed, params.seed);
      assert.equal(next.waveform, params.waveform);
      assert.notEqual(next.duration, params.duration);
      for (const { key, step } of sliders) {
        if (!params[key]) assert.equal(next[key], params[key], key);
        else assert.ok(Math.abs(next[key] - params[key]) <= Math.max(step, Math.abs(params[key]) * 0.1) + 1e-9, key);
      }
      assert.deepEqual(params, original);
    }
  }
});
