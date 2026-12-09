/**
 * Day/night look from the real sun altitude at the aircraft (spec §4.2). MapLibre has no sun
 * lighting (DECISIONS D8), so night is built from: darker sky/fog, dimmed imagery, a translucent
 * shade under the roads and labels, NASA Black Marble city lights, and dimmer three.js lights.
 */
export interface Lighting {
  /** 1 = full day, 0 = full night (civil twilight in between). */
  day: number;
  sky: { sky: string; horizon: string; fog: string };
  satelliteBrightness: number;
  shadeOpacity: number;
  cityLightsOpacity: number;
  sunIntensity: number;
  ambientIntensity: number;
  /** MapLibre light colour for 3D buildings: they sit above the night shade, so it darkens them. */
  buildingLight: string;
  /** Colour the (unlit) clouds are multiplied by: white by day, warm at sunset, moonlit grey at night. */
  cloudTint: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

type Rgb = [number, number, number];
const hex = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
const mix = (a: string, b: string, k: number) =>
  '#' +
  hex(a)
    .map((v, i) => Math.round(v + ((hex(b)[i] ?? v) - v) * k))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');

const NIGHT = { sky: '#03060f', horizon: '#141c33', fog: '#0a0f1e' };
const DAY = { sky: '#2a5ea8', horizon: '#cfe3ff', fog: '#e8f0ff' };
const DUSK_HORIZON = '#f0a060';

export function lightingFor(sunAltitudeDeg: number): Lighting {
  const day = smoothstep(-8, 5, sunAltitudeDeg);
  // Warm horizon while the sun is near it (golden hour / sunset / dawn).
  const dusk = clamp01(1 - Math.abs(sunAltitudeDeg + 1) / 9);
  const horizon = mix(mix(NIGHT.horizon, DAY.horizon, day), DUSK_HORIZON, dusk * 0.7);
  return {
    day,
    sky: {
      sky: mix(NIGHT.sky, DAY.sky, day),
      horizon,
      fog: mix(mix(NIGHT.fog, DAY.fog, day), DUSK_HORIZON, dusk * 0.35),
    },
    satelliteBrightness: 0.12 + 0.88 * day,
    shadeOpacity: 0.6 * (1 - day),
    cityLightsOpacity: 0.9 * (1 - smoothstep(-6, 2, sunAltitudeDeg)),
    sunIntensity: 0.15 + 2.5 * day,
    ambientIntensity: 0.35 + 1.85 * day,
    buildingLight: mix('#3a4258', '#ffffff', day),
    cloudTint: mix(mix('#2a3142', '#ffffff', day), '#ffc89a', dusk * 0.5),
  };
}
