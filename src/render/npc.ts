import * as THREE from 'three';
import { makeToon, makeOutline } from './toon';
import { TEX } from './fx';

// Background people for the arenas: simple figures in the same toon style as the fighters,
// with big heads and ink outlines. They are scenery only, nobody can hit or stand on them.
// They face the camera and move on the beat.

type Rgb = [number, number, number];
export type HairStyle = 'long' | 'bun' | 'pony' | 'short';
export type Bottom = 'dress' | 'skirt' | 'trousers';
export type Dance = 'wave' | 'sway' | 'groove' | 'dj';

export interface NpcSpec {
  skin: Rgb; hair: Rgb; hairStyle: HairStyle;
  top: Rgb; bottom: Rgb; bottomStyle: Bottom; shoes: Rgb;
  headphones?: boolean; dance: Dance; phase?: number;
}

const mats = new Map<string, THREE.Material>();
const toon = (c: Rgb) => {
  const k = c.join(',');
  if (!mats.has(k)) mats.set(k, makeToon({ name: 'NPC', color: c, kind: 'toon', alpha: 1 }));
  return mats.get(k)!;
};
const line = makeOutline(0.012);
const ink: Rgb = [0.02, 0.018, 0.025];

function part(geo: THREE.BufferGeometry, c: Rgb, outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(c));
  if (outline) m.add(new THREE.Mesh(geo, line));
  return m;
}
const capsule = (r: number, len: number, c: Rgb) => { const g = new THREE.CapsuleGeometry(r, len, 6, 12); g.translate(0, -len / 2 - r * 0.6, 0); return part(g, c); };

export class Npc {
  root = new THREE.Group();
  private hips = new THREE.Group(); private torso = new THREE.Group(); private head = new THREE.Group();
  private armA = new THREE.Group(); private foreA = new THREE.Group();
  private armB = new THREE.Group(); private foreB = new THREE.Group();
  private legA = new THREE.Group(); private shinA = new THREE.Group();
  private legB = new THREE.Group(); private shinB = new THREE.Group();
  private phase: number;

  constructor(private spec: NpcSpec) {
    this.phase = spec.phase ?? 0;
    const s = spec;
    this.root.add(this.hips);
    this.hips.position.y = 0.62;
    // legs, with the trousers colour or bare skin under a dress or skirt
    const legCol = s.bottomStyle === 'trousers' ? s.bottom : s.skin;
    for (const [leg, shin, x] of [[this.legA, this.shinA, -0.08], [this.legB, this.shinB, 0.08]] as const) {
      leg.position.set(x, 0, 0); this.hips.add(leg);
      leg.add(capsule(0.065, 0.2, legCol));
      shin.position.y = -0.3; leg.add(shin);
      shin.add(capsule(0.055, 0.18, legCol));
      const shoe = part(new THREE.BoxGeometry(0.12, 0.07, 0.2), s.shoes);
      shoe.position.set(0, -0.29, 0.03); shin.add(shoe);
    }
    // torso and what's worn on the bottom half
    this.hips.add(this.torso);
    const body = part(new THREE.CapsuleGeometry(0.16, 0.2, 6, 14), s.top);
    body.position.y = 0.22; body.scale.z = 0.8; this.torso.add(body);
    if (s.bottomStyle === 'dress' || s.bottomStyle === 'skirt') {
      const h = s.bottomStyle === 'dress' ? 0.36 : 0.22;
      const g = new THREE.CylinderGeometry(0.15, 0.25, h, 16, 1, true);
      const skirt = part(g, s.bottom); skirt.position.y = 0.06 - h / 2 + 0.02;
      (skirt.material as THREE.Material).side = THREE.DoubleSide;
      this.hips.add(skirt);
    } else {
      const shorts = part(new THREE.CylinderGeometry(0.155, 0.16, 0.12, 16), s.bottom);
      shorts.position.y = 0.0; this.hips.add(shorts);
    }
    // arms
    for (const [arm, fore, x] of [[this.armA, this.foreA, -0.2], [this.armB, this.foreB, 0.2]] as const) {
      arm.position.set(x, 0.4, 0); this.torso.add(arm);
      arm.add(capsule(0.05, 0.14, s.top));
      fore.position.y = -0.22; arm.add(fore);
      fore.add(capsule(0.042, 0.12, s.skin));
      const hand = part(new THREE.SphereGeometry(0.055, 10, 8), s.skin); hand.position.y = -0.22; fore.add(hand);
    }
    // the big head, hair and a simple face
    this.head.position.y = 0.48; this.torso.add(this.head);
    const skull = part(new THREE.SphereGeometry(0.27, 20, 16), s.skin); skull.position.y = 0.25; this.head.add(skull);
    this.hair(s);
    for (const x of [-0.09, 0.09]) {
      const eye = part(new THREE.SphereGeometry(0.035, 10, 8), ink, false);
      eye.scale.set(0.8, 1.25, 0.5); eye.position.set(x, 0.26, 0.255); this.head.add(eye);
      const glint = part(new THREE.SphereGeometry(0.011, 6, 6), [1, 1, 1], false);
      glint.position.set(x + 0.012, 0.28, 0.272); this.head.add(glint);
    }
    const mouth = part(new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI), ink, false);
    mouth.rotation.z = Math.PI; mouth.position.set(0, 0.17, 0.262); this.head.add(mouth);
    if (s.headphones) {
      const band = part(new THREE.TorusGeometry(0.29, 0.025, 6, 20, Math.PI), [0.08, 0.08, 0.1]);
      band.position.y = 0.27; this.head.add(band);
      for (const x of [-0.28, 0.28]) {
        const cup = part(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14), [0.08, 0.08, 0.1]);
        cup.rotation.z = Math.PI / 2; cup.position.set(x, 0.25, 0); this.head.add(cup);
      }
    }
    // a soft shadow on the floor
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.position.y = 0.01; this.root.add(shadow);
  }

  private hair(s: NpcSpec) {
    const cap = part(new THREE.SphereGeometry(0.29, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), s.hair);
    cap.position.set(0, 0.27, -0.015); this.head.add(cap);
    if (s.hairStyle === 'long') {
      const back = part(new THREE.CapsuleGeometry(0.22, 0.32, 6, 14), s.hair);
      back.scale.z = 0.55; back.position.set(0, 0.08, -0.12); this.head.add(back);
    } else if (s.hairStyle === 'bun') {
      const bun = part(new THREE.SphereGeometry(0.11, 12, 10), s.hair); bun.position.set(0, 0.56, -0.08); this.head.add(bun);
    } else if (s.hairStyle === 'pony') {
      const tail = part(new THREE.CapsuleGeometry(0.07, 0.3, 6, 10), s.hair);
      tail.position.set(0, 0.2, -0.3); tail.rotation.x = 0.35; this.head.add(tail);
    }
  }

  /**
   * beat: beats since the club started. energy: 0 normal, 1 after a drop. building: the build up before a drop.
   */
  update(beat: number, energy: number, building: boolean) {
    const b = beat + this.phase, ph = b * Math.PI * 2;
    const bounce = Math.abs(Math.sin(ph / 2));
    const big = 1 + energy * 0.6;
    const reset = (g: THREE.Group) => g.rotation.set(0, 0, 0);
    [this.torso, this.head, this.armA, this.foreA, this.armB, this.foreB, this.legA, this.shinA, this.legB, this.shinB].forEach(reset);
    this.hips.position.set(0, 0.62 - bounce * 0.035 * big, 0);
    // knees give a little on every beat
    const knee = bounce * 0.25 * big;
    this.legA.rotation.x = -knee; this.shinA.rotation.x = knee * 1.6;
    this.legB.rotation.x = -knee; this.shinB.rotation.x = knee * 1.6;
    this.head.rotation.x = Math.sin(ph) * 0.12;

    switch (this.spec.dance) {
      case 'wave': { // both arms up, waving side to side
        const w = Math.sin(ph / 2);
        this.armA.rotation.z = -2.5 - w * 0.25; this.armB.rotation.z = 2.5 - w * 0.25;
        this.foreA.rotation.z = -0.3 + w * 0.3; this.foreB.rotation.z = 0.3 + w * 0.3;
        this.torso.rotation.z = w * 0.12 * big;
        break;
      }
      case 'sway': { // stepping side to side, hands moving in front
        const w = Math.sin(ph / 4);
        this.hips.position.x = w * 0.12 * big;
        this.torso.rotation.z = -w * 0.15;
        this.armA.rotation.set(-0.6 - bounce * 0.3, 0, -0.35); this.foreA.rotation.x = -1.3;
        this.armB.rotation.set(-0.6 - (1 - bounce) * 0.3, 0, 0.35); this.foreB.rotation.x = -1.3;
        this.head.rotation.z = w * 0.15;
        break;
      }
      case 'groove': { // one arm pumping on the beat, the other on the hip
        this.armB.rotation.z = 2.2 + bounce * 0.5 * big; this.foreB.rotation.z = 0.4 - bounce * 0.4;
        this.armA.rotation.z = -0.6; this.foreA.rotation.z = 1.6;
        this.torso.rotation.y = Math.sin(ph / 2) * 0.25;
        this.hips.rotation.y = -Math.sin(ph / 2) * 0.15;
        break;
      }
      case 'dj': { // nodding along, one hand on the deck, one on the headphones, fist up after a drop
        this.head.rotation.x = 0.1 + bounce * 0.22;
        this.armA.rotation.set(-0.9, 0, -0.25); this.foreA.rotation.x = -0.8 + Math.sin(ph * 2) * 0.15; // scratching
        if (energy > 0) { this.armB.rotation.z = 2.6 + bounce * 0.3; this.foreB.rotation.z = 0.2; }
        else { this.armB.rotation.set(-0.3, 0, 2.2); this.foreB.rotation.z = 2.0; } // hand to the headphones
        break;
      }
    }
    // the build up: everyone's arms go up in anticipation
    if (building && this.spec.dance !== 'dj') {
      this.armA.rotation.set(0, 0, -2.8); this.armB.rotation.set(0, 0, 2.8);
      this.foreA.rotation.set(0, 0, 0); this.foreB.rotation.set(0, 0, 0);
    }
    // jumping for a moment after the drop
    if (energy > 0 && this.spec.dance !== 'dj') this.hips.position.y += Math.max(0, Math.sin(ph)) * 0.12;
  }
}
