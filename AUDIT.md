# Sound Forge audit

## Live baseline at eb7f5a4

Headless Chromium loaded the [Pages demo](https://avioweave.github.io/sound-forge/)
without console or page errors. The HTML, modules and favicon returned HTTP 200.
The default Switch click played through native Web Audio. The download contained
2,646 mono samples at 44.1 kHz in a 5,336-byte 16-bit PCM WAV. The JSON download
contained the correct preset parameters and seed.

All 39 original Node tests passed. The original browser script passed its 16 checks
after installing the undeclared Playwright dependency. It replaced Web Audio with
a mock, called export functions directly and only logged console errors.

## Findings and fixes

- The seven aviation presets included a physical switch click and mechanical clunk.
  Added dedicated Jump, Hit, Explosion, Power-up, Coin / pickup, Laser and UI click sounds.
- Randomize changed the sound but generated values between slider steps. It now uses
  valid steps. Added Mutate for small variations that preserve the waveform and seed.
- Dial detent rendered for 45 ms while its slider snapped to 50 ms. Presets without
  pitch sweep displayed −1000 Hz while rendering at zero sweep. Both controls now
  agree with the renderer. Manual edits clear the original preset ID before export.
- The waveform skipped the end of some sounds. It now covers the entire buffer.
  Overlong envelopes now fit the duration so a requested release can finish.
- Playback previously rendered at the device rate, which could change seeded noise
  relative to the WAV. Playback, visualization and export now share a 44.1 kHz render.
- The browser test now checks real downloads and native playback with a 48 kHz output
  context. It compares the WAV with the preview within PCM quantization error and
  regenerates each sound from its downloaded recipe. The README gives setup commands.

## Scope

All seven additions use parametric synthesis. No recorded assets were needed.
The browser checks establish sample content and playback behavior, without a subjective
listening assessment or a check of physical speaker output.

The JSON is a Sound Forge recipe. The sibling Sounds catalog uses JavaScript build
functions. Direct import there would require integration work in that library.

## Cross-repo audit addendum (sounds / sound-forge / airwaves, 2027-01-01)

Re-verified live: `npm test` (43/43) and `npm run test:browser` (16 checks against both
`localhost` and the live Pages URL) pass cleanly. One flaky run during this pass timed out
waiting for a `download` event mid-preset-loop; re-run with a longer timeout and in isolation
confirmed every download actually fires in well under 100ms — the timeout was local machine
contention (several `http.server` instances + concurrent npm installs running at once during
this audit), not a product bug. No code change made for it.

**Overlap:** this repo's `src/synth.js` is a deliberately AudioContext-free, pure sample-array
renderer (so one function backs live preview, WAV export, and Node tests). `avioweave/sounds`'
`src/engine.js` instead builds live `AudioContext` node graphs (native `BiquadFilterNode`,
oscillator nodes) directly. Both are correct for what each needs, but the underlying *math*
(oscillator waveform shapes, ADSR envelope curve) is conceptually the same in both places,
re-implemented twice. Flagging as a possible future extraction (a shared, AudioContext-free
waveform/envelope-math package) — not acted on without Lewis's sign-off, since it would touch
both repos' tested internals. See `avioweave/sounds/AUDIT.md` for the fuller writeup.

**Consumer adoption:** this repo is a generation tool, not something `parks`/`emergency-services`/
`carnival` would import directly — no adoption gap applies to it directly. Checked anyway: none
of those three repos reference `@avioweave/sound-forge` or `@avioweave/sounds`.
