const SETTINGS_KEY = 'neon-xi-settings-v1';
let context;
let crowdNoise;

// Stadium sounds (ElevenLabs Sound Effects v3, loudness-normalised): the crowd bed loops for the whole match and the
// stands react to the moments. The referee's whistles stay synthesised below; until a recording has loaded (or if
// it fails), the old filtered-noise crowd stands in.
const CROWD_FILES = {
  bed: 'tribun-ambiyans.mp3', goal: 'tribun-gol.mp3', miss: 'tribun-kacti.mp3', save: 'tribun-kurtaris.mp3',
  corner: 'tribun-korner.mp3', foul: 'tribun-faul.mp3', yellow: 'tribun-sari-kart.mp3', red: 'tribun-kirmizi-kart.mp3',
  full_time: 'tribun-mac-sonu.mp3', kick: 'sut.mp3',
};
const CROWD_GAIN = { goal: 0.62, miss: 0.4, save: 0.38, corner: 0.3, foul: 0.26, yellow: 0.34, red: 0.42, full_time: 0.5 };
const BED_GAIN = 0.14;   // the old 120 s recording played at 0.18 and was 2.4 dB quieter than this one
const crowdBuffers = new Map();
let crowdLoading = null;
const bed = { want: false, volume: 0, source: null, gain: null, tone: null, tension: 0 };
// calm play: quieter and duller than before; a ball in front of goal: louder and brighter, as a stand gets to its feet
// (11 dB between the two: the recording itself wanders by 8 dB, a smaller rise could not be heard over it)
const swell = () => ({ gain: BED_GAIN * (0.6 + 1.6 * bed.tension), tone: 1500 * 7 ** bed.tension });

function level(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) / 100 : fallback;
}

export function matchSoundLevels() {
  let settings;
  try { settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { settings = {}; }
  return { master: level(settings?.masterVolume, 0.85), effects: level(settings?.eventVolume, 1) };
}

export function unlockMatchSounds() {
  const { master, effects } = matchSoundLevels();
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContext || !master || !effects) return;
  context ||= new AudioContext();
  if (context.state !== 'running') context.resume().catch(() => {});
  loadCrowd();
}
// The match stands still in the background; so does its sound engine
globalThis.document?.addEventListener?.('visibilitychange', () => {
  if (!context) return;
  if (document.hidden) context.suspend().catch(() => {}); else context.resume().catch(() => {});
});

function loadCrowd() {
  if (crowdLoading || !context) return crowdLoading;
  crowdLoading = Promise.all(Object.entries(CROWD_FILES).map(([name, file]) =>
    fetch(new URL('../../../side-games/audio/' + file, import.meta.url))
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .then((data) => data && context.decodeAudioData(data))
      .then((buffer) => { if (buffer) crowdBuffers.set(name, buffer); })
      .catch(() => {})))
    .then(() => applyBed());
  return crowdLoading;
}

// The crowd bed: a Web Audio loop (an <audio loop> leaves a gap at every turn of an mp3). volume 0 stops it.
export function setCrowdBed(on, volume = 1) {
  bed.want = !!on && volume > 0;
  bed.volume = volume;
  applyBed();
}

function applyBed() {
  if (!context) return;
  const buffer = crowdBuffers.get('bed');
  const now = context.currentTime;
  if (bed.want && buffer && context.state !== 'closed') {
    const target = swell();
    if (!bed.source) {
      bed.gain = context.createGain();
      bed.gain.gain.setValueAtTime(0, now);
      bed.tone = context.createBiquadFilter();
      bed.tone.type = 'lowpass';
      bed.tone.frequency.setValueAtTime(target.tone, now);
      bed.source = context.createBufferSource();
      bed.source.buffer = buffer;
      bed.source.loop = true;
      bed.source.connect(bed.tone).connect(bed.gain).connect(context.destination);
      bed.source.start(now, Math.random() * buffer.duration);   // not the same seconds at every kick-off
    }
    bed.gain.gain.cancelScheduledValues(now);
    bed.gain.gain.setValueAtTime(bed.gain.gain.value, now);
    bed.gain.gain.linearRampToValueAtTime(target.gain * bed.volume, now + 0.6);
  } else if (!bed.want && bed.source) {
    const { source, gain } = bed;
    bed.source = bed.gain = bed.tone = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.35);
    source.stop(now + 0.4);
  }
}

/** How close the play is to a goal (0 … 1, kamera.mjs): the stands rise quickly and settle slowly. */
export function setCrowdTension(x) {
  const v = Math.round(Math.min(1, Math.max(0, x)) * 20) / 20;
  if (v === bed.tension) return;
  const rising = v > bed.tension;
  bed.tension = v;
  if (!bed.source || !context || context.state === 'closed') return;
  const now = context.currentTime, t = swell();
  bed.gain.gain.cancelScheduledValues(now);
  bed.gain.gain.setTargetAtTime(t.gain * bed.volume, now, rising ? 0.35 : 1.1);
  bed.tone.frequency.cancelScheduledValues(now);
  bed.tone.frequency.setTargetAtTime(t.tone, now, rising ? 0.35 : 1.1);
}

// A foot on the ball: the recorded shot, lighter and shorter. far: metres the ball is played; slow: pace of the film.
let lastKick = -1;
export function playKick(far = 15, slow = 1) {
  if (document.hidden || context?.state !== 'running') return;
  const { master, effects } = matchSoundLevels(), buffer = crowdBuffers.get('kick'), now = context.currentTime;
  if (!buffer || !(master * effects) || now - lastKick < 0.09) return;
  lastKick = now;
  const k = Math.min(1, Math.max(0, (far - 6) / 34));             // a tap … a long ball
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = (1.7 - 0.4 * k) * slow;
  gain.gain.setValueAtTime((0.12 + 0.17 * k) * master * effects, now);
  gain.gain.setTargetAtTime(0, now + 0.07, 0.03);
  source.connect(gain).connect(context.destination);
  source.start(now);
  source.stop(now + 0.25);
}

const patterns = {
  kickoff: [[0, 0.25, 2280]],
  foul: [[0, 0.18, 2570]],
  offside: [[0, 0.13, 2380], [0.18, 0.16, 2460]],
  half_time: [[0, 0.14, 2330], [0.22, 0.26, 2290]],
  full_time: [[0, 0.13, 2330], [0.22, 0.13, 2330], [0.44, 0.32, 2230]],
  goal: [[0, 0.24, 2330]],
  yellow: [[0.19, 0.18, 370]],
  red: [[0.19, 0.27, 240]],
};
const crowdEvents = { goal: [0.8, 820], corner: [0.22, 550], save: [0.32, 1250], miss: [0.43, 460] };
const crowdKind = { corner_short: 'corner', post: 'miss' };

function whistle(time, duration, frequency, volume) {
  const tone = context.createOscillator();
  const gain = context.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(frequency, time);
  tone.frequency.linearRampToValueAtTime(frequency * 0.95, time + duration);
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.022);
  gain.gain.linearRampToValueAtTime(0, time + duration);
  tone.connect(gain).connect(context.destination);
  tone.start(time);
  tone.stop(time + duration);
}

function crowd(time, duration, frequency, volume) {
  if (!crowdNoise) {
    crowdNoise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = crowdNoise.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
      previous = 0.75 * previous + 0.25 * (Math.random() * 2 - 1);
      samples[i] = previous;
    }
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = crowdNoise;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.09);
  gain.gain.linearRampToValueAtTime(0, time + duration);
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(time);
  source.stop(time + duration);
}

export function playMatchSound(event) {
  if (document.hidden || context?.state !== 'running') return;
  const { master, effects } = matchSoundLevels();
  const volume = master * effects;
  if (!volume) return;
  const start = context.currentTime;
  const type = event.type === 'corner_short' ? 'corner' : event.type === 'post' ? 'miss' : event.type;
  for (const [delay, duration, frequency] of patterns[type] || []) {
    whistle(start + delay, duration, frequency, 0.057 * volume);
  }
  if (type === 'foul' && patterns[event.card]) {
    const [[delay, duration, frequency]] = patterns[event.card];
    whistle(start + delay, duration, frequency, 0.045 * volume);
  }
}

// How the stands answer a moment of the match: goal, near miss / post, save, corner, foul, yellow / red card, full time.
export function playCrowdReaction(event) {
  if (document.hidden || context?.state !== 'running') return;
  const { master, effects } = matchSoundLevels();
  const volume = master * effects;
  if (!volume) return;
  const type = crowdKind[event.type] || event.type;
  const buffer = crowdBuffers.get(type);
  const start = context.currentTime;
  if (buffer) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = CROWD_GAIN[type] * volume;
    source.connect(gain).connect(context.destination);
    source.start(start);
  } else if (crowdEvents[type]) {
    const [duration, frequency] = crowdEvents[type];
    crowd(start, duration, frequency, (type === 'goal' ? 0.42 : 0.21) * volume);
  }
}
