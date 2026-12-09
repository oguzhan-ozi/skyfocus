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
import { keepTiles } from './keepTiles';
import { registerTerrainProtocol, TERRAIN_TILES } from './terrain';

setWorkerUrl(workerUrl);
registerTerrainProtocol();

/** EOxCloudless (Sentinel-2, 10 m/px; native up to z14, overzoomed beyond). CC BY-NC-SA 4.0, see DATA_SOURCES. */
const SATELLITE_TILES =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg';
const SATELLITE_ATTRIBUTION =
  '<a href="https://cloudless.eox.at">EOxCloudless 2024</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)';
/**
 * The imagery goes above the vector land/water fills and below runways, roads and labels. Near the
 * ground 10 m imagery is blurry, so it fades to let the sharp vector apron show through.
 */
const SATELLITE_BEFORE = 'aeroway_runway';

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

/** Sky above, sunlit ground below: reflections for the aircraft's metal (D28). */
function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const geo = new THREE.SphereGeometry(1, 32, 16);
  const ground = new THREE.Color(0x6b6552);
  const horizon = new THREE.Color(0xcfe3ff);
  const zenith = new THREE.Color(0x2a5ea8);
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
 * Low-resolution imagery under the sharp layer (D32). One z7 tile covers ~300 km, so a handful
 * cover every direction from cruise and arrive at take-off. Turning the camera then shows blurred
 * imagery while the sharp tiles load, never the light vector map underneath.
 */
const SATELLITE_BASE_MAXZOOM = 7;
const satelliteBaseLayer: LayerSpecification = {
  id: 'satellite-base',
  type: 'raster',
  source: 'satellite-base',
  paint: { 'raster-fade-duration': 0, 'raster-saturation': 0.1, 'raster-opacity': 0 },
};

const satelliteLayer: LayerSpecification = {
  id: 'satellite',
  type: 'raster',
  source: 'satellite',
  paint: {
    'raster-fade-duration': 200,
    'raster-saturation': 0.1,
  },
};
/** NASA GIBS VIIRS Black Marble (city lights), public domain, native z8. Shown at night only. */
const CITY_LIGHTS_TILES =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';
const NIGHT_ATTRIBUTION = 'Night lights: NASA Earth Observatory / GIBS (VIIRS Black Marble)';
/**
 * Night = translucent black over imagery, fills, roads and 2D buildings (gates often sit inside the
 * terminal footprint), under 3D buildings and labels; then city lights on top.
 */
const NIGHT_BEFORE = 'building-3d';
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
/** Black Marble pixels are ~600 m: near the ground one lit pixel would cover the screen. */
const CITY_LIGHTS_FADE_FT: [number, number] = [6000, 2000];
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
}

interface SceneState {
  sample: FlightSample | null;
  view: { bearingDeg: number; pitchDeg: number };
  showPlane: boolean;
  showClouds: boolean;
  light: Lighting;
  /** Unit vector towards the sun in the local frame (+X east, +Y up, −Z north). */
  sunDir: THREE.Vector3;
}

const PLANE_LAYER = 'skyfocus-plane';

function planeLayer(get: () => SceneState, aircraft: AircraftId): CustomLayerInterface {
  const scene = new THREE.Scene();
  const ambient = new THREE.HemisphereLight(0xdfe9ff, 0x5a5a50, 2.2);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
  sun.position.set(0.4, 1, 0.2);
  scene.add(sun);
  const airframe = new THREE.Group().add(buildPlane());
  const lights = createNavLights();
  lights.place({
    leftTip: new THREE.Vector3(-18, -0.5, 1),
    rightTip: new THREE.Vector3(18, -0.5, 1),
    tail: new THREE.Vector3(0, 0.6, 23),
    beacon: new THREE.Vector3(0, 2, 0),
  });
  const contrails = createContrails();
  contrails.place({
    leftTip: new THREE.Vector3(-18, -0.5, 1),
    rightTip: new THREE.Vector3(18, -0.5, 1),
    tail: new THREE.Vector3(0, 0.6, 23),
    beacon: new THREE.Vector3(0, 2, 0),
  });
  const plane = new THREE.Group().add(airframe, lights.object, contrails.object);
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

  return {
    id: PLANE_LAYER,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
    },
    onRemove() {
      removed = true;
      releaseModel(airframe);
      clouds.dispose();
      lights.dispose();
      contrails.dispose();
      environment?.dispose();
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
      // Scene frame: metres around the aircraft, +X east, +Y up, −Z north.
      // Compose projection × model in float64 here; letting the GPU do it in float32 jitters at zoom 18+.
      model
        .makeTranslation(mc.x, mc.y, mc.z ?? 0)
        .scale(scale.set(k, -k, k))
        .multiply(tmp.makeRotationX(Math.PI / 2));
      plane.rotation.set(s.pitchDeg * rad, -s.headingDeg * rad, -s.bankDeg * rad);
      plane.visible = st.showPlane;
      clouds.object.visible = st.showClouds;
      clouds.tint(st.light.cloudTint);
      lights.update(performance.now() / 1000, 1 - st.light.day, renderer.getPixelRatio());
      sun.position.copy(st.sunDir);
      sun.intensity = st.light.sunIntensity;
      ambient.intensity = st.light.ambientIntensity;
      const v = st.view;
      const b = v.bearingDeg * rad;
      const p = v.pitchDeg * rad;
      toCamera.set(-Math.sin(b) * Math.sin(p), Math.cos(p), Math.cos(b) * Math.sin(p));
      clouds.update(s.lat, s.lon, s.altFt * FT, toCamera);
      contrails.update(s.altFt, st.light.cloudTint, toCamera);
      camera.projectionMatrix = m.fromArray(args.defaultProjectionData.mainMatrix).multiply(model);
      const [, , , w0, , , , w1, , , , w2, , , , w3] = m.elements;
      const toPlaneM = w3 / Math.hypot(w0, w1, w2);
      const pulled = pullNearPlane(m.elements, Math.max(0.3, 0.1 * toPlaneM));
      renderer.resetState();
      // Built on the first frame, not in onAdd: MapLibre resets its GL state around render() only.
      environment ??= scene.environment = skyEnvironment(renderer);
      scene.environmentIntensity = 0.05 + 0.3 * st.light.day;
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
  const state: SceneState = {
    sample: first,
    view: { bearingDeg: first.headingDeg, pitchDeg: CHASE.pitchDeg },
    showPlane: true,
    showClouds: true,
    light: lightingFor(sunPosition(clockNow(), first.lat, first.lon).altitudeDeg),
    sunDir: new THREE.Vector3(0.4, 1, 0.2).normalize(),
  };
  let lastLightUpdate = -Infinity;
  const paintCache = new Map<string, number | string>();
  /** setPaintProperty only when a (quantised) value actually changes. */
  const paint = (
    layer: string,
    prop: Parameters<MapLibreMap['setPaintProperty']>[1],
    value: number,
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
          maxzoom: 14,
        },
        'night-shade': { type: 'geojson', data: WORLD },
        'night-lights': {
          type: 'raster',
          tiles: [CITY_LIGHTS_TILES],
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
              ? [satelliteBaseLayer, satelliteLayer, hillshadeLayer, l]
              : l.id === NIGHT_BEFORE
                ? [...nightLayers, l]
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
  let satOpacity = NaN; // applied on the first ready frame, whatever the height
  const applyImagery = () =>
    ['satellite', 'satellite-base'].forEach((id) =>
      map.setLayoutProperty(id, 'visibility', imagery === 'satellite' ? 'visible' : 'none'),
    );
  map.on('style.load', () => {
    map.addLayer(planeLayer(() => state, opts.aircraft));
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
      // The chase camera is always ~110 m away (zoom ~18), so fade by height, not zoom.
      const aglM = s.altFt * FT - (ground ?? 0);
      const opacity = Math.round(Math.max(0.5, Math.min(1, 0.5 + aglM / 1200)) * 20) / 20;
      if (ready && opacity !== satOpacity) {
        satOpacity = opacity;
        map.setPaintProperty('satellite', 'raster-opacity', opacity);
        // Near the ground the sharp layer is see-through on purpose (runways, taxi lines below); the
        // blurred base would wash that out, so it comes in only from ~600 m up.
        map.setPaintProperty('satellite-base', 'raster-opacity', (opacity - 0.5) * 2);
      }
      if (ready) {
        // Cruise is a clean globe: buildings and POI labels fade out with height (§4.2).
        const aglFt = aglM / FT;
        /** 1 below `a`, 0 above `b`; reversed when a > b. */
        const fade = ([a, b]: [number, number]) =>
          q(1 - Math.max(0, Math.min(1, (aglFt - a) / (b - a))));
        const bld = fade(BUILDINGS_FADE_FT);
        paint(BUILDINGS, 'fill-extrusion-opacity', bld * 0.8);
        if (map.getLayer(BUILDINGS))
          map.setLayoutProperty(BUILDINGS, 'visibility', bld > 0 ? 'visible' : 'none');
        // From the cockpit the painted route widens into a band under the nose; the route bar shows it.
        paint('route-remaining', 'line-opacity', mode === 'cockpit' ? 0 : 1);
        const poi = fade(POI_FADE_FT);
        paint(
          'night-lights',
          'raster-opacity',
          q(state.light.cityLightsOpacity * fade(CITY_LIGHTS_FADE_FT)),
        );
        for (const id of poiLayers) {
          paint(id, 'text-opacity', poi);
          paint(id, 'icon-opacity', poi);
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
        state.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        paint('satellite', 'raster-brightness-max', q(L.satelliteBrightness));
        paint('satellite-base', 'raster-brightness-max', q(L.satelliteBrightness));
        paint('night-shade', 'fill-opacity', q(L.shadeOpacity));
        paint('hillshade', 'hillshade-exaggeration', q(0.5 * L.day));
        paint(
          'hillshade',
          'hillshade-illumination-direction',
          (Math.round(sp.azimuthDeg / 5) * 5) % 360,
        );
        if (paintCache.get('light') !== L.buildingLight) {
          paintCache.set('light', L.buildingLight);
          map.setLight({ color: L.buildingLight });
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
  };
}
