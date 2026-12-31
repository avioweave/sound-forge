// Pure 16-bit PCM WAV encoder — no Web Audio, so it runs identically in
// Node (export CLI/tests) and the browser (download button). Takes the
// Float32Array produced by synth.js's renderBuffer.

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

/** Encode mono Float32 samples (range [-1, 1]) as a 16-bit PCM WAV file.
 * Returns an ArrayBuffer (wrap in Blob/Buffer at the call site — kept
 * platform-neutral so this module has zero DOM/Node-specific APIs). */
export function encodeWav(samples, sampleRate = 44100) {
  const bytesPerSample = 2;
  const blockAlign = bytesPerSample; // mono
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intSample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, intSample, true);
    offset += 2;
  }
  return buffer;
}

/** Decode a WAV ArrayBuffer produced by encodeWav back to a Float32Array —
 * used only by this package's own round-trip tests. */
export function decodeWav(buffer) {
  const view = new DataView(buffer);
  if (readString(view, 0, 4) !== 'RIFF' || readString(view, 8, 4) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE buffer');
  }
  let offset = 12;
  let dataOffset = -1;
  let dataSize = 0;
  let sampleRate = 44100;
  while (offset < view.byteLength - 8) {
    const id = readString(view, offset, 4);
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ') {
      sampleRate = view.getUint32(offset + 12, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = size;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataOffset < 0) throw new Error('No data chunk found');
  const n = dataSize / 2;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = view.getInt16(dataOffset + i * 2, true);
    out[i] = v < 0 ? v / 0x8000 : v / 0x7fff;
  }
  return { samples: out, sampleRate };
}

function readString(view, offset, length) {
  let str = '';
  for (let i = 0; i < length; i++) str += String.fromCharCode(view.getUint8(offset + i));
  return str;
}
