const SETTINGS_KEY = 'neon-xi-settings-v1';
let context;
let crowdNoise;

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
  if (context.state === 'suspended') context.resume().catch(() => {});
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
  if (crowdEvents[type]) {
    const [duration, frequency] = crowdEvents[type];
    crowd(start, duration, frequency, (type === 'goal' ? 0.42 : 0.21) * volume);
  }
}
