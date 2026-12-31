# AvioWeave Sound Forge

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


A browser sound-effects generator for AvioWeave, in the spirit of sfxr/bfxr but aimed at aviation and sim sounds.

Part of the [AvioWeave](https://github.com/avioweave) family.

## Vision
sfxr-style parametric synthesis (oscillators, envelopes, filters, noise) re-tuned for the kinds of sounds
[Sounds](https://github.com/avioweave/sounds) needs that are hard to license or record well: switch clicks,
dial detents vs. smooth sweeps, mechanical clunks, servo whines, warning tones. Exports to Sounds' catalog
format directly. A generation tool, not a sample library — Sounds is the library, this is how new entries
get made when a real recording isn't practical or licensable.

## Demo

**[Live demo →](https://avioweave.github.io/sound-forge/)** — a working parametric sound designer: pick one
of seven starting presets (switch click, dial detent, dial smooth sweep, mechanical clunk, servo whine,
warning tone, gear/configuration horn), tweak waveform/envelope/sweep/filter/noise sliders, preview the
result, and export it as a WAV file or as a catalog JSON entry for the sibling `Sounds` repo.

Source: `src/` is the small Node-testable library (pure oscillator/envelope/filter math, WAV encoding,
catalog-entry shaping — no Web Audio, no DOM); `docs/` is the GitHub Pages demo, which vendors flat copies
of those same modules (`docs/vendor/`) so the published site has no cross-boundary imports and the live
preview/export path runs through the *exact same* render function the library ships.

Tests: `npm test` (`node --test`, 38 cases covering the oscillator/envelope/filter math, every preset
actually rendering non-silent audio, WAV encode/decode round-tripping, and catalog-entry shaping) and
`npm run test:browser` (headless Playwright against the live demo page, 16 checks: preset switching,
slider control, a real `AudioBuffer` getting created and started on Play with genuinely non-silent sample
data, the waveform-preview canvas drawing, randomize, both export buttons producing real RIFF/WAVE bytes
and a schema-versioned catalog JSON file, and no third-party audio-file network requests).

### Audio provenance

**Every sound is synthesized live** by a pure, dependency-free render function (`src/synth.js`): one
oscillator (sine/square/sawtooth/triangle/noise) with linear ADSR envelope, optional linear pitch sweep
and vibrato, an optional noise layer blended in, and a one-pole low-pass filter — no sample playback. The
browser demo pours that same `Float32Array` into a Web Audio `AudioBuffer` for the Play button and into a
16-bit PCM WAV for the Export WAV button, so the live preview and the exported file are provably the same
render, not two independent code paths.

No audio *files* (sampled, recorded, or third-party) are loaded, fetched, or shipped anywhere in this
repo — checked by `test/public-files.test.mjs`, which fails the suite if any `.mp3/.wav/.ogg/.m4a/.flac`
file is ever committed, or if `demo.js` ever fetches or `decodeAudioData`s one.

### Proposed catalog export format

`Sounds` (the sibling library repo) has no committed catalog schema yet — it's still vision-stage. Until
it publishes one, Sound Forge exports a self-describing JSON shape (`src/catalog.js`) with everything
needed to regenerate the exact sound again, not just an opaque reference:

```json
{
  "schemaVersion": 1,
  "sounds": [
    {
      "schemaVersion": 1,
      "id": "switch-click",
      "name": "Switch click",
      "category": "switch",
      "tags": [],
      "generatedBy": "sound-forge",
      "sampleRate": 44100,
      "params": { "waveform": "square", "frequency": 1400, "duration": 0.06, "...": "..." }
    }
  ]
}
```

When `Sounds` defines its own real schema, reconcile this against it rather than assuming it matches.
