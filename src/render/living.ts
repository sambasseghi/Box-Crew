import * as THREE from 'three';
import { GameEvent } from '../game/sim';
import { TEX } from './fx';

// The Sleepover's moving parts. The room itself is the Blender model; this adds soft glows on
// everything that gives off light, twinkling fairy lights, and lights out: when Mum turns the
// lights off, the room goes dark blue and only the TV, fairy lights, lava lamp, torch and glow
// sticks keep glowing. The fighters stay lit so you can still see who is where.

type Lights = { until: number; warn: boolean; dark: number } | null;
interface Glow { s: THREE.Sprite; base: number; ph: number; rate: number; room: boolean }

// the room's own lamps: these go off at lights out, everything else that glows stays on
const ROOM_LAMPS = /LampShade|ShadeGlow/;

export class LivingRoom {
  static sky = 'linear-gradient(to top, #2a2350 0%, #171338 45%, #0b0a20 100%)';
  group = new THREE.Group();
  private t = 0;
  private dark = 0;
  private toon: { u: { value: THREE.Color }; base: THREE.Color }[] = [];
  private lamps: { m: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
  private glows: Glow[] = [];
  private tint = new THREE.Color(0.45, 0.55, 1.0);

  constructor() { this.buildGlows(); }

  setModel(model: THREE.Object3D) {
    this.group.add(model);
    const seen = new Set<THREE.Material>();
    model.traverse((o: any) => {
      if (!o.isMesh) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.Material[]) {
        if (seen.has(m)) continue; seen.add(m);
        const u = (m as THREE.ShaderMaterial).uniforms;
        if (u?.color?.value?.isColor && !u.thickness) this.toon.push({ u: u.color, base: u.color.value.clone() });
        else if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial && ROOM_LAMPS.test(m.name)) {
          const b = m as THREE.MeshBasicMaterial; this.lamps.push({ m: b, base: b.color.clone() });
        }
      }
    });
  }

  private buildGlows() {
    const add = (x: number, y: number, d: number, size: number, color: number, base = 0.6, rate = 0, room = false) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: base }));
      s.position.set(x, y, -d); s.scale.setScalar(size); this.group.add(s);
      this.glows.push({ s, base, ph: Math.random() * 6.3, rate, room });
    };
    // the room's lamps
    add(0.4, 5.85, 0.3, 4.5, 0xffd08a, 0.45, 0, true);
    add(-5.95, 3.3, 1.6, 2.4, 0xffc97a, 0.5, 0, true);
    // the TV, the lava lamp, the light from the hall and the torch in the fort
    add(7.5, 2.0, 0.2, 5.5, 0x4a8cff, 0.32, 0.8);
    add(12.45, 2.2, 0.5, 1.2, 0xff4a9a, 0.6, 0.5);
    add(6.0, 0.05, 8.5, 1.5, 0xffc070, 0.35);  // hall light under the shut door
    add(3.0, 0.15, 1.1, 1.4, 0xfff0b0, 0.55);
    // fairy lights along the front of the fort and along the curtain pole
    const cols = [0xffb24a, 0xff5a9a, 0x5a9aff];
    for (let i = 0; i < 18; i++) {
      const t = (i + 0.5) / 18, x = -3.6 + 7.2 * t;
      const y = 2.72 - Math.sin(t * Math.PI) * 0.22 - 0.25 - Math.sin(((t * 6) % 1) * Math.PI) * 0.08;
      add(x, y, -0.36, 0.42, cols[i % 3], 0.55, 1.5 + Math.random() * 2);
    }
    for (let i = 0; i < 25; i++) {
      const seg = Math.floor(i / 5), k = (i % 5 + 0.5) / 5, w = (4.4 + 3.2) / 5;
      add(-3.8 + (seg + k) * w, 6.1 - Math.sin(k * Math.PI) * 0.3, 8.34, 0.4, cols[i % 3], 0.5, 1.2 + Math.random() * 2);
    }
    // glow sticks on the floor
    for (const [x, d, c] of [[-1.6, -2.3, 0x66ff55], [1.9, -2.5, 0xff55bb], [-6.4, -2.2, 0x55bbff], [8.6, -2.4, 0x66ff55], [2.6, 4.5, 0xff55bb]] as [number, number, number][]) add(x, 0.1, d, 0.9, c, 0.45, 0.7);
  }

  update(dt: number, lights: Lights, events: GameEvent[]) {
    this.t += dt;
    void events;
    // ease into the dark quickly, back to the light a little slower
    const want = lights ? lights.dark : 0;
    this.dark += (want - this.dark) * Math.min(1, dt * (want > this.dark ? 14 : 5));
    const k = this.dark;
    // dim the whole room towards a dark blue
    const scale = 1 - 0.86 * k;
    for (const m of this.toon) {
      const c = m.u.value;
      c.copy(m.base).multiplyScalar(scale);
      if (k > 0.001) c.lerp(c.clone().multiply(this.tint), k);
    }
    for (const l of this.lamps) l.m.color.copy(l.base).multiplyScalar(1 - 0.92 * k);
    // the room's lamps go off; everything else glows a bit brighter in the dark
    for (const g of this.glows) {
      const m = g.s.material as THREE.SpriteMaterial;
      const tw = g.rate ? 0.6 + 0.4 * Math.sin(this.t * g.rate + g.ph) : 1;
      m.opacity = g.room ? g.base * (1 - k) : Math.min(1, g.base * tw * (1 + 0.6 * k));
    }
  }
}
