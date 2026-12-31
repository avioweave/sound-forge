import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCatalogEntry, toCatalogFile, CATALOG_SCHEMA_VERSION } from '../src/catalog.js';
import { getPreset } from '../src/presets.js';

test('toCatalogEntry builds a reproducible, versioned record', () => {
  const preset = getPreset('switch-click');
  const entry = toCatalogEntry({ id: preset.id, name: preset.name, category: preset.category, params: preset.params });
  assert.equal(entry.schemaVersion, CATALOG_SCHEMA_VERSION);
  assert.equal(entry.id, 'switch-click');
  assert.equal(entry.generatedBy, 'sound-forge');
  assert.deepEqual(entry.params, preset.params);
});

test('toCatalogEntry requires id, name, and params', () => {
  assert.throws(() => toCatalogEntry({ name: 'x', params: {} }));
  assert.throws(() => toCatalogEntry({ id: 'x', params: {} }));
  assert.throws(() => toCatalogEntry({ id: 'x', name: 'x' }));
});

test('toCatalogFile wraps one or many entries in a valid JSON document', () => {
  const preset = getPreset('mechanical-clunk');
  const entry = toCatalogEntry({ id: preset.id, name: preset.name, category: preset.category, params: preset.params });
  const json = toCatalogFile(entry);
  const parsed = JSON.parse(json);
  assert.equal(parsed.schemaVersion, CATALOG_SCHEMA_VERSION);
  assert.equal(parsed.sounds.length, 1);
  assert.equal(parsed.sounds[0].id, 'mechanical-clunk');

  const jsonMany = toCatalogFile([entry, entry]);
  assert.equal(JSON.parse(jsonMany).sounds.length, 2);
});
