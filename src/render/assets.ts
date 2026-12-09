import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharId, CHAR_IDS, CHARS } from '../game/defs';
import { makeToon, makeOutline, MatInfo, LIGHT_DIR } from './toon';

export interface CharTemplate { scene: THREE.Object3D; clips: Map<string, THREE.AnimationClip> }
export interface Assets { chars: Record<CharId, CharTemplate>; arena: THREE.Object3D; sky: { low: number[]; high: number[] } }

const base = import.meta.env.BASE_URL + 'assets/';

async function json<T>(name: string): Promise<T> { return (await fetch(base + name)).json(); }

function applyMaterials(root: THREE.Object3D, infos: MatInfo[], outline: number, darkRim = false) {
  const byName = new Map(infos.map(i => [i.name, i]));
  const add: [THREE.Object3D, THREE.Mesh][] = [];
  root.traverse((n: any) => {
    if (!n.isMesh) return;
    const old = n.material as THREE.Material;
    const info = byName.get(old.name.replace(/\.\d+$/, '')) ?? { name: old.name, color: [0.8, 0.8, 0.8], kind: 'toon', alpha: 1 } as MatInfo;
    n.material = makeToon(info);
    // the rim highlight would wash out dark surfaces seen at a low angle, so dark ones get less of it
    if (darkRim && (n.material as any).uniforms?.rim) {
      const [r, g, b] = info.color, lum = 0.3 * r + 0.59 * g + 0.11 * b;
      (n.material as any).uniforms.rim.value = Math.min(1, Math.max(0.08, lum * 1.6));
    }
    n.frustumCulled = false;
    const skip = info.kind === 'emit' || info.alpha < 0.999 || /Ink|White|Iris|Glass|Bulb/.test(info.name);
    if (!skip && outline > 0) {
      const o = n.isSkinnedMesh ? new THREE.SkinnedMesh(n.geometry, makeOutline(outline)) : new THREE.Mesh(n.geometry, makeOutline(outline));
      if (n.isSkinnedMesh) (o as unknown as THREE.SkinnedMesh).bind(n.skeleton, n.bindMatrix);
      o.name = n.name + '_outline'; o.frustumCulled = false; o.userData.outline = true;
      add.push([n.parent, o]);
      o.position.copy(n.position); o.quaternion.copy(n.quaternion); o.scale.copy(n.scale);
    }
  });
  for (const [p, o] of add) p.add(o);
}

// Strip sideways root motion so the game's physics controls where characters go. Keep vertical.
function cleanClip(c: THREE.AnimationClip): THREE.AnimationClip {
  for (const t of c.tracks) {
    if (t.name === 'root.position') {
      for (let i = 0; i < t.values.length; i += 3) { t.values[i] = 0; t.values[i + 2] = 0; }
    }
    // Devan's Rolling Thunder spun backwards: reverse the hip spin so he rolls forward.
    // The spin is around one axis, so swapping x and w mirrors the angle around the curled pose.
    if (c.name === 'Devan_RollingThunder' && t.name === 'hips.quaternion') {
      for (let i = 0; i < t.values.length; i += 4) { const x = t.values[i]; t.values[i] = t.values[i + 3]; t.values[i + 3] = x; }
    }
  }
  return c;
}

export async function loadAssets(progress: (f: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  const files = [...CHAR_IDS, 'garden'];
  let done = 0;
  const load = async (name: string) => {
    const [g, mats] = await Promise.all([loader.loadAsync(base + name + '.glb'), json<MatInfo[]>(name + '_materials.json')]);
    done++; progress(done / files.length);
    return { g, mats };
  };
  const results = await Promise.all(files.map(load));
  const chars = {} as Record<CharId, CharTemplate>;
  CHAR_IDS.forEach((id, i) => {
    const { g, mats } = results[i];
    applyMaterials(g.scene, mats, 0.011);
    const clips = new Map<string, THREE.AnimationClip>();
    for (const c of g.animations) if (c.name.startsWith(CHARS[id].prefix)) clips.set(c.name, cleanClip(c));
    chars[id] = { scene: g.scene, clips };
  });
  const arena = results[files.length - 1];
  applyMaterials(arena.g.scene, arena.mats, 0.02);
  const sky = await json<{ low: number[]; high: number[] }>('sky.json');
  return { chars, arena: arena.g.scene, sky };
}

export function cloneChar(t: CharTemplate): THREE.Object3D {
  const c = SkeletonUtils.clone(t.scene);
  // own materials per instance so one player's colour changes don't affect another
  c.traverse((n: any) => {
    if (!n.isMesh) return;
    const one = (m: THREE.Material) => {
      const c2 = m.clone() as any;
      if (c2.uniforms?.lightDir) c2.uniforms.lightDir.value = LIGHT_DIR;
      return c2 as THREE.Material;
    };
    n.material = Array.isArray(n.material) ? n.material.map(one) : one(n.material);
  });
  return c;
}

/** Load an extra arena's model when it's first needed, with the same toon materials and outlines. */
export async function loadArenaModel(name: string): Promise<THREE.Object3D> {
  const loader = new GLTFLoader();
  const [g, mats] = await Promise.all([loader.loadAsync(base + name + '.glb'), json<MatInfo[]>(name + '_materials.json')]);
  applyMaterials(g.scene, mats, 0.02, true);
  return g.scene;
}
