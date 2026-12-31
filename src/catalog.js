// Shapes a preset/params object into the catalog-entry JSON that the
// sibling `Sounds` repo (avioweave/sounds) is meant to ingest. Sounds has
// no committed schema of its own yet (it's still vision-stage — see its
// README), so this is sound-forge's own PROPOSED shape: a flat, versioned
// record with everything needed to regenerate the exact same sound again
// (full params + sampleRate), not just an opaque audio file reference.
// When Sounds publishes a real schema, reconcile this against it rather
// than assuming it will match.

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

/** Serialize one or more entries as the pretty-printed JSON file sound-forge
 * hands off for a human to drop into Sounds' own catalog directory. */
export function toCatalogFile(entries) {
  const list = Array.isArray(entries) ? entries : [entries];
  return JSON.stringify({ schemaVersion: CATALOG_SCHEMA_VERSION, sounds: list }, null, 2);
}
