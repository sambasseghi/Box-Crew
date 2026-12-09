import * as THREE from 'three';

// Cel shading that matches the Blender look: flat lit tone, flat shadow tone, a small highlight and a warm rim.
export const LIGHT_DIR = new THREE.Vector3(0.55, 0.58, 0.6).normalize();

const toonVert = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
varying vec3 vWN;
varying vec3 vVN;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vWN = normalize(mat3(modelMatrix) * objectNormal);
  vVN = normalize(transformedNormal);
}`;

const toonFrag = /* glsl */`
uniform vec3 color;
uniform vec3 lightDir;
uniform float opacity;
uniform float rim;
uniform float flash;
varying vec3 vWN;
varying vec3 vVN;
void main() {
  float d = dot(normalize(vWN), lightDir) * 0.5 + 0.5;
  vec3 c = d < 0.47 ? color * vec3(0.6, 0.56, 0.66) : (d > 0.96 ? color * 1.05 : color);
  float facing = 1.0 - abs(normalize(vVN).z);
  if (facing > 0.62) c += vec3(0.22, 0.2, 0.18) * rim;
  c = mix(c, vec3(1.0, 0.97, 0.9), flash);
  gl_FragColor = vec4(c, opacity);
  #include <colorspace_fragment>
}`;

const outlineVert = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
uniform float thickness;
void main() {
  #include <beginnormal_vertex>
  #include <begin_vertex>
  transformed += normalize(objectNormal) * thickness;
  #include <skinbase_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
}`;

const outlineFrag = /* glsl */`
uniform float opacity;
void main() {
  gl_FragColor = vec4(0.03, 0.025, 0.035, opacity);
  #include <colorspace_fragment>
}`;

export interface MatInfo { name: string; color: number[]; kind: 'toon' | 'emit'; alpha: number; strength?: number }

export function makeToon(info: MatInfo): THREE.Material {
  const col = new THREE.Color().setRGB(info.color[0], info.color[1], info.color[2]);
  const transparent = info.alpha < 0.999;
  if (info.kind === 'emit') {
    const m = new THREE.MeshBasicMaterial({ color: col, transparent, opacity: info.alpha, depthWrite: !transparent, toneMapped: false });
    m.name = info.name;
    return m;
  }
  const m = new THREE.ShaderMaterial({
    uniforms: { color: { value: col }, lightDir: { value: LIGHT_DIR }, opacity: { value: info.alpha }, rim: { value: 1 }, flash: { value: 0 } },
    vertexShader: toonVert, fragmentShader: toonFrag, transparent, depthWrite: !transparent,
  });
  m.name = info.name;
  return m;
}

export function makeOutline(thickness: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, opacity: { value: 1 } },
    vertexShader: outlineVert, fragmentShader: outlineFrag, side: THREE.BackSide,
  });
}

// Set the opacity of every material on an object, for Praneel's Shadow.
export function setOpacity(root: THREE.Object3D, o: number) {
  root.traverse((n: any) => {
    if (!n.isMesh) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of mats) {
      const u = m.uniforms?.opacity;
      if (m.userData.baseAlpha === undefined) m.userData.baseAlpha = u ? u.value : m.opacity;
      const a = m.userData.baseAlpha * o;
      if (u) u.value = a; else m.opacity = a;
      const wantT = a < 0.999 || m.userData.baseAlpha < 0.999;
      if (m.transparent !== wantT) { m.transparent = wantT; m.depthWrite = !wantT; m.needsUpdate = true; }
    }
    n.visible = o > 0.01;
  });
}
