import * as THREE from 'three';
import type { LightAnchors } from './navLights';

/** Visible length of each trail behind its start, metres. */
export const CONTRAIL_M = 700;
const PEAK = 0.55;
const RISE_M = 25;
const MAX_POINTS = 56;
const MIN_STEP_M = 14;
const M_PER_DEG = 111_320;
const RAD = Math.PI / 180;

/** Opacity `d` metres behind the start: a quick rise (ice forms behind the engine), a long fade. */
export function contrailAlpha(d: number): number {
  if (d <= 0 || d >= CONTRAIL_M) return 0;
  if (d < RISE_M) return (PEAK * d) / RISE_M;
  const k = (d - RISE_M) / (CONTRAIL_M - RISE_M);
  return PEAK * (1 - k) * (1 - k);
}

/** Contrails form in the cold air of cruise: none below 25,000 ft, full above 29,000 ft. */
export function contrailStrength(altFt: number): number {
  return Math.max(0, Math.min(1, (altFt - 25000) / 4000));
}

export interface ContrailPose {
  lat: number;
  lon: number;
  altM: number;
  altFt: number;
  headingDeg: number;
  pitchDeg: number;
  bankDeg: number;
}

interface TrailPoint {
  lat: number;
  lon: number;
  altM: number;
}

interface EngineRibbon {
  localOffset: THREE.Vector3;
  points: TrailPoint[];
  geo: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  metaAttr: THREE.BufferAttribute;
  mesh: THREE.Mesh;
}

function makeRibbon(mat: THREE.ShaderMaterial): EngineRibbon {
  const maxVerts = MAX_POINTS * 2;
  const positions = new Float32Array(maxVerts * 3);
  // meta = (distanceBehindM, cross -1..+1, seedPhase)
  const meta = new Float32Array(maxVerts * 2);
  const indices: number[] = [];
  for (let i = 0; i < MAX_POINTS - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const metaAttr = new THREE.BufferAttribute(meta, 2);
  metaAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aMeta', metaAttr);
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    localOffset: new THREE.Vector3(),
    points: [],
    geo,
    posAttr,
    metaAttr,
    mesh,
  };
}

/**
 * Two world-space curving vapour ribbons behind the engines (D31 upgrade).
 * Recorded in geographic coordinates so trails sweep gracefully in turns and holding patterns
 * instead of swinging rigidly with the airframe, with animated turbulent dissipation.
 */
export function createContrails() {
  const uniforms = {
    uColor: { value: new THREE.Color(1, 1, 1) },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 aMeta;
      varying float vDist;
      varying float vCross;
      void main() {
        vDist = aMeta.x;
        vCross = aMeta.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying float vDist;
      varying float vCross;
      void main() {
        float d = vDist;
        if (d <= 0.0 || d >= ${CONTRAIL_M.toFixed(1)}) discard;
        float axial = d < ${RISE_M.toFixed(1)}
          ? (${PEAK.toFixed(2)} * d / ${RISE_M.toFixed(1)})
          : (${PEAK.toFixed(2)} * pow(1.0 - (d - ${RISE_M.toFixed(1)}) / ${(CONTRAIL_M - RISE_M).toFixed(1)}, 2.0));
        // Soft Gaussian cross-section across the ribbon
        float crossFade = exp(-vCross * vCross * 3.4);
        // Subtle animated vapour wisps expanding as the wake ages behind the engines
        float age = d / ${CONTRAIL_M.toFixed(1)};
        float w1 = sin(d * 0.045 - uTime * 2.2 + vCross * 2.6);
        float w2 = sin(d * 0.11 - uTime * 3.4 - vCross * 4.1);
        float wisp = 1.0 - (0.14 + 0.24 * age) * (0.5 + 0.3 * w1 + 0.2 * w2);
        float alpha = axial * crossFade * wisp * uOpacity;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }`,
  });

  const left = makeRibbon(mat);
  const right = makeRibbon(mat);
  const object = new THREE.Group().add(left.mesh, right.mesh);
  object.visible = false;

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpWorld = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  const nextPos = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const localPts: THREE.Vector3[] = Array.from({ length: MAX_POINTS }, () => new THREE.Vector3());

  function engineGeo(pose: ContrailPose, offset: THREE.Vector3, mPerDegLon: number): TrailPoint {
    euler.set(pose.pitchDeg * RAD, -pose.headingDeg * RAD, -pose.bankDeg * RAD);
    tmpWorld.copy(offset).applyEuler(euler);
    return {
      lat: pose.lat - tmpWorld.z / M_PER_DEG,
      lon: pose.lon + tmpWorld.x / mPerDegLon,
      altM: pose.altM + tmpWorld.y,
    };
  }

  function seedTrail(
    ribbon: EngineRibbon,
    start: TrailPoint,
    headingDeg: number,
    mPerDegLon: number,
  ) {
    ribbon.points.length = 0;
    const hRad = headingDeg * RAD;
    // Direction behind the aircraft: opposite heading (+X east = sin, +N north = cos)
    const backEast = -Math.sin(hRad);
    const backNorth = -Math.cos(hRad);
    const steps = 42;
    const stepM = CONTRAIL_M / steps;
    for (let i = 0; i <= steps; i++) {
      const d = i * stepM;
      ribbon.points.push({
        lat: start.lat + (backNorth * d) / M_PER_DEG,
        lon: start.lon + (backEast * d) / mPerDegLon,
        altM: start.altM,
      });
    }
  }

  function updateRibbon(
    ribbon: EngineRibbon,
    pose: ContrailPose,
    toCamera: THREE.Vector3,
    mPerDegLon: number,
  ) {
    const head = engineGeo(pose, ribbon.localOffset, mPerDegLon);
    const pts = ribbon.points;
    if (pts.length < 2) {
      seedTrail(ribbon, head, pose.headingDeg, mPerDegLon);
    } else {
      const p1 = pts[1];
      if (!p1) {
        seedTrail(ribbon, head, pose.headingDeg, mPerDegLon);
      } else {
        const dx = (head.lon - p1.lon) * mPerDegLon;
        const dn = (head.lat - p1.lat) * M_PER_DEG;
        const dy = head.altM - p1.altM;
        const step = Math.hypot(dx, dn, dy);
        if (step > 1500) {
          seedTrail(ribbon, head, pose.headingDeg, mPerDegLon);
        } else if (step >= MIN_STEP_M) {
          pts.unshift({ ...head });
          if (pts.length > MAX_POINTS) pts.length = MAX_POINTS;
        } else {
          pts[0] = head;
        }
      }
    }

    const count = Math.min(pts.length, MAX_POINTS);
    if (count < 2) {
      ribbon.geo.setDrawRange(0, 0);
      return;
    }

    // Convert recorded geographic points into local metres around the current aircraft
    for (let i = 0; i < count; i++) {
      const pt = pts[i];
      const lp = localPts[i];
      if (!pt || !lp) continue;
      lp.set(
        (pt.lon - pose.lon) * mPerDegLon,
        pt.altM - pose.altM,
        -(pt.lat - pose.lat) * M_PER_DEG,
      );
    }

    const posArr = ribbon.posAttr.array as Float32Array;
    const metaArr = ribbon.metaAttr.array as Float32Array;
    let cumDist = 0;
    let activeCount = 1;

    for (let i = 0; i < count; i++) {
      const cur = localPts[i];
      if (!cur) break;
      if (i > 0) {
        const prev = localPts[i - 1];
        if (prev) cumDist += cur.distanceTo(prev);
      }
      curPos.copy(cur);
      const pPrev = localPts[Math.max(0, i - 1)] ?? curPos;
      const pNext = localPts[Math.min(count - 1, i + 1)] ?? curPos;
      prevPos.copy(pPrev);
      nextPos.copy(pNext);
      tangent.subVectors(nextPos, prevPos);
      if (tangent.lengthSq() < 1e-6) tangent.set(0, 0, 1);
      else tangent.normalize();

      side.crossVectors(tangent, toCamera);
      if (side.lengthSq() < 1e-4) side.crossVectors(tangent, worldUp);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      else side.normalize();

      const frac = Math.min(1, cumDist / CONTRAIL_M);
      const halfW = 0.85 + 6.4 * Math.pow(frac, 0.82);

      const v0 = i * 2;
      const v1 = v0 + 1;
      posArr[v0 * 3] = curPos.x - side.x * halfW;
      posArr[v0 * 3 + 1] = curPos.y - side.y * halfW;
      posArr[v0 * 3 + 2] = curPos.z - side.z * halfW;

      posArr[v1 * 3] = curPos.x + side.x * halfW;
      posArr[v1 * 3 + 1] = curPos.y + side.y * halfW;
      posArr[v1 * 3 + 2] = curPos.z + side.z * halfW;

      metaArr[v0 * 2] = cumDist;
      metaArr[v0 * 2 + 1] = -1;
      metaArr[v1 * 2] = cumDist;
      metaArr[v1 * 2 + 1] = 1;

      activeCount = i + 1;
      if (cumDist >= CONTRAIL_M) break;
    }

    if (activeCount < pts.length - 1) pts.length = activeCount + 1;
    ribbon.geo.setDrawRange(0, Math.max(0, (activeCount - 1) * 6));
    ribbon.posAttr.needsUpdate = true;
    ribbon.metaAttr.needsUpdate = true;
  }

  return {
    object,
    /** Engines sit about a third of the way out along the wing, below the wing root. */
    place(a: LightAnchors) {
      const startZ = a.tail.z;
      const engineY = a.engineY;
      left.localOffset.set(a.leftTip.x * 0.33, engineY, startZ);
      right.localOffset.set(a.rightTip.x * 0.33, engineY, startZ);
      left.points.length = 0;
      right.points.length = 0;
    },
    /** `tint`: the cloud colour of the hour (moonlit at night, warm at sunset). */
    update(pose: ContrailPose, tint: string, toCamera: THREE.Vector3, timeSec: number) {
      const s = contrailStrength(pose.altFt);
      object.visible = s > 0;
      if (!object.visible) {
        if (left.points.length > 0) {
          left.points.length = 0;
          right.points.length = 0;
        }
        return;
      }
      uniforms.uOpacity.value = s;
      uniforms.uColor.value.set(tint);
      uniforms.uTime.value = timeSec;
      const mPerDegLon = M_PER_DEG * Math.max(0.05, Math.cos(pose.lat * RAD));
      updateRibbon(left, pose, toCamera, mPerDegLon);
      updateRibbon(right, pose, toCamera, mPerDegLon);
    },
    dispose() {
      left.geo.dispose();
      right.geo.dispose();
      mat.dispose();
    },
  };
}
