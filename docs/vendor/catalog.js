// Sound Forge's own versioned recipe format. The sibling Sounds library
// defines its catalog in JavaScript. Integrating a recipe there requires
// an adapter or a build function.

export const CATALOG_SCHEMA_VERSION = 1;

/**
 * Build one catalog entry for a named sound.
 * `params` is the exact render params (see synth.js renderBuffer) so the
 * entry is fully reproducible without re-deriving slider values by hand.
 */
export function toCatalogEntry({ id, name, category, params, sampleRate = 44100, tags = [] }) {
  if (!id) throw new Error('catalog entry needs an id');
  if (!name) throw new Error('catalog entry needs a name');
  if (!params) throw new Error('catalog entry needs params');
  return {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    id,
    name,
    category: category || 'uncategorized',
    tags,
    generatedBy: 'sound-forge',
    sampleRate,
    params,
  };
}

/** Serialize one or more recipes as a pretty-printed JSON file. */
export function toCatalogFile(entries) {
  const list = Array.isArray(entries) ? entries : [entries];
  return JSON.stringify({ schemaVersion: CATALOG_SCHEMA_VERSION, sounds: list }, null, 2);
}
