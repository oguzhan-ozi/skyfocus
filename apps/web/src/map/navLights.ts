import * as THREE from 'three';

/** Light positions on the airframe, in the plane group's frame (nose −Z, right +X, up +Y, m). */
export interface LightAnchors {
  leftTip: THREE.Vector3;
  rightTip: THREE.Vector3;
  tail: THREE.Vector3;
  nose: THREE.Vector3;
  /** Top of the fuselage, a little behind the wing (red anti-collision beacon). */
  beacon: THREE.Vector3;
  /** Vertical level of the under-wing engine nacelles / wing root (unaffected by upturned winglets). */
  engineY: number;
}

/** Extreme vertices of an object (wingtips = min/max X, nose/tail = min/max Z, beacon = top near mid). */
export function findAnchors(obj: THREE.Object3D): LightAnchors {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const v = new THREE.Vector3();
  const a = {
    leftTip: new THREE.Vector3(Infinity, 0, 0),
    rightTip: new THREE.Vector3(-Infinity, 0, 0),
    tail: new THREE.Vector3(0, 0, -Infinity),
    nose: new THREE.Vector3(0, 0, Infinity),
    beacon: new THREE.Vector3(0, -Infinity, 0),
    engineY: Infinity,
  };
  // Pass 1: extremes
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    if (!p) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      if (v.x < a.leftTip.x) a.leftTip.copy(v);
      if (v.x > a.rightTip.x) a.rightTip.copy(v);
      if (v.z > a.tail.z) a.tail.copy(v);
      if (v.z < a.nose.z) a.nose.copy(v);
      if (Math.abs(v.x) < 0.5 && Math.abs(v.z) < 4 && v.y > a.beacon.y) a.beacon.copy(v);
    }
  });
  if (!Number.isFinite(a.beacon.y)) a.beacon.set(0, 2, 0);
  if (!Number.isFinite(a.nose.z)) a.nose.set(0, 0, -18);

  // Pass 2: sample engine/wing-root Y around 25–40% half-span so upturned winglets never pull it up.
  const halfSpan = Math.max(Math.abs(a.leftTip.x), Math.abs(a.rightTip.x));
  const minX = halfSpan * 0.24;
  const maxX = halfSpan * 0.42;
  let sumY = 0;
  let countY = 0;
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    if (!p) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const ax = Math.abs(v.x);
      if (ax >= minX && ax <= maxX) {
        if (v.y < a.engineY) a.engineY = v.y;
        sumY += v.y;
        countY++;
      }
    }
  });
  if (!Number.isFinite(a.engineY)) a.engineY = a.beacon.y - 3.2;
  else if (countY > 0) a.engineY = (a.engineY + sumY / countY) * 0.5;
  return a;
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.82)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

/**
 * Position lights (left red, right green, tail white), white wingtip strobes (double flash),
 * red anti-collision beacon, and low-altitude landing/taxi lights with volumetric cones (< 10,000 ft).
 */
export function createNavLights() {
  const map = glowTexture();
  const make = (color: number) => {
    const mat = new THREE.PointsMaterial({
      color,
      map,
      size: 10,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const geo = new THREE.BufferGeometry();
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return { pts, mat, geo };
  };
  const red = make(0xff2a1a);
  const green = make(0x22ff66);
  const white = make(0xffffff);
  const strobe = make(0xffffff);
  const beacon = make(0xff3020);
  const landingFlare = make(0xfff4d8);

  // Soft additive landing-light beams extending forward (−Z) and slightly down from the wing roots.
  const BEAM_LEN = 56;
  const coneGeo = new THREE.CylinderGeometry(3.2, 0.28, BEAM_LEN, 16, 1, true);
  coneGeo.rotateX(Math.PI / 2); // +Y → +Z, then flip along −Z
  coneGeo.translate(0, 0, -BEAM_LEN / 2);
  const coneUniforms = {
    uOpacity: { value: 0 },
  };
  const coneMat = new THREE.ShaderMaterial({
    uniforms: coneUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying float vAlong;
      varying vec3 vNormal;
      void main() {
        // position.z goes from 0 (emitter) to -BEAM_LEN (tip)
        vAlong = clamp(-position.z / ${BEAM_LEN.toFixed(1)}, 0.0, 1.0);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlong;
      varying vec3 vNormal;
      void main() {
        float lengthFade = pow(1.0 - vAlong, 2.5) * smoothstep(0.0, 0.08, vAlong);
        // True silhouette edge falloff to 0 so the beam has no hard cone rim
        float edge = pow(abs(vNormal.z), 2.4);
        float a = lengthFade * edge * uOpacity;
        if (a < 0.002) discard;
        gl_FragColor = vec4(1.0, 0.95, 0.84, a);
      }`,
  });
  const leftCone = new THREE.Mesh(coneGeo, coneMat);
  const rightCone = new THREE.Mesh(coneGeo, coneMat);
  leftCone.rotation.x = -0.09; // angle slightly down toward the runway
  rightCone.rotation.x = -0.09;
  leftCone.frustumCulled = false;
  rightCone.frustumCulled = false;
  const landingGroup = new THREE.Group().add(leftCone, rightCone);
  landingGroup.visible = false;

  const group = new THREE.Group().add(
    red.pts,
    green.pts,
    white.pts,
    strobe.pts,
    beacon.pts,
    landingFlare.pts,
    landingGroup,
  );
  const set = (g: THREE.BufferGeometry, ps: THREE.Vector3[]) =>
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        ps.flatMap((p) => p.toArray()),
        3,
      ),
    );

  return {
    object: group,
    place(a: LightAnchors) {
      set(red.geo, [a.leftTip]);
      set(green.geo, [a.rightTip]);
      set(white.geo, [a.tail]);
      set(strobe.geo, [a.leftTip, a.rightTip, a.tail]);
      set(beacon.geo, [a.beacon]);

      const rootX = Math.max(2.2, Math.abs(a.leftTip.x) * 0.17);
      const rootZ = a.nose.z * 0.32;
      const rootY = a.engineY + 0.45;
      const noseGear = new THREE.Vector3(0, a.engineY - 0.3, a.nose.z * 0.82);
      const leftRoot = new THREE.Vector3(-rootX, rootY, rootZ);
      const rightRoot = new THREE.Vector3(rootX, rootY, rootZ);
      set(landingFlare.geo, [leftRoot, rightRoot, noseGear]);
      leftCone.position.copy(leftRoot);
      rightCone.position.copy(rightRoot);
    },
    /** `night` 0..1 grows the glow; strobes flash ~1 Hz (double), beacon ~1 Hz, landing lights < 10,000 ft. */
    update(timeSec: number, night: number, pixelRatio: number, altFt: number, camDistM: number) {
      const distScale = Math.max(0.65, Math.min(1.35, 110 / Math.max(25, camDistM)));
      const base = (5 + 9 * night) * pixelRatio * distScale;
      red.mat.size = green.mat.size = white.mat.size = base;

      const ph = timeSec % 1.2;
      const strobeOn = ph < 0.05 || (ph > 0.15 && ph < 0.2);
      strobe.pts.visible = strobeOn;
      if (strobeOn) strobe.mat.size = base * 2.6;

      const bp = timeSec % 1;
      const beaconOn = bp < 0.12;
      beacon.pts.visible = beaconOn;
      if (beaconOn) beacon.mat.size = base * 1.45;

      // Landing / taxi lights on below 10,000 ft (aviation FL100 standard)
      const landingOn = altFt < 10_000;
      landingFlare.pts.visible = landingOn;
      landingGroup.visible = landingOn && night > 0.08;
      if (landingOn) {
        const altFade = Math.min(1, (10_000 - altFt) / 1200);
        landingFlare.mat.size = (6 + 11 * night) * pixelRatio * distScale * altFade;
        coneUniforms.uOpacity.value = (0.04 + 0.24 * night) * altFade;
      }
    },
    dispose() {
      map.dispose();
      coneGeo.dispose();
      coneMat.dispose();
      for (const l of [red, green, white, strobe, beacon, landingFlare]) {
        l.geo.dispose();
        l.mat.dispose();
      }
    },
  };
}
