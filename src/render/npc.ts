import * as THREE from 'three';
import { makeToon, makeOutline } from './toon';
import { TEX } from './fx';

// Background people for the arenas: simple figures in the same toon style as the fighters,
// with big heads and ink outlines. They face the camera and move on the beat.
// While the arena is 3D they can be knocked about: they flail, sit there dazed with stars
// round their head, then walk back to their spot rubbing their head.

type Rgb = [number, number, number];
export type HairStyle = 'long' | 'bun' | 'pony' | 'short' | 'beanie';
export type Bottom = 'dress' | 'skirt' | 'trousers';
export type Dance = 'wave' | 'sway' | 'groove' | 'dj' | 'vendor';

export interface NpcSpec {
  skin: Rgb; hair: Rgb; hairStyle: HairStyle;
  top: Rgb; bottom: Rgb; bottomStyle: Bottom; shoes: Rgb;
  headphones?: boolean; dance: Dance; phase?: number; hat?: Rgb; scarf?: Rgb;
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
  // reacting to hits, following the game's state for this person
  private mode = 0; private seq = 0; private hurtT = 99; private walkT = 0;
  private lastY = 0; private vy = 0; private landedAt = -1; private squash = 0; private baseScale = 1;
  private stars = new THREE.Group();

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
    if (s.scarf) {
      const sc = part(new THREE.TorusGeometry(0.16, 0.06, 8, 16), s.scarf); sc.rotation.x = Math.PI / 2; sc.position.y = 0.44; this.torso.add(sc);
      const end = part(new THREE.BoxGeometry(0.1, 0.24, 0.04), s.scarf); end.position.set(0.08, 0.3, 0.15); end.rotation.z = 0.15; this.torso.add(end);
    }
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
    // dizzy stars, shown while they sit dazed after a hit
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.star, color: 0xfff2a0, transparent: true, depthWrite: false, toneMapped: false }));
      st.scale.setScalar(0.26); st.renderOrder = 5; this.stars.add(st);
    }
    this.stars.position.y = 0.74; this.stars.visible = false; this.head.add(this.stars);
  }

  /** Follow the game: where they are, 0 at home, 1 knocked about, 2 walking home, the hit count, and facing. */
  follow(x: number, y: number, d: number, st: number, seq: number, face: number, dt: number) {
    if (seq > this.seq) { this.hurtT = 0; this.landedAt = -1; this.squash = 1; }
    this.seq = seq;
    if (this.mode !== 2 && st === 2) this.walkT = 0;
    this.mode = st;
    if (dt > 0) this.vy += ((y - this.lastY) / dt - this.vy) * Math.min(1, dt * 20);
    this.lastY = y;
    this.root.position.set(x, y, -d);
    // turn smoothly, quicker when hit
    const diff = Math.atan2(Math.sin(face - this.root.rotation.y), Math.cos(face - this.root.rotation.y));
    this.root.rotation.y += diff * Math.min(1, dt * (st === 1 ? 18 : 8));
    this.hurtT += dt; this.walkT += dt;
    if (this.baseScale === 1 && this.root.scale.x !== 1) this.baseScale = this.root.scale.x;
    this.squash = Math.max(0, this.squash - dt * 5);
    const sq = 1 - 0.18 * this.squash;
    this.root.scale.set(this.baseScale / Math.sqrt(sq), this.baseScale * sq, this.baseScale / Math.sqrt(sq));
  }

  private hair(s: NpcSpec) {
    const cap = part(new THREE.SphereGeometry(0.29, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), s.hair);
    cap.position.set(0, 0.27, -0.015); this.head.add(cap);
    if (s.hairStyle === 'long') {
      const back = part(new THREE.CapsuleGeometry(0.22, 0.32, 6, 14), s.hair);
      back.scale.z = 0.55; back.position.set(0, 0.08, -0.12); this.head.add(back);
    } else if (s.hairStyle === 'bun') {
      const bun = part(new THREE.SphereGeometry(0.11, 12, 10), s.hair); bun.position.set(0, 0.56, -0.08); this.head.add(bun);
    } else if (s.hairStyle === 'beanie') {
      // a woolly hat pulled down over the hair, with a folded brim and a bobble
      const c = s.hat ?? [0.6, 0.1, 0.1];
      const hat = part(new THREE.SphereGeometry(0.305, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), c);
      hat.position.set(0, 0.31, -0.01); this.head.add(hat);
      const brim = part(new THREE.CylinderGeometry(0.31, 0.31, 0.09, 20), c); brim.position.set(0, 0.33, -0.01); this.head.add(brim);
      const bob = part(new THREE.SphereGeometry(0.08, 10, 8), [0.92, 0.92, 0.95]); bob.position.set(0, 0.64, -0.01); this.head.add(bob);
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
      case 'vendor': { // holding a mug, giving a wave every few bars
        this.torso.rotation.z = Math.sin(ph / 4) * 0.06;
        this.armA.rotation.set(-1.0, 0, -0.25); this.foreA.rotation.x = -1.5;
        if ((b % 16) < 3) { this.armB.rotation.set(0, 0, 2.6); this.foreB.rotation.z = 0.3 + Math.sin(ph * 2) * 0.45; }
        else { this.armB.rotation.set(-0.8, 0, 0.3); this.foreB.rotation.x = -1.3; }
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
    if (building && this.spec.dance !== 'dj' && this.spec.dance !== 'vendor') {
      this.armA.rotation.set(0, 0, -2.8); this.armB.rotation.set(0, 0, 2.8);
      this.foreA.rotation.set(0, 0, 0); this.foreB.rotation.set(0, 0, 0);
    }
    // jumping for a moment after the drop
    if (energy > 0 && this.spec.dance !== 'dj') this.hips.position.y += Math.max(0, Math.sin(ph)) * 0.12;
    this.stars.visible = false;
    if (this.mode === 1) this.hurtPose();
    else if (this.mode === 2) this.walkPose();
  }

  private hurtPose() {
    const t = this.hurtT;
    const all = [this.torso, this.head, this.armA, this.foreA, this.armB, this.foreB, this.legA, this.shinA, this.legB, this.shinB];
    all.forEach(g => g.rotation.set(0, 0, 0));
    this.hips.rotation.set(0, 0, 0);
    const air = t < 0.25 || Math.abs(this.vy) > 0.6;
    if (air && this.landedAt < 0) {
      // flying: arms and legs everywhere
      const w = Math.sin(t * 28);
      this.hips.position.set(0, 0.62, 0);
      this.torso.rotation.x = -0.45; this.head.rotation.x = -0.4;
      this.armA.rotation.set(0, 0, -2.2 - w * 0.4); this.armB.rotation.set(0, 0, 2.2 - w * 0.4);
      this.foreA.rotation.z = -0.5 + w * 0.5; this.foreB.rotation.z = 0.5 + w * 0.5;
      this.legA.rotation.x = -0.9 + w * 0.5; this.shinA.rotation.x = 1.2;
      this.legB.rotation.x = -0.5 - w * 0.5; this.shinB.rotation.x = 1.0;
      return;
    }
    if (this.landedAt < 0) { this.landedAt = t; this.squash = 0.8; }
    const down = t - this.landedAt;
    if (t < 1.7) {
      // sat on the floor, propped on their hands, head going round with stars
      const k = Math.min(1, down * 8);
      this.hips.position.set(0, 0.62 - 0.42 * k, 0);
      this.legA.rotation.set(-1.45 * k, 0, -0.15); this.shinA.rotation.x = 0.35 * k;
      this.legB.rotation.set(-1.3 * k, 0, 0.15); this.shinB.rotation.x = 0.5 * k;
      this.torso.rotation.x = -0.35 * k;
      this.armA.rotation.set(0.7 * k, 0, -0.5); this.armB.rotation.set(0.7 * k, 0, 0.5);
      this.head.rotation.set(Math.cos(t * 7) * 0.2, 0, Math.sin(t * 7) * 0.25);
      this.stars.visible = true;
    } else {
      // back up, wobbling on their feet
      const w = t * 6;
      this.hips.position.set(Math.sin(w) * 0.05, 0.6, 0);
      this.torso.rotation.set(Math.cos(w) * 0.12, 0, Math.sin(w) * 0.18);
      this.head.rotation.set(Math.cos(w + 1) * 0.2, 0, Math.sin(w + 1) * 0.3);
      this.armA.rotation.set(0, 0, -0.25 - Math.sin(w) * 0.15); this.armB.rotation.set(0, 0, 0.25 - Math.sin(w) * 0.15);
      this.legA.rotation.x = -0.15; this.shinA.rotation.x = 0.3; this.legB.rotation.x = -0.1; this.shinB.rotation.x = 0.25;
      this.stars.visible = true;
    }
    if (this.stars.visible) this.stars.children.forEach((st, i) => {
      const a = t * 5 + (i / 3) * Math.PI * 2;
      st.position.set(Math.cos(a) * 0.4, Math.sin(t * 8 + i) * 0.04, Math.sin(a) * 0.4);
    });
  }

  private walkPose() {
    const ph = this.walkT * Math.PI * 2 * 1.7, sw = Math.sin(ph);
    const all = [this.torso, this.head, this.armA, this.foreA, this.armB, this.foreB, this.legA, this.shinA, this.legB, this.shinB];
    all.forEach(g => g.rotation.set(0, 0, 0));
    this.hips.rotation.set(0, 0, 0);
    this.hips.position.set(0, 0.62 - Math.abs(Math.cos(ph)) * 0.03, 0);
    this.legA.rotation.x = sw * 0.55; this.shinA.rotation.x = Math.max(0, sw) * 0.7;
    this.legB.rotation.x = -sw * 0.55; this.shinB.rotation.x = Math.max(0, -sw) * 0.7;
    this.torso.rotation.y = sw * 0.1;
    this.armA.rotation.set(-sw * 0.5, 0, -0.12); this.foreA.rotation.x = -0.35;
    if (this.walkT < 1.4) { this.armB.rotation.set(-0.3, 0, 2.3); this.foreB.rotation.z = 1.9; this.head.rotation.z = 0.12; } // rubbing their head
    else { this.armB.rotation.set(sw * 0.5, 0, 0.12); this.foreB.rotation.x = -0.35; }
  }
}
