import * as THREE from 'three';

const RAD = Math.PI / 180;

/** Deterministic pseudo-random generator for the starfield (same sky every flight). */
function starHash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Soft aircraft silhouette painted once onto a canvas texture for the ground contact shadow.
 * Drawn nose-up (−Y on canvas → −Z in scene when rotated flat onto XZ).
 */
function shadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    g.save();
    g.filter = 'blur(4.5px)';
    g.fillStyle = 'rgba(4, 8, 18, 0.92)';
    // Fuselage
    g.beginPath();
    g.ellipse(64, 64, 5.5, 44, 0, 0, Math.PI * 2);
    g.fill();
    // Swept wings
    g.beginPath();
    g.moveTo(64, 46);
    g.lineTo(116, 68);
    g.lineTo(115, 76);
    g.lineTo(64, 64);
    g.lineTo(13, 76);
    g.lineTo(12, 68);
    g.closePath();
    g.fill();
    // Tailplane
    g.beginPath();
    g.moveTo(64, 92);
    g.lineTo(86, 102);
    g.lineTo(85, 108);
    g.lineTo(64, 102);
    g.lineTo(43, 108);
    g.lineTo(42, 102);
    g.closePath();
    g.fill();
    g.restore();

    // Soft radial ambient occlusion halo under the fuselage
    const ao = g.createRadialGradient(64, 64, 6, 64, 64, 56);
    ao.addColorStop(0, 'rgba(4, 8, 18, 0.35)');
    ao.addColorStop(1, 'rgba(4, 8, 18, 0)');
    g.fillStyle = ao;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface GroundShadow {
  object: THREE.Mesh;
  update(
    aglM: number,
    lengthM: number,
    headingDeg: number,
    sunDir: THREE.Vector3,
    day: number,
  ): void;
  dispose(): void;
}

/**
 * Zero-cost ground contact shadow under the aircraft during taxi, take-off and landing.
 * Shifts opposite the sun azimuth, expands slightly with height, and fades out by ~180 m AGL.
 */
export function createGroundShadow(): GroundShadow {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const map = shadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;

  return {
    object: mesh,
    update(aglM, lengthM, headingDeg, sunDir, day) {
      const clampedAgl = Math.max(0, aglM);
      const heightFade = 1 - Math.max(0, Math.min(1, clampedAgl / 180));
      const opacity = heightFade * heightFade * (0.18 + 0.4 * day);
      mesh.visible = opacity > 0.01;
      if (!mesh.visible) return;
      mat.opacity = opacity;
      // Offset opposite the sun direction on the ground plane; cap shift at low sun angles.
      const shift = Math.min(110, clampedAgl / Math.max(0.28, sunDir.y));
      const horiz = Math.hypot(sunDir.x, sunDir.z) || 1;
      mesh.position.set(
        -(sunDir.x / horiz) * shift,
        -clampedAgl + 0.35,
        -(sunDir.z / horiz) * shift,
      );
      const scale = lengthM * (1.06 + clampedAgl * 0.014);
      mesh.scale.set(scale, 1, scale);
      mesh.rotation.set(0, -headingDeg * RAD, 0);
    },
    dispose() {
      geo.dispose();
      map.dispose();
      mat.dispose();
    },
  };
}

export interface SkyBackdrop {
  object: THREE.Group;
  update(
    sunDir: THREE.Vector3,
    sunColor: string,
    sunGlowOpacity: number,
    starOpacity: number,
    dusk: number,
    timeSec: number,
    pixelRatio: number,
  ): void;
  dispose(): void;
}

/**
 * Infinite-distance sky elements rendered in the custom layer without far-plane clipping:
 * - True-position solar disc + atmospheric corona (sets smoothly at the horizon)
 * - Deterministic night starfield across the upper hemisphere with subtle twinkle
 */
export function createSkyBackdrop(): SkyBackdrop {
  const group = new THREE.Group();

  // --- 1. Night starfield ---
  const STAR_COUNT = 680;
  const starDirs = new Float32Array(STAR_COUNT * 3);
  const starSizes = new Float32Array(STAR_COUNT);
  const starPhases = new Float32Array(STAR_COUNT);
  const starColors = new Float32Array(STAR_COUNT * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < STAR_COUNT; i++) {
    const u = starHash(i * 5 + 1);
    const v = starHash(i * 5 + 2);
    // Bias slightly towards the lower-to-mid sky band visible above the horizon in chase/cockpit views.
    const y = 0.025 + 0.975 * Math.pow(v, 1.35);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = u * Math.PI * 2;
    starDirs[i * 3] = Math.cos(phi) * r;
    starDirs[i * 3 + 1] = y;
    starDirs[i * 3 + 2] = Math.sin(phi) * r;

    const mag = starHash(i * 5 + 3);
    starSizes[i] = 1.4 + mag * mag * 2.8;
    starPhases[i] = starHash(i * 5 + 4) * Math.PI * 2;

    // Realistic subtle star colour temperature (cool blue-white to warm ivory)
    const tint = starHash(i * 5 + 5);
    if (tint < 0.25) tmpColor.setRGB(0.78, 0.88, 1.0);
    else if (tint > 0.8) tmpColor.setRGB(1.0, 0.92, 0.78);
    else tmpColor.setRGB(0.95, 0.97, 1.0);
    starColors[i * 3] = tmpColor.r;
    starColors[i * 3 + 1] = tmpColor.g;
    starColors[i * 3 + 2] = tmpColor.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starDirs, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));

  const starUniforms = {
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
  };
  const starMat = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        // Homogeneous point at infinity (w = 0): zero parallax, pinned just inside the far plane.
        vec4 clip = projectionMatrix * vec4(position * 10000.0, 0.0);
        if (clip.w <= 0.0001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vColor = aColor;
          return;
        }
        gl_Position = vec4(clip.xy, clip.w * 0.99998, clip.w);
        float twinkle = 0.72 + 0.28 * sin(uTime * (1.2 + aSize * 0.35) + aPhase);
        float horizonFade = smoothstep(0.015, 0.095, position.y);
        vAlpha = twinkle * horizonFade;
        vColor = aColor;
        gl_PointSize = aSize * uPixelRatio;
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = dot(p, p) * 4.0;
        if (d > 1.0) discard;
        float core = exp(-d * 3.8);
        gl_FragColor = vec4(vColor, core * vAlpha * uOpacity);
      }`,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -2;
  stars.visible = false;
  group.add(stars);

  // --- 2. Solar disc + atmospheric corona ---
  const sunGeo = new THREE.PlaneGeometry(2, 2);
  const sunUniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() },
    uColor: { value: new THREE.Color('#fff5e4') },
    uOpacity: { value: 0 },
    uDusk: { value: 0 },
  };
  const sunMat = new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying float vRayY;
      void main() {
        vUv = position.xy;
        vec4 centerClip = projectionMatrix * vec4(uSunDir * 10000.0, 0.0);
        if (centerClip.w <= 0.0001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vRayY = -1.0;
          return;
        }
        vec3 upRef = abs(uSunDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 right = normalize(cross(upRef, uSunDir));
        vec3 up = cross(uSunDir, right);
        float angularRadius = 0.24; // ~13.5 deg halo extent
        vec3 ray = normalize(uSunDir + (right * position.x + up * position.y) * angularRadius);
        vRayY = ray.y;
        vec4 clip = projectionMatrix * vec4(ray * 10000.0, 0.0);
        if (clip.w <= 0.0001) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        gl_Position = vec4(clip.xy, clip.w * 0.99995, clip.w);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uDusk;
      varying vec2 vUv;
      varying float vRayY;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        // Horizon occlusion: sun sets softly behind the horizon rather than drawing over land.
        float aboveHorizon = smoothstep(-0.035, 0.035, vRayY);
        float disc = smoothstep(0.11, 0.055, r);
        float innerGlow = exp(-r * 5.2) * 0.65;
        float halo = pow(max(0.0, 1.0 - r), 2.8) * (0.28 + 0.35 * uDusk);
        vec3 coreColor = mix(uColor, vec3(1.0, 0.99, 0.95), disc);
        float intensity = (disc * 0.95 + innerGlow + halo) * uOpacity * aboveHorizon;
        gl_FragColor = vec4(coreColor * intensity, intensity);
        #include <colorspace_fragment>
      }`,
  });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  sunMesh.frustumCulled = false;
  sunMesh.renderOrder = -1;
  sunMesh.visible = false;
  group.add(sunMesh);

  return {
    object: group,
    update(sunDir, sunColor, sunGlowOpacity, starOpacity, dusk, timeSec, pixelRatio) {
      stars.visible = starOpacity > 0.01;
      if (stars.visible) {
        starUniforms.uOpacity.value = starOpacity;
        starUniforms.uTime.value = timeSec;
        starUniforms.uPixelRatio.value = pixelRatio;
      }
      sunMesh.visible = sunGlowOpacity > 0.01;
      if (sunMesh.visible) {
        sunUniforms.uSunDir.value.copy(sunDir);
        sunUniforms.uColor.value.set(sunColor);
        sunUniforms.uOpacity.value = sunGlowOpacity;
        sunUniforms.uDusk.value = dusk;
      }
    },
    dispose() {
      starGeo.dispose();
      starMat.dispose();
      sunGeo.dispose();
      sunMat.dispose();
    },
  };
}
