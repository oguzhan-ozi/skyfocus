import * as THREE from 'three';
import type { LightAnchors } from './navLights';

/** Visible length of each trail behind its start, metres. */
export const CONTRAIL_M = 700;
const PEAK = 0.55;
const RISE_M = 25;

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

/** Two trails behind the engines, in the aircraft frame (+X right, +Y up, +Z aft). D31. */
export function createContrails() {
  // Open tube along +Z from 0 (narrow, at the engine) to CONTRAIL_M (spread out).
  const geo = new THREE.CylinderGeometry(6, 0.8, CONTRAIL_M, 12, 32, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, CONTRAIL_M / 2);
  const pos = geo.getAttribute('position');
  const fade = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) fade[i] = contrailAlpha(pos.getZ(i));
  geo.setAttribute('fade', new THREE.BufferAttribute(fade, 1));
  const uniforms = {
    uColor: { value: new THREE.Color(1, 1, 1) },
    uOpacity: { value: 0 },
    /** Unit vector aircraft → camera in the scene frame (the camera here has no world position). */
    uToCamera: { value: new THREE.Vector3(0, 1, 0) },
  };
  // A plain tube has hard edges (two grey rails); fading where its surface turns away from the
  // camera makes it a soft streak of vapour.
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute float fade;
      varying float vFade;
      varying vec3 vNormal;
      varying vec3 vAxis;
      void main() {
        vFade = fade;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vAxis = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform vec3 uToCamera;
      varying float vFade;
      varying vec3 vNormal;
      varying vec3 vAxis;
      void main() {
        // Only the view direction across the tube counts: seen from behind, along the trail, it
        // must still look like a soft streak, not vanish.
        vec3 across = uToCamera - vAxis * dot(uToCamera, vAxis);
        float facing = length(across) < 1e-3 ? 1.0 : abs(dot(normalize(vNormal), normalize(across)));
        gl_FragColor = vec4(uColor, vFade * uOpacity * facing * facing);
        #include <colorspace_fragment>
      }`,
  });
  const left = new THREE.Mesh(geo, mat);
  const right = new THREE.Mesh(geo, mat);
  const object = new THREE.Group().add(left, right);
  object.visible = false;

  return {
    object,
    /** Engines sit about a third of the way out along the wing, a little below it. */
    place(a: LightAnchors) {
      const startZ = a.tail.z;
      left.position.set(a.leftTip.x * 0.33, a.leftTip.y - 1.2, startZ);
      right.position.set(a.rightTip.x * 0.33, a.rightTip.y - 1.2, startZ);
    },
    /** `tint`: the cloud colour of the hour (moonlit at night, warm at sunset). */
    update(altFt: number, tint: string, toCamera: THREE.Vector3) {
      const s = contrailStrength(altFt);
      object.visible = s > 0;
      uniforms.uOpacity.value = s;
      uniforms.uColor.value.set(tint);
      uniforms.uToCamera.value.copy(toCamera);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
