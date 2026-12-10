import * as THREE from 'three';
import { CharId } from '../game/defs';
import { OUTFITS, FighterLook } from '../game/cosmetics';
import { makeToon, makeOutline } from './toon';

// Dressing a fighter model: outfit colours and a hat. Shared by the match view and the
// character showcase, so what you pick in the locker is exactly what everyone sees.

/** Where each fighter's head is, from the Blender rigs: the top of their hair, half the head's width
 *  and how far forward the face is, all in the model's own units with y up and the face towards +z. */
const HEAD: Record<CharId, { top: number; half: number; eye: number; eyeFront: number; sink: number }> = {
  sam: { top: 2.19, half: 0.58, eye: 1.595, eyeFront: 0.427, sink: 0.16 },   // big curly hair, so hats sit down into it
  ben: { top: 2.14, half: 0.47, eye: 1.595, eyeFront: 0.399, sink: 0.08 },
  dixon: { top: 1.97, half: 0.54, eye: 1.421, eyeFront: 0.438, sink: 0.08 },
  praneel: { top: 2.14, half: 0.48, eye: 1.592, eyeFront: 0.405, sink: 0.07 },
  devan: { top: 2.12, half: 0.525, eye: 1.626, eyeFront: 0.461, sink: 0.07 },
};

/** Recolour a fighter's clothes for an outfit. Outfit 0 puts the normal colours back. */
export function applyOutfit(root: THREE.Object3D, char: CharId, outfit: number) {
  const colours = (OUTFITS[char][outfit] ?? OUTFITS[char][0]).colours;
  root.traverse((n: any) => {
    if (!n.isMesh || n.userData.outline) return;
    for (const m of (Array.isArray(n.material) ? n.material : [n.material]) as any[]) {
      const u = m?.uniforms?.color; if (!u) continue;
      const base = m.userData.baseColour ?? (m.userData.baseColour = u.value.clone());
      const c = colours[m.name];
      if (c) u.value.setRGB(c[0], c[1], c[2]); else u.value.copy(base);
    }
  });
}

// ---- hats, built in head units: 1 is half the head's width, the origin is the top of the head,
// y is up and +z is the way the face points
const toon = (name: string, rgb: [number, number, number]) => makeToon({ name, color: rgb, kind: 'toon', alpha: 1 });
const glow = (rgb: [number, number, number]) => new THREE.MeshBasicMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]), toneMapped: false });

function part(g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, outline = true) {
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m);
  if (outline) { const o = new THREE.Mesh(geo, makeOutline(0.018)); o.frustumCulled = false; o.userData.outline = true; m.add(o); }
  return m;
}

export function makeHat(id: string): THREE.Group | null {
  const g = new THREE.Group();
  switch (id) {
    case 'party': {
      const a = toon('Hat_PartyA', [0.95, 0.3, 0.55]), b = toon('Hat_PartyB', [0.3, 0.75, 0.95]);
      for (let i = 0; i < 4; i++) {
        const r0 = 0.42 * (1 - i / 4), r1 = 0.42 * (1 - (i + 1) / 4);
        const c = part(g, new THREE.CylinderGeometry(Math.max(0.02, r1), r0, 0.3, 18), i % 2 ? b : a);
        c.position.y = 0.15 + i * 0.3;
      }
      part(g, new THREE.SphereGeometry(0.13, 12, 8), toon('Hat_Pom', [1, 0.85, 0.25])).position.y = 1.25;
      g.rotation.z = -0.2; g.position.set(0.12, -0.05, 0);
      break;
    }
    case 'beanie': {
      const wool = toon('Hat_Beanie', [0.85, 0.15, 0.2]);
      const dome = part(g, new THREE.SphereGeometry(1.06, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), wool); dome.scale.y = 0.72; dome.position.y = -0.55;
      part(g, new THREE.CylinderGeometry(1.08, 1.08, 0.28, 22), toon('Hat_BeanieBrim', [0.7, 0.1, 0.15])).position.y = -0.55;
      part(g, new THREE.SphereGeometry(0.22, 12, 8), toon('Hat_BeanieBob', [0.95, 0.95, 0.97])).position.y = 0.25;
      break;
    }
    case 'shades': {
      const black = toon('Hat_Shades', [0.04, 0.04, 0.05]);
      // big lenses to cover the big cartoon eyes, with thin arms back to the ears
      // built around the eyes: y 0 is eye height and z 0 is the front of the eyes
      for (const s of [-1, 1]) {
        const lens = part(g, new THREE.BoxGeometry(0.78, 0.46, 0.08), black); lens.position.set(s * 0.42, 0, 0.04);
        const arm = part(g, new THREE.BoxGeometry(0.035, 0.05, 0.75), black, false); arm.position.set(s * 0.84, 0.1, -0.34);
        const shine = part(g, new THREE.BoxGeometry(0.2, 0.06, 0.02), toon('Hat_ShadesShine', [0.9, 0.95, 1.0]), false); shine.position.set(s * 0.42 - 0.14, 0.12, 0.09); shine.rotation.z = 0.5;
      }
      part(g, new THREE.BoxGeometry(0.16, 0.07, 0.06), black, false).position.set(0, 0.12, 0.04);
      g.userData.onFace = true;
      break;
    }
    case 'cap': {
      const blue = toon('Hat_Cap', [0.12, 0.3, 0.8]);
      const dome = part(g, new THREE.SphereGeometry(1.04, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), blue); dome.scale.y = 0.62; dome.position.y = -0.42;
      const brim = part(g, new THREE.CylinderGeometry(0.75, 0.75, 0.07, 20, 1, false, -Math.PI / 2, Math.PI), toon('Hat_CapBrim', [0.08, 0.2, 0.6]));
      brim.position.set(0, -0.42, 0.62); brim.scale.set(1, 1, 0.9); brim.rotation.x = 0.08;
      part(g, new THREE.SphereGeometry(0.1, 10, 6), blue).position.y = 0.22;
      break;
    }
    case 'headphones': {
      const black = toon('Hat_Phones', [0.08, 0.08, 0.1]), pad = toon('Hat_PhonesPad', [0.85, 0.2, 0.25]);
      const band = part(g, new THREE.TorusGeometry(1.08, 0.08, 8, 24, Math.PI), black); band.position.y = -0.95;
      for (const s of [-1, 1]) {
        const cup = part(g, new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16), black); cup.rotation.z = Math.PI / 2; cup.position.set(s * 1.1, -1.05, 0);
        const p = part(g, new THREE.CylinderGeometry(0.26, 0.26, 0.06, 16), pad, false); p.rotation.z = Math.PI / 2; p.position.set(s * 1.23, -1.05, 0);
      }
      break;
    }
    case 'cowboy': {
      const brown = toon('Hat_Cowboy', [0.45, 0.27, 0.12]);
      const brim = part(g, new THREE.CylinderGeometry(1.75, 1.75, 0.07, 28), brown); brim.position.y = -0.3; brim.scale.z = 0.85;
      part(g, new THREE.CylinderGeometry(0.78, 0.92, 0.75, 22), brown).position.y = 0.06;
      part(g, new THREE.CylinderGeometry(0.93, 0.93, 0.14, 22), toon('Hat_CowboyBand', [0.12, 0.08, 0.05])).position.y = -0.2;
      break;
    }
    case 'halo': {
      const ring = part(g, new THREE.TorusGeometry(0.7, 0.08, 10, 28), glow([1.0, 0.9, 0.45]), false); ring.rotation.x = Math.PI / 2; ring.position.y = 0.55;
      g.userData.float = ring;
      break;
    }
    case 'crown': {
      const gold = toon('Hat_Crown', [0.95, 0.72, 0.15]), gem = toon('Hat_Gem', [0.85, 0.08, 0.15]);
      part(g, new THREE.CylinderGeometry(0.72, 0.68, 0.32, 20, 1, true), gold).position.y = 0.0;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = part(g, new THREE.ConeGeometry(0.16, 0.38, 8), gold); spike.position.set(Math.sin(a) * 0.7, 0.33, Math.cos(a) * 0.7);
        const ball = part(g, new THREE.SphereGeometry(0.07, 8, 6), gold, false); ball.position.set(Math.sin(a) * 0.7, 0.54, Math.cos(a) * 0.7);
        const jewel = part(g, new THREE.SphereGeometry(0.09, 8, 6), gem, false); jewel.position.set(Math.sin(a + 0.63) * 0.73, 0.0, Math.cos(a + 0.63) * 0.73);
      }
      g.position.y = 0.05;
      break;
    }
    default: return null;
  }
  return g;
}

/**
 * Put a hat on a fighter. It's pinned to the head bone so it follows every head movement. Call this
 * while the model is still in its rest pose, right after it's made.
 */
export function putOnHat(root: THREE.Object3D, bones: Map<string, THREE.Bone>, char: CharId, id: string): THREE.Object3D | null {
  const old = root.userData.hat as THREE.Object3D | undefined;
  if (old) { old.parent?.remove(old); root.userData.hat = null; }
  const hat = id ? makeHat(id) : null;
  const head = bones.get('head');
  if (!hat || !head) return null;
  const h = HEAD[char];
  // where the hat sits in the model's own space: on top of the head, or on the face for sunglasses
  const place = new THREE.Object3D();
  if (hat.userData.onFace) place.position.set(0, h.eye, h.eyeFront);
  else place.position.set(0, h.top - h.sink * h.half, 0);
  place.scale.setScalar(h.half);
  place.add(hat);
  // the head bone's rest place inside the model, so the hat can be expressed relative to it
  const saved = { p: root.position.clone(), q: root.quaternion.clone(), s: root.scale.clone() };
  root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const rel = head.matrixWorld.clone().invert().multiply(place.matrix.compose(place.position, place.quaternion, place.scale));
  root.position.copy(saved.p); root.quaternion.copy(saved.q); root.scale.copy(saved.s); root.updateMatrixWorld(true);
  const holder = new THREE.Group();
  rel.decompose(holder.position, holder.quaternion, holder.scale);
  holder.add(hat);
  head.add(holder);
  root.userData.hat = holder;
  return holder;
}

/** Dress a model in a look: outfit colours and a hat. */
export function dress(root: THREE.Object3D, bones: Map<string, THREE.Bone>, char: CharId, look: FighterLook) {
  applyOutfit(root, char, look.outfit);
  putOnHat(root, bones, char, look.hat);
}

/** Give the halo its gentle bob. */
export function animateHat(root: THREE.Object3D, t: number) {
  const ring = (root.userData.hat as THREE.Object3D | undefined)?.children[0]?.userData?.float as THREE.Object3D | undefined;
  if (ring) ring.position.y = 0.55 + Math.sin(t * 2.5) * 0.06;
}
