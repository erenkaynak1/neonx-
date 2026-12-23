// RE:VERSE microphone (v1, 2026-12-01). Records raw samples straight from the microphone through ONE audio context
// that lives for the whole page, instead of MediaRecorder → a compressed file → decodeAudioData.
//
// Why: on iPhone the recorder writes audio/mp4 (AAC). Safari's decodeAudioData often refuses those fragmented files,
// and the fallback (play the file through a MediaElementSource) hands back silence on iOS, so a good recording ended as
// "Kayıtta ses yok" or "iPhone ses kaydı işlenemedi". A context per recording (opened and closed every turn) also runs
// into iOS's small limit of audio contexts. With raw samples there is nothing to encode or decode: the samples are
// reversed and written as a WAV directly.
//
// Also handled here:
// - the permission prompt is waited for (no 10 s timeout that failed while the prompt was still on screen)
// - iOS 16.4+ audio session: "play-and-record" while recording, "playback" after (the opponent's clip is played from
//   the loudspeaker at full volume, not quietly from the earpiece)
// - every failure comes back with a clear Turkish message and its code (NotAllowedError, ...)
// - a microphone that only delivers zeros (a muted / handed-over track) is reopened once

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
const LIVE = 1e-4;          // a live microphone always has some noise above this; a dead input gives exact zeros
const MAX_SECONDS = 25;     // a forgotten recording stops growing here
const REOPEN_MS = 4000;     // no signal for this long: the microphone is reopened once

export const isIOS = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const inAppBrowser = () => /FBAN|FBAV|Instagram|Line\/|Twitter|TikTok|Snapchat|GSA\//i.test(navigator.userAgent || '');

let ctx = null, workletReady = null;
let cur = null;   // the recording under way: { stream, source, node, sink, chunks, length, live, onLive, watch, reopened }

function audioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older Safari: no audio session API */ } }

function context() {
  if (!AC) throw coded('noaudio', nativeApp() ? 'Ses kaydı bu cihazda başlatılamadı. Uygulamayı güncelleyip tekrar dene.' : 'Bu tarayıcı ses kaydını desteklemiyor. Güncel Safari ya da Chrome ile dene.');
  if (!ctx || ctx.state === 'closed') { ctx = new AC({ latencyHint: 'interactive' }); workletReady = null; }
  return ctx;
}

// inside the iOS/Android app: no address bar or "open in Safari", the permission lives in the phone's Settings
function nativeApp() { return typeof window !== 'undefined' && (window.NEON_IN_APP === true || location.protocol === 'capacitor:' || /; wv\)/.test(navigator.userAgent || '')); }

function coded(code, message) { const e = new Error(message); e.code = code; return e; }

/** a Turkish explanation of a microphone failure, with what to do about it and the code to report */
export function micMessage(err) {
  // our own codes are strings; a DOMException also has a legacy numeric `code` (9, 8 …): use its name then
  const name = (typeof err?.code === 'string' && err.code) || err?.name || 'hata';
  const ios = isIOS();
  if (nativeApp()) {
    const settings = ios ? 'Ayarlar → NEON XI → Mikrofon' : 'Ayarlar → Uygulamalar → NEON XI → İzinler → Mikrofon';
    const app = {
      nogum: 'Mikrofon şu an açılamadı. Uygulamayı kapatıp yeniden aç, sonra tekrar dene.',
      NotAllowedError: `Mikrofon izni kapalı. ${settings} iznini aç, sonra tekrar dene.`,
      SecurityError: `Mikrofon izni kapalı. ${settings} iznini aç, sonra tekrar dene.`,
      NotSupportedError: `Mikrofon açılamadı. ${settings} iznini kontrol et, sonra tekrar dene.`,
      ctx: 'Ses sistemi başlatılamadı. Telefonun sessiz tuşunu kontrol et, uygulamayı yeniden açıp tekrar dene.',
    }[name];
    if (app) return `${app} (kod: ${name})`;
  }
  const msg = {
    nogum: inAppBrowser() || ios
      ? 'Bu tarayıcı mikrofona erişemiyor (uygulama içi tarayıcı). Sayfayı Safari\'de aç: sağ alttaki menü → “Safari\'de Aç”.'
      : 'Bu tarayıcı mikrofona erişemiyor. Güncel Chrome ya da Safari ile aç.',
    insecure: 'Mikrofon yalnızca güvenli (https) adreste çalışır.',
    noaudio: err?.message,
    NotAllowedError: ios
      ? 'Mikrofon izni kapalı. Safari\'de adres çubuğundaki “aA” → Web Sitesi Ayarları → Mikrofon → İzin Ver; ya da Ayarlar → Safari → Mikrofon → İzin Ver. Sonra tekrar dene.'
      : 'Mikrofon izni kapalı. Adres çubuğundaki kilit simgesinden bu siteye mikrofon izni ver, sonra tekrar dene.',
    SecurityError: 'Tarayıcı mikrofonu engelledi. Bu siteye mikrofon izni ver ve tekrar dene.',
    NotFoundError: 'Mikrofon bulunamadı. Kulaklık takılıysa çıkarıp tekrar dene.',
    NotSupportedError: 'Tarayıcı mikrofonu açamadı. Sayfayı Safari ya da Chrome\'da aç ve bu siteye mikrofon izni ver.',
    NotReadableError: 'Mikrofon şu an başka bir uygulamada (arama, sesli mesaj, kayıt). Onu kapatıp tekrar dene.',
    AbortError: 'Mikrofon açılırken kesildi. Tekrar dene.',
    ctx: 'Ses sistemi başlatılamadı. Telefonun sessiz tuşunu kontrol et, sayfayı yenileyip tekrar dene.',
    dead: 'Mikrofon ses vermiyor. Başka bir uygulama mikrofonu kullanıyorsa kapat, sonra tekrar dene.',
  }[name] || err?.message || 'Mikrofon açılamadı.';
  return `${msg} (kod: ${name})`;
}

async function workletNode(c) {
  if (!c.audioWorklet || typeof AudioWorkletNode === 'undefined') return null;
  if (!workletReady) {
    // the processor collects 2048 frames and posts them (posting every 128-frame block is needlessly chatty)
    const code = `class NxCap extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}
      process(inputs){const ch=inputs[0]&&inputs[0][0];if(ch){let i=0;while(i<ch.length){const k=Math.min(ch.length-i,2048-this.n);this.b.set(ch.subarray(i,i+k),this.n);this.n+=k;i+=k;if(this.n===2048){this.port.postMessage(this.b.slice(0));this.n=0}}}return true}}
      registerProcessor('nx-cap',NxCap);`;
    const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    workletReady = c.audioWorklet.addModule(url).then(() => true, () => false).finally(() => URL.revokeObjectURL(url));
  }
  if (!(await workletReady)) return null;
  try { return new AudioWorkletNode(c, 'nx-cap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); } catch { return null; }
}

function push(r, data) {
  if (cur !== r) return;
  if (r.length < MAX_SECONDS * ctx.sampleRate) { r.chunks.push(data); r.length += data.length; }
  if (!r.live) { let m = 0; for (let i = 0; i < data.length; i += 8) { const a = Math.abs(data[i]); if (a > m) m = a; } if (m > LIVE) { r.live = true; clearTimeout(r.watch); r.onLive?.(); } }
}

async function openStream() {
  if (typeof window !== 'undefined' && window.isSecureContext === false) throw coded('insecure', '');
  if (!navigator.mediaDevices?.getUserMedia) throw coded('nogum', '');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e) {
    if (e?.name === 'OverconstrainedError' || e?.name === 'TypeError') return navigator.mediaDevices.getUserMedia({ audio: true });
    throw e;
  }
}

async function connect(r, stream) {
  const c = ctx;
  r.stream = stream;
  r.source = c.createMediaStreamSource(stream);
  r.sink = c.createGain(); r.sink.gain.value = 0; r.sink.connect(c.destination);   // keeps the graph pulling, plays nothing
  const w = await workletNode(c);
  if (w) { w.port.onmessage = (ev) => push(r, ev.data); r.node = w; }
  else { const sp = c.createScriptProcessor(4096, 1, 1); sp.onaudioprocess = (ev) => push(r, new Float32Array(ev.inputBuffer.getChannelData(0))); r.node = sp; }
  r.source.connect(r.node); r.node.connect(r.sink);
}

function disconnect(r) {
  try { r.source?.disconnect(); } catch { /* already gone */ }
  try { r.node?.disconnect(); if (r.node?.port) r.node.port.onmessage = null; if (r.node) r.node.onaudioprocess = null; } catch { /* already gone */ }
  try { r.sink?.disconnect(); } catch { /* already gone */ }
  try { r.stream?.getTracks().forEach((t) => t.stop()); } catch { /* already stopped */ }
}

/**
 * Starts a recording. Call it straight from the tap (the audio context is resumed inside the user gesture).
 * onLive() fires when real sound arrives; onDead() when the microphone stays silent even after one reopen.
 */
export async function startMic({ onLive, onDead } = {}) {
  if (cur) cancelMic();
  const c = context();
  const resumed = c.resume().catch(() => {});          // inside the tap: allowed to start
  audioSession('play-and-record');
  const r = { chunks: [], length: 0, live: false, onLive, reopened: false };
  cur = r;
  let stream;
  try { stream = await openStream(); } catch (e) { if (cur === r) cur = null; audioSession('playback'); throw e; }
  if (cur !== r) { stream.getTracks().forEach((t) => t.stop()); throw coded('AbortError', ''); }
  await resumed;
  if (c.state !== 'running') { await c.resume().catch(() => {}); }
  if (c.state !== 'running') { stream.getTracks().forEach((t) => t.stop()); cur = null; audioSession('playback'); throw coded('ctx', ''); }
  await connect(r, stream);
  const arm = () => {
    r.watch = setTimeout(async () => {
      if (cur !== r || r.live) return;
      if (r.reopened) { onDead?.(); return; }
      r.reopened = true;
      try { disconnect(r); const s = await openStream(); if (cur !== r) { s.getTracks().forEach((t) => t.stop()); return; } await connect(r, s); arm(); }
      catch { onDead?.(); }
    }, REOPEN_MS);
  };
  arm();
  return { sampleRate: c.sampleRate };
}

/** stops the recording and gives back its samples (mono Float32Array) and their rate */
export function stopMic() {
  const r = cur; cur = null;
  if (!r) return { samples: new Float32Array(0), rate: ctx?.sampleRate || 48000, live: false };
  clearTimeout(r.watch);
  disconnect(r);
  audioSession('playback');
  const samples = new Float32Array(r.length); let o = 0;
  for (const ch of r.chunks) { const n = Math.min(ch.length, r.length - o); samples.set(ch.subarray(0, n), o); o += n; if (o >= r.length) break; }
  return { samples, rate: ctx.sampleRate, live: r.live };
}

export function cancelMic() { const r = cur; cur = null; if (r) { clearTimeout(r.watch); disconnect(r); audioSession('playback'); } }
export const micRecording = () => !!cur;

// ── reversing ──
export const TARGET_RATE = 16000;
export const SILENCE = 0.002;
export function peak(samples) { let m = 0; for (let i = 0; i < samples.length; i += 4) { const a = Math.abs(samples[i]); if (a > m) m = a; } return m; }

/** the samples reversed and resampled to 16 kHz (linear interpolation) */
export function reverseSamples(src, rate, target = TARGET_RATE) {
  const ratio = rate / target, length = Math.max(0, Math.floor(src.length / ratio)), out = new Float32Array(length);
  for (let i = 0; i < length; i++) { const pos = i * ratio, lo = Math.floor(pos), hi = Math.min(src.length - 1, lo + 1), f = pos - lo; out[length - 1 - i] = src[lo] * (1 - f) + src[hi] * f; }
  return out;
}

export function encodeWav(samples, rate) {
  const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}
