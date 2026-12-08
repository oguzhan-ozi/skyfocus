/** Procedural cabin sound (Web Audio) and announcements (Web Speech). No audio files. */

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
/** Hums playing now; at 0 the context is suspended (a running context drains phone batteries). */
let playing = 0;

/**
 * Creates or resumes the audio context. Call it from a click: browsers only start audio after a user
 * gesture (iOS Safari: inside the handler itself). Null where Web Audio is missing.
 */
export function unlockAudio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
  } catch {
    return null;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** 4 s of brown noise (leaky-integrated white noise), drift removed so the loop point can't click. */
function brownNoise(c: AudioContext): AudioBuffer {
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const x = buf.getChannelData(0);
  let v = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    x[i] = v;
  }
  const first = x[0] ?? 0;
  const drift = (x[len - 1] ?? 0) - first;
  for (let i = 0; i < len; i++) {
    const y = (x[i] ?? 0) - first - (drift * i) / (len - 1);
    x[i] = y;
    peak = Math.max(peak, Math.abs(y));
  }
  for (let i = 0; i < len; i++) x[i] = (x[i] ?? 0) / (peak || 1);
  return buf;
}

/** Hum loudness at level 1 (takeoff). Quiet on purpose: it's background for working. */
const HUM_GAIN = 0.2;

export interface Cabin {
  /** 0–1: louder and brighter with engine power. Changes glide over a few seconds. */
  level(l: number): void;
  stop(): void;
}

export function startCabin(level: number): Cabin | null {
  const c = unlockAudio();
  if (!c) return null;
  noise ??= brownNoise(c);
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  const gain = c.createGain();
  gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start();
  playing++;
  const set = (l: number) => {
    gain.gain.setTargetAtTime(HUM_GAIN * l, c.currentTime, 1.5);
    filter.frequency.setTargetAtTime(180 + 620 * l, c.currentTime, 1.5);
  };
  set(level);
  return {
    level: set,
    stop: () => {
      playing--;
      gain.gain.setTargetAtTime(0, c.currentTime, 0.3);
      setTimeout(() => {
        src.stop();
        src.disconnect();
        sleepAudio();
      }, 1500);
    },
  };
}

/** Suspends the audio context unless a hum is playing; `unlockAudio` wakes it again. */
export function sleepAudio(): void {
  if (playing === 0 && ctx?.state === 'running') void ctx.suspend().catch(() => undefined);
}

function chime(freqs: number[], gapSec: number): void {
  const c = ctx;
  if (!c || c.state !== 'running') return;
  freqs.forEach((f, i) => {
    const t = c.currentTime + i * gapSec;
    const osc = c.createOscillator();
    osc.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + 1.9);
  });
}

/** Seat-belt sign: one soft high "ding". */
export const beltChime = () => chime([1318.5], 0);
/** Before an announcement: the two-tone "ding-dong". */
export const paChime = () => chime([1046.5, 830.6], 0.6);

/** Reads an announcement aloud; skipped when the device has no voice for its language. */
export function announce(text: string, lang: string): void {
  if (typeof speechSynthesis === 'undefined') return;
  const voices = speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang.replace('_', '-').startsWith(lang.slice(0, 2)));
  // A Turkish line read by an English voice is worse than silence. (An empty list = not loaded
  // yet: then the browser picks a voice from `lang`.)
  if (voices.length > 0 && !voice) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.95;
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

export function hush(): void {
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}
