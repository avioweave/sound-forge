import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, getPreset } from '../src/presets.js';
import { renderBuffer, peakAmplitude } from '../src/synth.js';

test('PRESETS is a non-empty list covering the README-stated sound categories', () => {
  assert.ok(PRESETS.length >= 6);
  const categories = new Set(PRESETS.map((p) => p.category));
  assert.ok(categories.has('switch'));
  assert.ok(categories.has('mechanism'));
  assert.ok(categories.has('alert'));
});

test('every preset has a unique id and a name', () => {
  const ids = PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of PRESETS) {
    assert.ok(p.name && p.name.length > 0, p.id);
    assert.ok(p.description && p.description.length > 0, p.id);
  }
});

test('getPreset returns the matching preset by id', () => {
  const p = getPreset('switch-click');
  assert.equal(p.name, 'Switch click');
});

test('getPreset throws for an unknown id', () => {
  assert.throws(() => getPreset('does-not-exist'));
});

test('every preset actually renders to non-silent audio', () => {
  for (const preset of PRESETS) {
    const buf = renderBuffer(preset.params, 8000);
    assert.ok(buf.length > 0, preset.id);
    assert.ok(peakAmplitude(buf) > 0.01, `${preset.id} rendered near-silent audio`);
  }
});

test('game and interface presets are distinct from each other and the aviation sounds', () => {
  for (const id of ['jump', 'hit', 'explosion', 'powerup', 'coin', 'laser', 'ui-click']) {
    assert.equal(getPreset(id).category, id === 'ui-click' ? 'interface' : 'game');
  }
  const sounds = PRESETS.map(({ params }) => Buffer.from(renderBuffer(params).buffer));
  for (let i = 0; i < sounds.length; i++) {
    assert.ok(sounds[i].length > 0 && !sounds.slice(0, i).some(b => b.equals(sounds[i])), PRESETS[i].id);
  }
});
