import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

test('docs/ exists with the Pages demo entrypoints', () => {
  assert.ok(fs.existsSync(path.join(repoRoot, 'docs/index.html')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'docs/demo.js')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'docs/.nojekyll')), 'Pages must not run Jekyll on docs/');
});

test('favicon is served from inside docs/, not a cross-boundary ../icon.svg', () => {
  // Pages publishes docs/ as the site ROOT, so a relative "../icon.svg" in
  // docs/index.html resolves OUTSIDE the published tree (the org root, not
  // this repo) and 404s / shows the wrong icon. Mirror the icon into docs/.
  const html = fs.readFileSync(path.join(repoRoot, 'docs/index.html'), 'utf8');
  assert.doesNotMatch(html, /href="\.\.\/icon\.svg"/);
  assert.match(html, /href="\.\/icon\.svg"/);
  assert.ok(fs.existsSync(path.join(repoRoot, 'docs/icon.svg')));
});

test('index.html loads demo.js and never references a real audio file', () => {
  const html = fs.readFileSync(path.join(repoRoot, 'docs/index.html'), 'utf8');
  assert.match(html, /src="\.\/demo\.js"/);
  assert.doesNotMatch(html, /\.(mp3|ogg|m4a|flac)/i, 'no sampled audio file should ever be referenced');
});

test('demo.js never fetches/loads a real audio file either', () => {
  const js = fs.readFileSync(path.join(repoRoot, 'docs/demo.js'), 'utf8');
  // mp3/ogg/m4a/flac have zero legitimate occurrences anywhere in this repo.
  assert.doesNotMatch(js, /\.(mp3|ogg|m4a|flac)(?![a-z])/i);
  // '.wav' is expected ONLY as the literal export filename this tool writes
  // out (`<id>.wav`) and via the encodeWav() helper name — never as a fetch
  // or decodeAudioData target, which would mean loading a sampled file.
  assert.doesNotMatch(js, /fetch\([^)]*\.wav/i);
  assert.doesNotMatch(js, /decodeAudioData/, 'decodeAudioData would mean loading a sampled file, not synthesis');
});

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

test('vendored docs/vendor copies stay logic-identical to their src/ source of truth', () => {
  const names = ['synth.js', 'presets.js', 'wav.js', 'catalog.js'];
  for (const name of names) {
    const srcBody = stripComments(fs.readFileSync(path.join(repoRoot, 'src', name), 'utf8'));
    const vendorBody = stripComments(fs.readFileSync(path.join(repoRoot, 'docs/vendor', name), 'utf8'));
    assert.equal(vendorBody, srcBody, `docs/vendor/${name} has drifted from src/${name} — re-mirror it`);
  }
});

test('repo ships no binary/sampled audio assets at all', () => {
  const exts = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac']);
  const offenders = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (exts.has(path.extname(entry.name).toLowerCase())) offenders.push(full);
    }
  })(repoRoot);
  assert.deepEqual(offenders, [], `found sampled audio files, not allowed: ${offenders.join(', ')}`);
});
