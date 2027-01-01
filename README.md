# AvioWeave Sound Forge

<img src="icon.svg" width="72" height="72" alt="icon" align="right">

[Open the live demo](https://avioweave.github.io/sound-forge/) to design sound effects in your browser.
Sound Forge is an sfxr-style parametric synth for flight simulators, games and interfaces.
It belongs to the [AvioWeave](https://github.com/avioweave) family.

## Design a sound

Choose one of 14 starting presets. Selecting a preset again restores its original settings.

| Group | Presets |
| --- | --- |
| Switches and mechanisms | Switch click, Dial detent, Dial smooth sweep, Mechanical clunk, Servo whine |
| Alerts | Warning tone (master caution), Gear/configuration horn |
| Games | Jump, Hit, Explosion, Power-up, Coin / pickup, Laser |
| Interface | UI click |

Adjust the waveform, frequency, duration, attack, decay, sustain, release, pitch sweep,
vibrato rate and depth, low-pass cutoff and noise mix. A cutoff of 0 disables the filter.
If attack, decay and release exceed the duration, the synth shortens them proportionally.

- **Play** previews the current waveform through Web Audio.
- **Mutate** nudges nonzero sliders by up to 10% of their value, with a minimum change of
  one step. It keeps the waveform and noise seed.
- **Randomize** picks a waveform, new slider settings and a new noise seed.

Editing, mutating or randomizing clears the preset selection and marks exports as custom.

## Export a sound

**Export WAV** downloads mono 16-bit PCM at 44.1 kHz. The waveform display, playback and WAV
encoder share one rendered sample buffer. Web Audio resamples for the output device as needed.

**Export catalog JSON** downloads a Sound Forge recipe. The version 1 file contains
`schemaVersion` and a `sounds` array with one entry. Each entry includes an ID, name,
category, tags, generator, schema version, sample rate and synth parameters including the seed.
To regenerate an exported sound from the repository root with Node.js, save the file as
`switch-click.catalog.json` and run this example as an ES module.

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { renderBuffer, encodeWav } from './src/index.js';

const catalog = JSON.parse(readFileSync('switch-click.catalog.json', 'utf8'));
const { params, sampleRate } = catalog.sounds[0];
const samples = renderBuffer(params, sampleRate);
writeFileSync('regenerated.wav', new Uint8Array(encodeWav(samples, sampleRate)));
```

The demo has no JSON import control. The sibling [Sounds](https://github.com/avioweave/sounds)
library uses JavaScript catalog entries with build functions. Integrating a Sound Forge recipe
there requires an adapter.

## Audio provenance

The dependency-free renderer in `src/synth.js` generates every sample from a sine, square,
sawtooth, triangle or noise oscillator, an amplitude envelope, optional pitch sweep and
vibrato, seeded noise and a one-pole low-pass filter. No recorded audio or external samples
are shipped or fetched. The demo lives in `docs/`. Keep the copies in `docs/vendor/`
aligned with the library modules in `src/` when changing them.

## Development

Use Node.js 20 or later. Playwright is a development dependency for browser tests only.

```sh
npm ci
npm test
npx playwright install chromium
python3 -m http.server 8000 --directory docs
```

Run the browser test from another terminal. With no URL it targets the local server.

```sh
npm run test:browser
npm run test:browser -- https://avioweave.github.io/sound-forge/
```

The headless Chromium test checks native Web Audio playback, slider values, the canvas,
the favicon and actual WAV and JSON downloads. It fails on console errors, uncaught page
errors, HTTP errors and requests for sampled audio. See [AUDIT.md](AUDIT.md) for the audit findings.
