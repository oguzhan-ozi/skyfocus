/**
 * Day/night look from the real sun altitude at the aircraft (spec §4.2). MapLibre has no sun
 * lighting (DECISIONS D8), so night is built from: darker sky/fog, dimmed imagery, a translucent
 * shade under the roads and labels, NASA Black Marble city lights, and dimmer three.js lights.
 */
export interface Lighting {
  /** 1 = full day, 0 = full night (civil twilight in between). */
  day: number;
  /** 0..1 golden hour / twilight warmth around sunset and sunrise. */
  dusk: number;
  sky: { sky: string; horizon: string; fog: string };
  satelliteBrightness: number;
  shadeOpacity: number;
  /** Night/twilight shade tint: warm plum-amber at dusk, deep navy at night. */
  shadeColor: string;
  cityLightsOpacity: number;
  sunIntensity: number;
  ambientIntensity: number;
  /** Directional sunlight (or moonlight) tint for the aircraft and clouds. */
  sunColor: string;
  /** Hemisphere sky bounce colour for the aircraft. */
  ambientSkyColor: string;
  /** Hemisphere ground bounce colour for the aircraft. */
  ambientGroundColor: string;
  /** MapLibre light colour for 3D buildings: they sit above the night shade, so it darkens them. */
  buildingLight: string;
  /** Lit side colour of clouds and contrails: white by day, warm at sunset, moonlit grey at night. */
  cloudTint: string;
  /** Shadowed underside colour of clouds: soft blue-grey by day, warm mauve at dusk, dark at night. */
  cloudShadowTint: string;
  /** Visibility of the solar disc and atmospheric halo (0..1). */
  sunGlowOpacity: number;
  /** Visibility of the night starfield (0..1). */
  starOpacity: number;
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
    dusk,
    sky: {
      sky: mix(NIGHT.sky, DAY.sky, day),
      horizon,
      fog: mix(mix(NIGHT.fog, DAY.fog, day), DUSK_HORIZON, dusk * 0.35),
    },
    satelliteBrightness: 0.12 + 0.88 * day,
    shadeOpacity: Math.max(0.6 * (1 - day), dusk * 0.18),
    shadeColor: mix('#000814', '#38181c', dusk * 0.85),
    cityLightsOpacity: 0.9 * (1 - smoothstep(-6, 2, sunAltitudeDeg)),
    sunIntensity: 0.2 + 2.4 * day,
    ambientIntensity: 0.35 + 1.55 * day,
    sunColor: mix(mix('#7da2e8', '#fff5e4', day), '#ff964f', dusk * 0.85),
    ambientSkyColor: mix(mix('#1d2c4f', '#d8e8ff', day), '#ffae73', dusk * 0.55),
    ambientGroundColor: mix(mix('#121824', '#665e4d', day), '#4a3128', dusk * 0.5),
    buildingLight: mix('#3a4258', '#ffffff', day),
    cloudTint: mix(mix('#2a3142', '#ffffff', day), '#ffc89a', dusk * 0.5),
    cloudShadowTint: mix(mix('#141926', '#9ab0cc', day), '#7a4d5c', dusk * 0.65),
    sunGlowOpacity: smoothstep(-4, 5, sunAltitudeDeg),
    starOpacity: 1 - smoothstep(-10, -1, sunAltitudeDeg),
  };
}
