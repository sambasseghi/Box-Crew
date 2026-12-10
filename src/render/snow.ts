import * as THREE from 'three';
import { GameEvent } from '../game/sim';
import { TEX } from './fx';
import { Npc } from './npc';

// The Snowy Park's moving parts. The park itself is the Blender model; this adds the falling snow,
// the wind streaks when a gust blows, warm glows on the lamps and fairy lights, smoke from the
// chimneys and the kiosk's stove pipe, steam off the cocoa, and the person serving in the kiosk.

type Wind = { until: number; building: boolean; strength: number; dir: number } | null;

const FLAKES = 1100;
// the snow stays behind the front edge of the park, so no flakes drift right past the camera
const AREA = { x0: -24, x1: 24, y0: -1, y1: 17, d0: -2.8, d1: 17 };

interface Puff { s: THREE.Sprite; v: THREE.Vector3; life: number; age: number; size: number; peak: number }

export class SnowPark {
  static sky = 'linear-gradient(to top, #f0c2b4 0%, #b49ac0 20%, #5b6aa0 48%, #23315c 78%, #141d3c 100%)';
  group = new THREE.Group();
  private t = 0;
  private flakes!: THREE.Points;
  private fpos!: Float32Array;
  private fvel: { fall: number; sway: number; ph: number }[] = [];
  private streaks: { s: THREE.Sprite; x: number; y: number; z: number; v: number; len: number }[] = [];
  private glows: { s: THREE.Sprite; base: number; ph: number; rate: number }[] = [];
  private puffs: Puff[] = [];
  private smokeT = 0;
  private gust = 0; // how hard the wind is blowing on screen, eased
  private gustDir = 1;
  private vendor: Npc;

  constructor() {
    this.buildFlakes();
    this.buildStreaks();
    this.buildGlows();
    this.buildStars();
    // the person serving hot chocolate, in a woolly hat and scarf
    this.vendor = new Npc({ skin: [0.8, 0.56, 0.42], hair: [0.3, 0.16, 0.07], hairStyle: 'beanie', hat: [0.75, 0.08, 0.1], scarf: [0.95, 0.85, 0.3],
      top: [0.12, 0.3, 0.2], bottom: [0.1, 0.1, 0.14], bottomStyle: 'trousers', shoes: [0.2, 0.12, 0.08], dance: 'vendor', phase: 0.2 });
    this.vendor.root.position.set(9.4, 0.6, -1.45); this.vendor.root.scale.setScalar(1.1);
    this.group.add(this.vendor.root);
  }

  setModel(model: THREE.Object3D) { this.group.add(model); }

  // ---- falling snow
  private buildFlakes() {
    this.fpos = new Float32Array(FLAKES * 3);
    for (let i = 0; i < FLAKES; i++) {
      this.fpos[i * 3] = AREA.x0 + Math.random() * (AREA.x1 - AREA.x0);
      this.fpos[i * 3 + 1] = AREA.y0 + Math.random() * (AREA.y1 - AREA.y0);
      this.fpos[i * 3 + 2] = -(AREA.d0 + Math.random() * (AREA.d1 - AREA.d0));
      this.fvel.push({ fall: 0.5 + Math.random() * 0.7, sway: 0.2 + Math.random() * 0.35, ph: Math.random() * 6.3 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fpos, 3));
    const mat = new THREE.PointsMaterial({ map: TEX.glow, color: 0xffffff, size: 0.13, transparent: true, depthWrite: false, opacity: 0.95, sizeAttenuation: true });
    this.flakes = new THREE.Points(geo, mat);
    this.flakes.frustumCulled = false;
    this.group.add(this.flakes);
  }

  // ---- long thin streaks that whip across while a gust blows
  private buildStreaks() {
    for (let i = 0; i < 56; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.streak, color: 0xeaf4ff, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; this.group.add(s);
      this.streaks.push({ s, x: 0, y: 0, z: 0, v: 0, len: 2 });
      this.respawnStreak(this.streaks[i], true);
    }
  }
  private respawnStreak(k: { x: number; y: number; z: number; v: number; len: number }, anywhere = false) {
    k.x = anywhere ? -18 + Math.random() * 36 : -this.gustDir * (17 + Math.random() * 4);
    k.y = 0.3 + Math.random() * 8; k.z = -(-2.5 + Math.random() * 10);
    k.v = 18 + Math.random() * 12; k.len = 1.5 + Math.random() * 2.5;
  }

  // ---- soft glows on everything that is lit
  private buildGlows() {
    const add = (x: number, y: number, d: number, size: number, color: number, base = 0.75, rate = 0) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: base }));
      s.position.set(x, y, -d); s.scale.setScalar(size); this.group.add(s);
      this.glows.push({ s, base, ph: Math.random() * 6.3, rate });
    };
    // the two lampposts by the pond
    add(-5.0, 3.82, 1.0, 1.9, 0xffc77a); add(5.05, 3.82, 1.0, 1.9, 0xffc77a);
    add(-5.0, 3.82, 1.0, 0.7, 0xffffff, 0.8); add(5.05, 3.82, 1.0, 0.7, 0xffffff, 0.8);
    // warm light spilling out of the kiosk's hatch, and its fairy lights twinkling
    add(9.2, 1.95, 0.6, 3.2, 0xff9a4a, 0.35);
    const cols = [0xff3a2a, 0x3aff6a, 0x4a8aff, 0xffd23a];
    for (let i = 0; i < 16; i++) {
      const seg = Math.floor(i / 4), k = (i % 4 + 0.5) / 4;
      add(6.85 + (seg + k) * 1.19, 2.9 - Math.sin(k * Math.PI) * 0.12, 0.15, 0.32, cols[i % 4], 0.6, 2 + Math.random() * 2);
    }
    // the bandstand's warm string of lights
    const R = 2.8 / Math.cos(Math.PI / 8) + 0.33;
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 3; k++) {
        const a0 = Math.PI / 8 + i * Math.PI / 4, a1 = a0 + Math.PI / 4, t = (k + 0.5) / 3;
        const x = -9.5 + (Math.cos(a0) * (1 - t) + Math.cos(a1) * t) * R, d = 2.8 + (Math.sin(a0) * (1 - t) + Math.sin(a1) * t) * R;
        add(x, 4.0 - Math.sin(t * Math.PI) * 0.15, d, 0.5, 0xffc070, 0.45, 1 + Math.random());
      }
    }
    // street lamps and the moon
    for (const x of [-17.5, -3.5, 10.5, 24]) add(x, 4.5, 15.55, 2.2, 0xffc77a, 0.6);
    add(-13, 19, 46, 9, 0xdfe6ff, 0.2);
  }

  // ---- a few stars high in the sky
  private buildStars() {
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
      s.position.set(-70 + Math.random() * 140, 18 + Math.random() * 30, -(55 + Math.random() * 20)); s.scale.setScalar(0.12 + Math.random() * 0.14);
      this.group.add(s); this.glows.push({ s, base: 0.7 + Math.random() * 0.3, ph: Math.random() * 6.3, rate: 0.6 + Math.random() * 1.5 });
    }
  }

  private puff(x: number, y: number, z: number, v: THREE.Vector3, size: number, life: number, peak: number, color = 0xe6e8f2) {
    let p = this.puffs.find(q => q.age >= q.life);
    if (!p) {
      // soft round wisps, so smoke and steam look hazy rather than like bubbles
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color, transparent: true, depthWrite: false }));
      this.group.add(s); p = { s, v: new THREE.Vector3(), life: 0, age: 0, size: 0, peak: 0 }; this.puffs.push(p);
    }
    p.s.position.set(x, y, z); p.v.copy(v); p.life = life; p.age = 0; p.size = size; p.peak = peak; p.s.visible = true;
    (p.s.material as THREE.SpriteMaterial).color.set(color);
  }

  update(dt: number, wind: Wind, events: GameEvent[]) {
    this.t += dt;
    for (const e of events) if (e.k === 'gust' || e.k === 'gustwarn') this.gustDir = e.n ?? 1;
    if (wind) this.gustDir = wind.dir;
    // how hard it blows on screen: a little during the warning, full in the gust
    const want = wind ? (wind.strength > 0 ? wind.strength : wind.building ? 0.25 : 0) : 0;
    this.gust += (want - this.gust) * Math.min(1, dt * 3);
    const push = this.gust * this.gustDir;

    // snow drifts down and sways, and flies sideways when the wind picks up
    const p = this.fpos;
    for (let i = 0; i < FLAKES; i++) {
      const f = this.fvel[i];
      p[i * 3] += (Math.sin(this.t * 1.3 + f.ph) * f.sway + push * (6 + f.fall * 8)) * dt;
      p[i * 3 + 1] -= f.fall * (1 + this.gust * 0.6) * dt;
      if (p[i * 3 + 1] < AREA.y0) { p[i * 3 + 1] = AREA.y1; p[i * 3] = AREA.x0 + Math.random() * (AREA.x1 - AREA.x0); }
      if (p[i * 3] > AREA.x1) p[i * 3] -= AREA.x1 - AREA.x0; else if (p[i * 3] < AREA.x0) p[i * 3] += AREA.x1 - AREA.x0;
    }
    (this.flakes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // gust streaks
    const showStreaks = this.gust > 0.3;
    // the snow on the ground gets whipped up too
    for (const k of this.streaks) {
      k.s.visible = showStreaks;
      if (!showStreaks) continue;
      k.x += this.gustDir * k.v * dt;
      if (Math.abs(k.x) > 22) this.respawnStreak(k);
      k.s.position.set(k.x, k.y + Math.sin(this.t * 3 + k.z) * 0.15, k.z);
      k.s.scale.set(k.len, 0.12, 1);
      (k.s.material as THREE.SpriteMaterial).opacity = Math.min(0.85, (this.gust - 0.3) * 1.8);
    }

    // glows breathe, fairy lights twinkle
    for (const g of this.glows) {
      const m = g.s.material as THREE.SpriteMaterial;
      m.opacity = g.rate ? g.base * (0.55 + 0.45 * Math.sin(this.t * g.rate + g.ph)) : g.base * (0.92 + 0.08 * Math.sin(this.t * 2 + g.ph));
    }

    // smoke from the chimneys and the stove pipe, steam from the cups; it all leans with the wind
    this.smokeT += dt;
    if (this.smokeT > 0.18) {
      this.smokeT = 0;
      const lean = push * 2.5;
      // a few of the houses have the fire on: a thin trail from their chimney pots
      for (const h of [1, 3, 6, 8]) {
        const c = -26 + h * 5.2 + 4.6 + (Math.random() < 0.5 ? -0.2 : 0.2);
        this.puff(c, 10.45, -19.0, new THREE.Vector3(0.25 + lean, 0.8, 0), 0.55, 3.2, 0.32, 0xb8bfd2);
      }
      this.puff(11.0, 4.15, -3.1, new THREE.Vector3(0.15 + lean, 0.7, 0), 0.4, 2.6, 0.4, 0xd0d4e0);
      for (const x of [8.3, 10.05]) if (Math.random() < 0.35) this.puff(x, 1.58, -0.35, new THREE.Vector3(lean * 0.5, 0.35, 0), 0.16, 1.4, 0.35, 0xffffff);
    }
    for (const q of this.puffs) {
      if (q.age >= q.life) { q.s.visible = false; continue; }
      q.age += dt;
      const k = q.age / q.life;
      q.s.position.addScaledVector(q.v, dt);
      q.s.position.x += push * 1.5 * dt;
      q.s.scale.setScalar(q.size * (0.6 + k * 1.6));
      (q.s.material as THREE.SpriteMaterial).opacity = q.peak * Math.min(1, k * 5) * (1 - k);
    }

    // the kiosk's server moves along to the music
    this.vendor.update(this.t * 152 / 60, 0, false);
  }
}
