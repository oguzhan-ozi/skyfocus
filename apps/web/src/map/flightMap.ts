import {
  haversineNm,
  sunPosition,
  type AircraftId,
  type FlightSample,
} from '@skyfocus/flight-core';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  MercatorCoordinate,
  setWorkerUrl,
  type CustomLayerInterface,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import * as THREE from 'three';
import {
  pullNearPlane,
  recenter,
  renderAltitudeM,
  smooth,
  smoothAngle,
  zoomForDistance,
} from './camera';
import {
  altMOf,
  blendCam,
  cameraDistanceM,
  cinematicShot,
  cockpitPose,
  ease,
  windowPose,
  type CameraMode,
  type CamOpts,
  type Pose,
} from './cameraModes';
import { createContrails } from './contrails';
import { createClouds } from './clouds';
import { foldCreditsLater, keepLayer, mapLocale, STYLE_URL } from './style';
import { lightingFor, type Lighting } from './lighting';
import { createNavLights } from './navLights';
import { buildPlane, loadPlaneModel, modelLengthM, releaseModel } from './planeModel';
import { splitRoute, type RouteLine } from './route';
import { createGroundShadow, createSkyBackdrop } from './skyEffects';
import { keepTiles } from './keepTiles';
import { NIGHT_LIGHTS_TILES, registerNightLightsProtocol } from './nightLights';
import { registerTerrainProtocol, TERRAIN_TILES } from './terrain';

setWorkerUrl(workerUrl);
registerTerrainProtocol();
registerNightLightsProtocol();

/**
 * Esri World Imagery (Maxar / Airbus / Earthstar Geographics; sub-metre 0.3–1 m/px up to z18).
 * Keyless public basemap for personal/non-commercial use; see DATA_SOURCES.md.
 */
const SATELLITE_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SATELLITE_ATTRIBUTION =
  'Imagery: <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community';
/**
 * High-resolution imagery sits above daytime vector fills/roads/2D buildings so real aerial
 * runways, highways and landscapes render cleanly, and below 3D buildings, labels and night lights.
 */
const SATELLITE_BEFORE = 'building-3d';

const MODEL_ATTRIBUTION =
  'Aircraft: <a href="https://github.com/amvlab/aircraft-models">amvlab</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)';

export type Imagery = 'map' | 'satellite';

/**
 * Relief shading over the imagery, lit from the real sun (D28). Terrain is flat above 11,000 ft, so
 * without it mountains vanish at cruise. Its own low-zoom DEM source: shading is low-frequency, and
 * sharing the terrain source would make MapLibre load it at two tile sizes.
 */
const hillshadeLayer: LayerSpecification = {
  id: 'hillshade',
  type: 'hillshade',
  source: 'hillshade-dem',
  paint: {
    'hillshade-exaggeration': 0.5,
    'hillshade-shadow-color': '#1a2230',
    'hillshade-highlight-color': 'rgba(255,246,224,0.6)',
    'hillshade-accent-color': 'rgba(0,0,0,0)',
    'hillshade-illumination-anchor': 'map',
  },
};

/** Sky above, lit ground below: reflections for the aircraft's metal, tinted by time of day (D28). */
function skyEnvironment(
  renderer: THREE.WebGLRenderer,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
): THREE.Texture {
  const geo = new THREE.SphereGeometry(1, 32, 16);
  const ground = new THREE.Color(groundHex);
  const horizon = new THREE.Color(horizonHex);
  const zenith = new THREE.Color(zenithHex);
  const c = new THREE.Color();
  const pos = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0) c.copy(horizon).lerp(ground, Math.min(1, -y * 4));
    else c.copy(horizon).lerp(zenith, Math.sqrt(y));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  const env = new THREE.Scene().add(new THREE.Mesh(geo, mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env).texture;
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  return tex;
}

/**
 * Low-resolution Esri imagery under the sharp z18 layer (D32). One z8 tile covers ~150 km and has
 * 100% global coverage including open oceans: turning the camera never flashes the vector map, and
 * open-ocean z14+ placeholders transparently fall through to seamless ocean bathymetry.
 */
const SATELLITE_BASE_MAXZOOM = 8;
const satelliteBaseLayer: LayerSpecification = {
  id: 'satellite-base',
  type: 'raster',
  source: 'satellite-base',
  paint: {
    'raster-fade-duration': 0,
    'raster-saturation': 0.14,
    'raster-contrast': 0.06,
    'raster-opacity': 1,
  },
};

const satelliteLayer: LayerSpecification = {
  id: 'satellite',
  type: 'raster',
  source: 'satellite',
  paint: {
    'raster-fade-duration': 180,
    'raster-saturation': 0.14,
    'raster-contrast': 0.06,
    'raster-opacity': 1,
  },
};
const NIGHT_ATTRIBUTION = 'Night lights: NASA Earth Observatory / GIBS (VIIRS Black Marble)';
/**
 * Multi-altitude realistic nighttime illumination stacked above the imagery and below 3D buildings:
 * - `night-shade`: darkens daytime imagery to moonlit earth (warm plum at dusk → deep navy at night)
 * - `night-lights`: NASA VIIRS Black Marble processed into transparent warm sodium-amber blooms (cruise)
 * - `night-urban-bloom` + glowing highways/streets: sparkling warm city grids during descent & approach
 * - `night-apron-glow`, blue `night-taxiway-*`, bright white `night-runway-*`: lit airports at night
 */
const NIGHT_VECTOR_IDS = [
  'night-urban-bloom',
  'night-street-glow',
  'night-street-core',
  'night-highway-glow',
  'night-highway-core',
  'night-apron-glow',
  'night-taxiway-glow',
  'night-taxiway-core',
  'night-runway-glow',
  'night-runway-centerline',
] as const;

const nightLayers: LayerSpecification[] = [
  {
    id: 'night-shade',
    type: 'fill',
    source: 'night-shade',
    paint: { 'fill-color': '#000814', 'fill-opacity': 0 },
  },
  {
    id: 'night-lights',
    type: 'raster',
    source: 'night-lights',
    paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 },
  },
  {
    id: 'night-urban-bloom',
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': 'landuse',
    filter: ['==', ['get', 'class'], 'residential'],
    layout: { visibility: 'none' },
    paint: { 'fill-color': '#ff8e2b', 'fill-opacity': 0 },
  },
  {
    id: 'night-street-glow',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], ['secondary', 'tertiary', 'minor'], true, false],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ff9430',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 4.5, 17, 9],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 4],
      'line-opacity': 0,
    },
  },
  {
    id: 'night-street-core',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], ['secondary', 'tertiary', 'minor'], true, false],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ffdfa0',
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.45, 15, 1.2, 17, 2.1],
      'line-opacity': 0,
    },
  },
  {
    id: 'night-highway-glow',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, false],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ff7b1c',
      'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.2, 11, 7, 15, 12, 18, 17],
      'line-blur': ['interpolate', ['linear'], ['zoom'], 6, 2.5, 12, 5.5, 16, 7.5],
      'line-opacity': 0,
    },
  },
  {
    id: 'night-highway-core',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'transportation',
    filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, false],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#ffebb8',
      'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1, 11, 1.8, 15, 2.8, 18, 3.8],
      'line-opacity': 0,
    },
  },
  {
    id: 'night-apron-glow',
    type: 'fill',
    source: 'openmaptiles',
    'source-layer': 'aeroway',
    filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
    layout: { visibility: 'none' },
    paint: { 'fill-color': '#ffd99e', 'fill-opacity': 0 },
  },
  {
    id: 'night-taxiway-glow',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'aeroway',
    filter: ['==', ['get', 'class'], 'taxiway'],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#38bdf8',
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.5, 16, 8, 18, 13],
      'line-blur': 3.5,
      'line-opacity': 0,
    },
  },
  {
    id: 'night-taxiway-core',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'aeroway',
    filter: ['==', ['get', 'class'], 'taxiway'],
    layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#bae6fd',
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.8, 16, 2.2, 18, 3.2],
      'line-opacity': 0,
    },
  },
  {
    id: 'night-runway-glow',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'aeroway',
    filter: ['==', ['get', 'class'], 'runway'],
    layout: { visibility: 'none', 'line-cap': 'butt' },
    paint: {
      'line-color': '#fff6db',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 14, 16, 17, 30],
      'line-blur': 7,
      'line-opacity': 0,
    },
  },
  {
    id: 'night-runway-centerline',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'aeroway',
    filter: ['==', ['get', 'class'], 'runway'],
    layout: { visibility: 'none' },
    paint: {
      'line-color': '#ffffff',
      'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 14, 3.2, 17, 5],
      'line-dasharray': [2.2, 2.2],
      'line-opacity': 0,
    },
  },
];
const WORLD = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-180, -85],
      [180, -85],
      [180, 85],
      [-180, 85],
      [-180, -85],
    ],
  ],
};
/** Seyir (§4.2): above these heights (AGL) 3D buildings and POI labels fade out. */
const BUILDINGS_FADE_FT: [number, number] = [1500, 4000];
const POI_FADE_FT: [number, number] = [3000, 8000];
/** Black Marble (~600 m/px) handles cruise city glow; below 9,000 ft crisp vector streets take over. */
const CITY_LIGHTS_FADE_FT: [number, number] = [9500, 3500];
const STREET_LIGHTS_FADE_FT: [number, number] = [14000, 28000];
const URBAN_BLOOM_FADE_FT: [number, number] = [26000, 40000];
const POI_LAYERS = /^poi_/;
/**
 * Seen from the cockpit at height, the map scales roads and village names up under the nose into
 * bands and giant text; hidden there above COCKPIT_DETAIL_FT, with province borders. Towns, cities
 * and country borders stay.
 */
const COCKPIT_DETAIL_LAYERS =
  /^(road|bridge|tunnel)_|^highway-name|^label_(village|other)$|^boundary_3$/;
const COCKPIT_DETAIL_FT = 6000;
/** Beyond this camera distance the model is replaced by an icon (LOD, §4.3). */
const LOD_M = 3000;
const MODE_BLEND_MS = 1500;

const TERRAIN_ATTRIBUTION =
  'Terrain: Mapzen, SRTM, GMTED2010, 3DEP courtesy of the U.S. Geological Survey (AWS Terrain Tiles)';
const FT = 0.3048;

const CHASE = { distanceM: 110, pitchDeg: 74, headingTauSec: 1.2 };
/** Terrain only near the ground (§4.2); hysteresis avoids toggling around the threshold. */
const TERRAIN_ON_BELOW_FT = 11000;
const TERRAIN_OFF_ABOVE_FT = 13000;
const TERRAIN = { source: 'terrain', exaggeration: 1 } as const;
/**
 * The gate is the airport reference point, which is often inside the terminal building. On the
 * ground, 3D buildings this close to the aircraft are dropped (their 2D footprint stays).
 */
const BUILDINGS = 'building-3d';
const BUILDING_CLEARANCE_M = 80;
const GROUND_PHASES = new Set(['TAXI_OUT', 'TAKEOFF', 'LANDING', 'TAXI_IN']);

export interface CameraOffset {
  bearingDeg: number;
  pitchDeg: number;
  /** Multiplies the chase distance. */
  zoomFactor: number;
}

export interface FlightMap {
  update(sample: FlightSample, dtSec: number, offset: CameraOffset): void;
  setImagery(imagery: Imagery): void;
  setCameraMode(mode: CameraMode): void;
  destroy(): void;
  /** Number of frames MapLibre actually rendered (debug FPS). */
  renders(): number;
  /** Latest sun-driven lighting state (shared with cabin window / HUD styling). */
  lighting(): Lighting;
}

interface SceneState {
  sample: FlightSample | null;
  aglM: number;
  view: { bearingDeg: number; pitchDeg: number };
  showPlane: boolean;
  showClouds: boolean;
  light: Lighting;
  /** Clamped directional lighting vector (+X east, +Y up, −Z north; stays ≥ 8° for moonlight). */
  sunDir: THREE.Vector3;
  /** True unclamped unit vector towards the sun for the solar disc and cloud scattering. */
  trueSunDir: THREE.Vector3;
}

const PLANE_LAYER = 'skyfocus-plane';

function planeLayer(
  get: () => SceneState,
  aircraft: AircraftId,
  lengthM: number,
): CustomLayerInterface {
  const scene = new THREE.Scene();
  const ambient = new THREE.HemisphereLight(0xd8e8ff, 0x665e4d, 1.9);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff5e4, 2.6);
  sun.position.set(0.4, 1, 0.2);
  scene.add(sun);

  const skyBackdrop = createSkyBackdrop();
  scene.add(skyBackdrop.object);

  const groundShadow = createGroundShadow();
  scene.add(groundShadow.object);

  const airframe = new THREE.Group().add(buildPlane());
  const defaultAnchors = {
    leftTip: new THREE.Vector3(-18, -0.5, 1),
    rightTip: new THREE.Vector3(18, -0.5, 1),
    tail: new THREE.Vector3(0, 0.6, 23),
    nose: new THREE.Vector3(0, 0, -18),
    beacon: new THREE.Vector3(0, 2, 0),
    engineY: -2,
  };
  const lights = createNavLights();
  lights.place(defaultAnchors);
  const contrails = createContrails();
  contrails.place(defaultAnchors);
  // Contrails live in the scene (world-oriented local metres) so they curve gracefully in turns.
  scene.add(contrails.object);
  const plane = new THREE.Group().add(airframe, lights.object);
  plane.rotation.order = 'YXZ';
  scene.add(plane);
  let removed = false;
  loadPlaneModel(aircraft).then(
    ({ model, anchors }) => {
      if (removed) return;
      airframe.clear().add(model);
      lights.place(anchors);
      contrails.place(anchors);
    },
    (e: unknown) => console.warn('SkyFocus: aircraft model unavailable, using the simple one', e),
  );
  const clouds = createClouds();
  scene.add(clouds.object);
  const toCamera = new THREE.Vector3();
  const camera = new THREE.Camera();
  let renderer: THREE.WebGLRenderer | null = null;
  const m = new THREE.Matrix4();
  const model = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  let environment: THREE.Texture | null = null;
  let envKey = '';

  return {
    id: PLANE_LAYER,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1;
    },
    onRemove() {
      removed = true;
      releaseModel(airframe);
      clouds.dispose();
      lights.dispose();
      contrails.dispose();
      groundShadow.dispose();
      skyBackdrop.dispose();
      environment?.dispose();
      environment = null;
      renderer?.dispose();
      renderer = null;
    },
    render(_gl, args) {
      const st = get();
      const s = st.sample;
      if (!renderer || !s) return;
      const mc = MercatorCoordinate.fromLngLat([s.lon, s.lat], s.altFt * FT);
      const k = mc.meterInMercatorCoordinateUnits();
      const rad = Math.PI / 180;
      const timeSec = performance.now() / 1000;
      // Scene frame: metres around the aircraft, +X east, +Y up, −Z north.
      // Compose projection × model in float64 here; letting the GPU do it in float32 jitters at zoom 18+.
      model
        .makeTranslation(mc.x, mc.y, mc.z ?? 0)
        .scale(scale.set(k, -k, k))
        .multiply(tmp.makeRotationX(Math.PI / 2));
      camera.projectionMatrix = m.fromArray(args.defaultProjectionData.mainMatrix).multiply(model);
      const [, , , w0, , , , w1, , , , w2, , , , w3] = m.elements;
      const toPlaneM = w3 / Math.hypot(w0, w1, w2);
      const pulled = pullNearPlane(m.elements, Math.max(0.3, 0.1 * toPlaneM));

      plane.rotation.set(s.pitchDeg * rad, -s.headingDeg * rad, -s.bankDeg * rad);
      plane.visible = st.showPlane;

      const L = st.light;
      sun.position.copy(st.sunDir);
      sun.color.set(L.sunColor);
      sun.intensity = L.sunIntensity;
      ambient.color.set(L.ambientSkyColor);
      ambient.groundColor.set(L.ambientGroundColor);
      ambient.intensity = L.ambientIntensity;

      const v = st.view;
      const b = v.bearingDeg * rad;
      const p = v.pitchDeg * rad;
      toCamera.set(-Math.sin(b) * Math.sin(p), Math.cos(p), Math.cos(b) * Math.sin(p));

      const pxRatio = renderer.getPixelRatio();
      skyBackdrop.object.visible = st.showClouds;
      if (st.showClouds) {
        skyBackdrop.update(
          st.trueSunDir,
          L.sunColor,
          L.sunGlowOpacity,
          L.starOpacity,
          L.dusk,
          timeSec,
          pxRatio,
        );
      }

      if (st.showPlane) {
        groundShadow.update(st.aglM, lengthM, s.headingDeg, st.sunDir, L.day);
      } else {
        groundShadow.object.visible = false;
      }

      lights.update(timeSec, 1 - L.day, pxRatio, s.altFt, toPlaneM);

      clouds.object.visible = st.showClouds;
      if (st.showClouds) {
        clouds.setLight({
          lit: L.cloudTint,
          shadow: L.cloudShadowTint,
          sunColor: L.sunColor,
          fogColor: L.sky.fog,
          sunDir: st.trueSunDir,
          dusk: L.dusk,
        });
        clouds.update(s.lat, s.lon, s.altFt * FT, toCamera, toPlaneM);
      }

      if (st.showPlane) {
        contrails.update(
          {
            lat: s.lat,
            lon: s.lon,
            altM: s.altFt * FT,
            altFt: s.altFt,
            headingDeg: s.headingDeg,
            pitchDeg: s.pitchDeg,
            bankDeg: s.bankDeg,
          },
          L.cloudTint,
          toCamera,
          timeSec,
        );
      } else {
        contrails.object.visible = false;
      }

      renderer.resetState();
      // Built/refreshed only when the sky bucket shifts noticeably (day/dusk/night); MapLibre resets
      // its GL state around render() only.
      const nextEnvKey = `${Math.round(L.day * 4)}:${Math.round(L.dusk * 4)}`;
      if (!environment || nextEnvKey !== envKey) {
        environment?.dispose();
        environment = skyEnvironment(renderer, L.sky.sky, L.sky.horizon, L.ambientGroundColor);
        scene.environment = environment;
        envKey = nextEnvKey;
      }
      scene.environmentIntensity = 0.08 + 0.34 * L.day + 0.12 * L.dusk;
      // Our depths no longer match the map's. The near plane moves only when all of the map lies
      // beyond the aircraft (and the wing, from the window seat), so draw over it.
      if (pulled) renderer.clearDepth();
      renderer.render(scene, camera);
    },
  };
}

export function createFlightMap(
  container: HTMLElement,
  route: RouteLine,
  first: FlightSample,
  opts: {
    aircraft: AircraftId;
    imagery: Imagery;
    mode: CameraMode;
    /** Wall clock for the sun (debug can shift it). */
    now?: () => number;
  },
): FlightMap {
  let imagery = opts.imagery;
  const clockNow = opts.now ?? Date.now;
  let mode = opts.mode;
  let modeSince = performance.now();
  let blendFrom: CamOpts | null = null;
  let applied: CamOpts | null = null;
  let mapView: CamOpts | null = null;
  let shotIndex = -1;
  const lengthM = modelLengthM(opts.aircraft);
  const initialSun = sunPosition(clockNow(), first.lat, first.lon);
  const initAz = (initialSun.azimuthDeg * Math.PI) / 180;
  const initElClamped = (Math.max(initialSun.altitudeDeg, 8) * Math.PI) / 180;
  const initElTrue = (initialSun.altitudeDeg * Math.PI) / 180;
  const state: SceneState = {
    sample: first,
    aglM: Math.max(0, first.altFt * FT),
    view: { bearingDeg: first.headingDeg, pitchDeg: CHASE.pitchDeg },
    showPlane: true,
    showClouds: true,
    light: lightingFor(initialSun.altitudeDeg),
    sunDir: new THREE.Vector3(
      Math.sin(initAz) * Math.cos(initElClamped),
      Math.sin(initElClamped),
      -Math.cos(initAz) * Math.cos(initElClamped),
    ),
    trueSunDir: new THREE.Vector3(
      Math.sin(initAz) * Math.cos(initElTrue),
      Math.sin(initElTrue),
      -Math.cos(initAz) * Math.cos(initElTrue),
    ),
  };
  let lastLightUpdate = -Infinity;
  const paintCache = new Map<string, number | string>();
  /** setPaintProperty only when a (quantised) value actually changes. */
  const paint = (
    layer: string,
    prop: Parameters<MapLibreMap['setPaintProperty']>[1],
    value: number | string,
  ) => {
    const key = `${layer}|${prop}`;
    if (paintCache.get(key) === value || !map.getLayer(layer)) return;
    paintCache.set(key, value);
    map.setPaintProperty(layer, prop, value);
  };
  const q = (x: number) => Math.round(x * 20) / 20;
  let poiLayers: string[] = [];
  let detailLayers: string[] = [];
  let detailShown = true;
  let buildingsShown: boolean | null = null;
  let nightVectorsShown = false;
  // LOD: far away the aircraft is a small icon (DOM marker, rotated with the map).
  const icon = document.createElement('div');
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="#ffb547" stroke="#0b1220" stroke-width="1" d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.6v2l-7.7-2.4v4.4l2.2 1.7V21L12 20l-3.5 1v-1.5l2.2-1.7v-4.4L3 15.8v-2l7.7-4.6V4c0-1.1.5-2 1.3-2z"/></svg>';
  const marker = new Marker({
    element: icon,
    rotationAlignment: 'map',
    pitchAlignment: 'map',
  }).setLngLat([first.lon, first.lat]);
  let markerOn = false;
  let bearing = first.headingDeg;
  let pitch = CHASE.pitchDeg;
  let renders = 0;
  let lastRouteUpdate = -Infinity;
  let ready = false;
  let buildingFilter: FilterSpecification | undefined;
  let clearedAt: { lat: number; lon: number } | null = null;
  let terrainOn = first.altFt < TERRAIN_OFF_ABOVE_FT;

  const map = new MapLibreMap({
    container,
    center: [first.lon, first.lat],
    zoom: zoomForDistance(CHASE.distanceM, first.lat, container.clientHeight || 800),
    pitch,
    bearing,
    maxPitch: 95,
    centerClampedToGround: false,
    interactive: false,
    locale: mapLocale(),
    // Always the (i) button: the credits show at take-off, fold after 8 s (foldCreditsLater) and
    // stay one tap away. The licences (OSM ODbL, CC BY) need them reachable, not always on screen (D27).
    attributionControl: {
      compact: true,
      customAttribution: [
        TERRAIN_ATTRIBUTION,
        SATELLITE_ATTRIBUTION,
        NIGHT_ATTRIBUTION,
        MODEL_ATTRIBUTION,
      ],
    },
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    canvasContextAttributes: { antialias: true },
  });

  const cancelFold = foldCreditsLater(container);
  map.setStyle(STYLE_URL, {
    transformStyle: (_prev, next) => ({
      ...next,
      projection: { type: 'globe' },
      sources: {
        ...next.sources,
        terrain: {
          type: 'raster-dem',
          tiles: [TERRAIN_TILES],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 15,
        },
        'hillshade-dem': {
          type: 'raster-dem',
          tiles: [TERRAIN_TILES],
          encoding: 'terrarium',
          tileSize: 256,
          maxzoom: 11,
        },
        'satellite-base': {
          type: 'raster',
          tiles: [keepTiles(SATELLITE_TILES)],
          tileSize: 256,
          maxzoom: SATELLITE_BASE_MAXZOOM,
        },
        satellite: {
          type: 'raster',
          tiles: [keepTiles(SATELLITE_TILES)],
          tileSize: 256,
          maxzoom: 18,
        },
        'night-shade': { type: 'geojson', data: WORLD },
        'night-lights': {
          type: 'raster',
          tiles: [NIGHT_LIGHTS_TILES],
          tileSize: 256,
          maxzoom: 8,
        },
        'route-flown': { type: 'geojson', data: { type: 'LineString', coordinates: [] } },
        'route-remaining': {
          type: 'geojson',
          data: { type: 'LineString', coordinates: route.coords },
        },
      },
      ...(terrainOn ? { terrain: TERRAIN } : {}),
      sky: {
        'sky-color': '#2a5ea8',
        'horizon-color': '#cfe3ff',
        'fog-color': '#e8f0ff',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.6,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
      },
      layers: [
        ...next.layers
          .filter(keepLayer)
          .flatMap((l) =>
            l.id === SATELLITE_BEFORE
              ? [satelliteBaseLayer, satelliteLayer, hillshadeLayer, ...nightLayers, l]
              : [l],
          ),
        {
          id: 'route-remaining',
          type: 'line',
          source: 'route-remaining',
          paint: {
            'line-color': '#1e3a8a',
            'line-width': 3,
            'line-opacity': 0.85,
            'line-dasharray': [2, 1.5],
          },
        },
        {
          id: 'route-flown',
          type: 'line',
          source: 'route-flown',
          paint: { 'line-color': '#ea580c', 'line-width': 4 },
        },
      ],
    }),
  });
  const applyImagery = () =>
    ['satellite', 'satellite-base'].forEach((id) =>
      map.setLayoutProperty(id, 'visibility', imagery === 'satellite' ? 'visible' : 'none'),
    );
  map.on('style.load', () => {
    map.addLayer(planeLayer(() => state, opts.aircraft, lengthM));
    poiLayers = map
      .getStyle()
      .layers.filter((l) => POI_LAYERS.test(l.id))
      .map((l) => l.id);
    detailLayers = map
      .getStyle()
      .layers.filter((l) => COCKPIT_DETAIL_LAYERS.test(l.id))
      .map((l) => l.id);
    applyImagery();
    ready = true;
    // A layer without a filter still gets one, so the clearance rule can be AND-ed to it.
    buildingFilter = map.getLayer(BUILDINGS)
      ? ((map.getFilter(BUILDINGS) as FilterSpecification | undefined) ?? true)
      : undefined;
  });
  map.on('render', () => renders++);

  function startBlend(nowMs: number) {
    blendFrom = applied;
    modeSince = nowMs;
  }
  /** Map mode: top-down over the whole route. */
  function routeView(): CamOpts {
    const b = new LngLatBounds();
    for (const c of route.coords) b.extend(c);
    const o = map.cameraForBounds(b, { padding: 80, bearing: 0, pitch: 0 });
    const c = o?.center as { lng: number; lat: number } | undefined;
    return {
      center: c ? [c.lng, c.lat] : (route.coords[0] ?? [first.lon, first.lat]),
      zoom: Math.min(o?.zoom ?? 5, 12),
      pitch: 0,
      bearing: 0,
      roll: 0,
      elevation: 0,
    };
  }

  return {
    update(raw, dtSec, offset) {
      const ground = terrainOn ? map.queryTerrainElevation([raw.lon, raw.lat]) : null;
      const s = { ...raw, altFt: renderAltitudeM(raw, ground) / FT };
      state.sample = s;
      const airborneOrMoving = s.gsKt > 1;
      if (airborneOrMoving)
        bearing = smoothAngle(bearing, s.headingDeg, dtSec, CHASE.headingTauSec);
      pitch = smooth(pitch, CHASE.pitchDeg, dtSec, 1);
      const nowMs = performance.now();
      const tSec = nowMs / 1000;
      const altM = altMOf(s);
      const h = container.clientHeight;
      // Chase-style framing around the aircraft (chase, cinematic).
      const around = (b: number, p: number, d: number): CamOpts => ({
        center: [s.lon, s.lat],
        elevation: altM + 6, // aim just above the fuselage so the aircraft sits low in frame
        bearing: b,
        pitch: Math.max(0, Math.min(89, p)),
        roll: 0,
        zoom: zoomForDistance(d, s.lat, h),
      });
      const fromPose = (p: Pose): CamOpts => {
        const o = map.calculateCameraOptionsFromCameraLngLatAltRotation(
          [p.lon, p.lat],
          p.altM,
          p.bearing,
          p.pitch,
          p.roll,
        );
        const c = o.center as { lng: number; lat: number } | [number, number] | undefined;
        const center: [number, number] = Array.isArray(c) ? c : c ? [c.lng, c.lat] : [p.lon, p.lat];
        return {
          center,
          zoom: o.zoom ?? 18,
          pitch: o.pitch ?? p.pitch,
          bearing: o.bearing ?? p.bearing,
          roll: o.roll ?? p.roll,
          elevation: o.elevation ?? p.altM,
        };
      };
      let target: CamOpts;
      if (mode === 'window') target = fromPose(windowPose(s, altM, tSec));
      else if (mode === 'cockpit') target = fromPose(cockpitPose(s, altM, lengthM));
      else if (mode === 'map') {
        mapView ??= routeView();
        target = mapView;
      } else if (mode === 'cinematic') {
        const shot = cinematicShot(tSec);
        if (shot.index !== shotIndex) {
          if (shotIndex !== -1) startBlend(nowMs); // ease into the next shot, never cut
          shotIndex = shot.index;
        }
        target = around(bearing + shot.bearing, shot.pitch, shot.distanceM);
      } else {
        target = around(
          bearing + offset.bearingDeg,
          pitch + offset.pitchDeg,
          CHASE.distanceM * offset.zoomFactor,
        );
      }
      const k = (nowMs - modeSince) / MODE_BLEND_MS;
      const cam = blendFrom && k < 1 ? blendCam(blendFrom, target, ease(k)) : target;
      if (k >= 1) blendFrom = null;
      applied = cam;
      map.jumpTo(recenter(cam, ground ?? 0, h));
      state.view = { bearingDeg: cam.bearing, pitchDeg: cam.pitch };
      // LOD: far cameras (map mode, zoomed-out chase) show the icon instead of the model.
      const dist = cameraDistanceM(mode, CHASE.distanceM * offset.zoomFactor, tSec);
      const far = dist > LOD_M;
      state.showPlane = !far && mode !== 'cockpit';
      state.showClouds = mode !== 'map';
      if (far !== markerOn) {
        markerOn = far;
        if (far) marker.addTo(map);
        else marker.remove();
      }
      if (far) marker.setLngLat([s.lon, s.lat]).setRotation(s.headingDeg);
      if (ready && (terrainOn ? s.altFt > TERRAIN_OFF_ABOVE_FT : s.altFt < TERRAIN_ON_BELOW_FT)) {
        terrainOn = !terrainOn;
        map.setTerrain(terrainOn ? TERRAIN : null);
      }
      if (ready && buildingFilter) {
        const ground = GROUND_PHASES.has(raw.phase);
        if (ground && (!clearedAt || haversineNm(clearedAt, raw) * 1852 > 40)) {
          clearedAt = { lat: raw.lat, lon: raw.lon };
          map.setFilter(BUILDINGS, [
            'all',
            buildingFilter,
            [
              '>',
              ['distance', { type: 'Point', coordinates: [raw.lon, raw.lat] }],
              BUILDING_CLEARANCE_M,
            ],
          ] as FilterSpecification);
        } else if (!ground && clearedAt) {
          clearedAt = null;
          map.setFilter(BUILDINGS, buildingFilter);
        }
      }
      const aglM = s.altFt * FT - (ground ?? 0);
      state.aglM = aglM;
      if (ready) {
        // Cruise is a clean globe: buildings and POI labels fade out with height (§4.2).
        const aglFt = aglM / FT;
        /** 1 below `a`, 0 above `b`; reversed when a > b. */
        const fade = ([a, b]: [number, number]) =>
          q(1 - Math.max(0, Math.min(1, (aglFt - a) / (b - a))));
        const bld = fade(BUILDINGS_FADE_FT);
        paint(BUILDINGS, 'fill-extrusion-opacity', bld * 0.8);
        const showBld = bld > 0;
        if (showBld !== buildingsShown && map.getLayer(BUILDINGS)) {
          buildingsShown = showBld;
          map.setLayoutProperty(BUILDINGS, 'visibility', showBld ? 'visible' : 'none');
        }
        // From the cockpit the painted route widens into a band under the nose; the route bar shows it.
        paint('route-remaining', 'line-opacity', mode === 'cockpit' ? 0 : 1);
        const poi = fade(POI_FADE_FT);
        const nightGlow = Math.max(0, Math.min(1, state.light.cityLightsOpacity / 0.9));
        paint('night-lights', 'raster-opacity', q(nightGlow * 0.95 * fade(CITY_LIGHTS_FADE_FT)));

        const showNightVec = nightGlow > 0.02;
        if (showNightVec !== nightVectorsShown) {
          nightVectorsShown = showNightVec;
          for (const id of NIGHT_VECTOR_IDS) {
            if (map.getLayer(id))
              map.setLayoutProperty(id, 'visibility', showNightVec ? 'visible' : 'none');
          }
        }
        if (showNightVec) {
          const streetFade = fade(STREET_LIGHTS_FADE_FT);
          const urbanFade = fade(URBAN_BLOOM_FADE_FT);
          paint('night-urban-bloom', 'fill-opacity', q(nightGlow * 0.14 * urbanFade));
          paint('night-street-glow', 'line-opacity', q(nightGlow * 0.45 * streetFade));
          paint('night-street-core', 'line-opacity', q(nightGlow * 0.72 * streetFade));
          paint('night-highway-glow', 'line-opacity', q(nightGlow * 0.72));
          paint('night-highway-core', 'line-opacity', q(nightGlow * 0.96));
          paint('night-apron-glow', 'fill-opacity', q(nightGlow * 0.18 * urbanFade));
          paint('night-taxiway-glow', 'line-opacity', q(nightGlow * 0.6 * streetFade));
          paint('night-taxiway-core', 'line-opacity', q(nightGlow * 0.9 * streetFade));
          paint('night-runway-glow', 'line-opacity', q(nightGlow * 0.85 * urbanFade));
          paint('night-runway-centerline', 'line-opacity', q(nightGlow * urbanFade));
        }

        // Fade daytime POI shop/clinic icons at night so they do not clash with the night city glow.
        const poiEffective = q(poi * (0.1 + 0.9 * state.light.day));
        for (const id of poiLayers) {
          paint(id, 'text-opacity', poiEffective);
          paint(id, 'icon-opacity', poiEffective);
        }
        const detail = mode !== 'cockpit' || aglFt < COCKPIT_DETAIL_FT;
        if (detail !== detailShown) {
          detailShown = detail;
          for (const id of detailLayers)
            map.setLayoutProperty(id, 'visibility', detail ? 'visible' : 'none');
        }
      }
      if (ready && nowMs - lastLightUpdate > 2000) {
        lastLightUpdate = nowMs;
        const sp = sunPosition(clockNow(), s.lat, s.lon);
        const L = lightingFor(sp.altitudeDeg);
        state.light = L;
        const az = (sp.azimuthDeg * Math.PI) / 180;
        const el = (Math.max(sp.altitudeDeg, 8) * Math.PI) / 180; // moonlight-ish from above at night
        const trueEl = (sp.altitudeDeg * Math.PI) / 180;
        state.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        state.trueSunDir.set(
          Math.sin(az) * Math.cos(trueEl),
          Math.sin(trueEl),
          -Math.cos(az) * Math.cos(trueEl),
        );
        paint('satellite', 'raster-brightness-max', q(L.satelliteBrightness));
        paint('satellite-base', 'raster-brightness-max', q(L.satelliteBrightness));
        paint('night-shade', 'fill-opacity', q(L.shadeOpacity));
        paint('night-shade', 'fill-color', L.shadeColor);
        paint('hillshade', 'hillshade-exaggeration', q(0.5 * L.day));
        const sunAz5 = (Math.round(sp.azimuthDeg / 5) * 5 + 360) % 360;
        paint('hillshade', 'hillshade-illumination-direction', sunAz5);
        const sunPolar5 = Math.max(
          15,
          Math.min(82, Math.round((90 - Math.max(8, sp.altitudeDeg)) / 5) * 5),
        );
        const lightKey = `${L.buildingLight}|${sunAz5}|${sunPolar5}`;
        if (paintCache.get('light') !== lightKey) {
          paintCache.set('light', lightKey);
          map.setLight({ color: L.buildingLight, position: [1.5, sunAz5, sunPolar5] });
        }
        const sky = JSON.stringify(L.sky);
        if (paintCache.get('sky') !== sky) {
          paintCache.set('sky', sky);
          map.setSky({
            'sky-color': L.sky.sky,
            'horizon-color': L.sky.horizon,
            'fog-color': L.sky.fog,
            'sky-horizon-blend': 0.6,
            'horizon-fog-blend': 0.6,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
          });
        }
      }
      if (ready && s.t - lastRouteUpdate >= 2) {
        lastRouteUpdate = s.t;
        const { flown, remaining } = splitRoute(route, s.t, s);
        (map.getSource('route-flown') as GeoJSONSource | undefined)?.setData({
          type: 'LineString',
          coordinates: flown,
        });
        (map.getSource('route-remaining') as GeoJSONSource | undefined)?.setData({
          type: 'LineString',
          coordinates: remaining,
        });
      }
    },
    setCameraMode(next) {
      if (next === mode) return;
      mode = next;
      mapView = null;
      shotIndex = -1;
      startBlend(performance.now());
    },
    setImagery(next) {
      imagery = next;
      if (ready) applyImagery();
    },
    destroy() {
      cancelFold();
      marker.remove();
      // map.remove() skips custom layers' onRemove: without this three.js keeps its renderer and
      // listeners, and reports the context MapLibre then drops as "Context Lost".
      if (map.getLayer(PLANE_LAYER)) map.removeLayer(PLANE_LAYER);
      map.remove();
    },
    renders: () => renders,
    lighting: () => state.light,
  };
}
