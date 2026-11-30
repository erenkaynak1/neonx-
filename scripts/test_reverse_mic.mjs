// RE:VERSE microphone (side-games/reverse-xi/reverse-mic-v1.js): reversing + WAV are exact, every failure has a clear
// message with its code, and the game no longer goes through MediaRecorder / decodeAudioData (the iPhone failure path)
// nor runs the speech recogniser next to the recording on iPhone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reverseSamples, encodeWav, micMessage, peak, SILENCE, TARGET_RATE } from '../side-games/reverse-xi/reverse-mic-v1.js';

// reversed and resampled: 48 kHz ramp → 16 kHz, last sample first
const src = Float32Array.from({ length: 4800 }, (_, i) => i / 4800);
const out = reverseSamples(src, 48000, TARGET_RATE);
assert.equal(out.length, 1600, 'a tenth of a second at 16 kHz');
assert.ok(out[0] > out[out.length - 1], 'reversed');
assert.ok(Math.abs(out[out.length - 1]) < 1e-6 && Math.abs(out[0] - src[4797]) < 1e-3, 'end and start swapped');
assert.equal(reverseSamples(new Float32Array(0), 48000).length, 0);

// WAV: RIFF header, 16-bit mono, the given rate
const wav = encodeWav(out, TARGET_RATE), v = new DataView(await wav.arrayBuffer());
assert.equal(wav.type, 'audio/wav');
assert.equal(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF');
assert.equal(v.getUint16(22, true), 1, 'mono'); assert.equal(v.getUint32(24, true), 16000); assert.equal(v.getUint16(34, true), 16);
assert.equal(v.getUint32(40, true), out.length * 2, 'data size');

// silence check
assert.ok(peak(new Float32Array(1000)) < SILENCE && peak(Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i))) > SILENCE);

// every failure: a Turkish message with the code to report; a DOMException's numeric legacy code is not used
for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError', 'SecurityError', 'AbortError']) {
  const m = micMessage({ name, code: 9 });
  assert.ok(m.includes(`(kod: ${name})`) && m.length > 30, name);
}
for (const code of ['nogum', 'ctx', 'dead', 'insecure']) assert.ok(micMessage({ code }).includes(`(kod: ${code})`), code);

// the game uses it: no MediaRecorder / decodeAudioData path, no speech recogniser next to the recording on iPhone
const js = readFileSync('side-games/reverse-xi/reverse-xi.js', 'utf8');
assert.ok(/from '\.\/reverse-mic-v1\.js\?v=\d+'/.test(js), 'reverse-xi.js imports the microphone module');
assert.ok(!/new MediaRecorder|decodeAudioData|createMediaElementSource/.test(js), 'no recorder file / decode path left');
assert.ok(js.includes('!isIOS()&&(window.SpeechRecognition'), 'no speech recogniser during the recording on iPhone');
const startAt = js.indexOf('async function startManualRecording'), firstAwait = js.indexOf('await', startAt), startMicAt = js.indexOf('startMic(', startAt);
assert.ok(startMicAt > 0 && startMicAt < firstAwait, 'the microphone starts before the first await (inside the tap)');
console.log('reverse mic ok · raw samples reversed to a 16 kHz WAV, clear error messages, no MediaRecorder/decode path, no recogniser next to the recording on iPhone');
