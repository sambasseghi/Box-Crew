import * as THREE from 'three';
import { makeToon, makeOutline } from './toon';
import { STAGES } from '../game/stage';
import { GameEvent } from '../game/sim';
import { NSnap } from '../game/snapshot';
import { TEX } from './fx';
import { Npc } from './npc';

// The Nightclub's moving parts, plus a plain blockout of the room.
// The blockout is temporary: it stands in for the Blender model until Sam approves the draft.
// The light up dance floor stays in the game either way, because it reacts to the beat drop.

const TILE_COLOURS = ['#ff2bd6', '#8a3bff', '#25d4ff', '#ffd23f', '#2bff95'].map(c => new THREE.Color(c));
const WHITE = new THREE.Color('#ffffff');
const BPM = 124;

export class ClubFloor {
  static sky = 'linear-gradient(to top, #2a0f45 0%, #1a0a2e 45%, #090414 100%)';
  group = new THREE.Group();
  private tiles: { m: THREE.MeshBasicMaterial; col: number; row: number }[] = [];
  private t = 0;
  private flash = 0;
  private hot = 0; // seconds of lasers and full lights left after a drop
  private block = new THREE.Group();
  private ball!: THREE.Mesh;
  private sparkles: { s: THREE.Sprite; a: number; y: number; r: number }[] = [];
  private beams: { m: THREE.Mesh; mat: THREE.ShaderMaterial; phase: number; base: THREE.Color }[] = [];
  private lasers: { m: THREE.Mesh; dot: THREE.Sprite; x: number; side: number; phase: number }[] = [];
  private people: Npc[] = [];

  constructor() {
    this.group.add(this.block);
    this.blockout();
    this.buildTiles();
    this.buildMirrorBall();
    this.buildBeams();
    this.buildLasers();
    this.buildPeople();
  }

  // ---- the DJ behind the decks, and a few people dancing at the back
  private buildPeople() {
    const dj = new Npc({ skin: [0.42, 0.25, 0.16], hair: [0.03, 0.02, 0.02], hairStyle: 'short', top: [0.78, 0.78, 0.82],
      bottom: [0.1, 0.12, 0.2], bottomStyle: 'trousers', shoes: [0.9, 0.9, 0.9], headphones: true, dance: 'dj' });
    dj.root.scale.setScalar(1.15);
    const dancers = [
      new Npc({ skin: [0.85, 0.62, 0.48], hair: [0.55, 0.36, 0.14], hairStyle: 'long', top: [0.45, 0.12, 0.7],
        bottom: [0.45, 0.12, 0.7], bottomStyle: 'dress', shoes: [0.05, 0.05, 0.06], dance: 'wave', phase: 0.1 }),
      new Npc({ skin: [0.35, 0.2, 0.12], hair: [0.03, 0.02, 0.02], hairStyle: 'bun', top: [0.95, 0.75, 0.2],
        bottom: [0.12, 0.16, 0.32], bottomStyle: 'trousers', shoes: [0.9, 0.9, 0.9], dance: 'sway', phase: 0.35 }),
      new Npc({ skin: [0.7, 0.5, 0.36], hair: [0.12, 0.06, 0.03], hairStyle: 'pony', top: [0.1, 0.65, 0.75],
        bottom: [0.05, 0.05, 0.06], bottomStyle: 'skirt', shoes: [0.85, 0.15, 0.45], dance: 'groove', phase: 0.6 }),
    ];
    dancers.forEach(n => n.root.scale.setScalar(1.12));
    // where they stand comes from the arena, because in 3D they can be knocked about and walk back
    [dj, ...dancers].forEach((n, i) => {
      const spot = STAGES.club.npcs[i];
      n.root.position.set(spot.x, spot.y, -spot.d); n.root.rotation.y = spot.turn;
      this.group.add(n.root); this.people.push(n);
    });
  }

  /** Swap the plain blockout for the Blender model once it has loaded. */
  setModel(model: THREE.Object3D) {
    this.group.remove(this.block);
    this.group.add(model);
  }

  // ---- temporary blockout, replaced by the Blender model
  private blockout() {
    const box = (x0: number, x1: number, y0: number, y1: number, d0: number, d1: number, c: [number, number, number]) => {
      const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, d1 - d0);
      const m = new THREE.Mesh(geo, makeToon({ name: 'Block', color: c, kind: 'toon', alpha: 1 }));
      m.add(new THREE.Mesh(geo, makeOutline(0.02)));
      // depth d runs into the screen, so z is minus d
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -(d0 + d1) / 2);
      this.block.add(m);
    };
    const dark: [number, number, number] = [0.16, 0.12, 0.22], mid: [number, number, number] = [0.3, 0.25, 0.38], light: [number, number, number] = [0.45, 0.4, 0.52];
    box(-13, 13, -3.2, 0, -3, 8.7, dark);         // floor slab
    box(6.5, 13, 0, 1.1, -3, 8.7, mid);           // DJ stage riser
    box(-13, 13, 0, 8.5, 8.7, 9.0, dark);         // back wall
    box(-12.2, -7.8, 0, 1.1, -1.2, 0.9, light);   // bar
    box(-13, -6.2, 4.2, 4.4, -2.2, 3.5, mid);     // VIP balcony
    box(8.3, 11.3, 1.1, 2.3, -0.6, 1.2, light);   // DJ booth
    box(-3.6, 3.6, 6.2, 6.35, -2, 6, light);      // lighting rig
    box(6.6, 7.8, 1.1, 3.45, 2.5, 4.5, dark);     // speaker stacks
    box(11.8, 13, 1.1, 3.45, 2.5, 4.5, dark);
  }

  // ---- the light up dance floor
  private buildTiles() {
    const d = STAGES.club.dance!;
    const cols = Math.round(d.x1 - d.x0), rows = Math.round(d.d1 - d.d0);
    const w = (d.x1 - d.x0) / cols, h = (d.d1 - d.d0) / rows;
    const geo = new THREE.BoxGeometry(w * 0.94, 0.04, h * 0.94);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const m = new THREE.MeshBasicMaterial({ color: TILE_COLOURS[0], toneMapped: false });
      const tile = new THREE.Mesh(geo, m);
      tile.position.set(d.x0 + w * (c + 0.5), 0.01, -(d.d0 + h * (r + 0.5)));
      this.group.add(tile);
      this.tiles.push({ m, col: c, row: r });
    }
  }

  // ---- the mirror ball and the sparkles it throws round the room
  private buildMirrorBall() {
    const geo = new THREE.IcosahedronGeometry(0.5, 2);
    geo.computeVertexNormals();
    this.ball = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xdfe4ee, metalness: 0.2, roughness: 0.35, flatShading: true, emissive: 0x30303a }));
    this.ball.position.set(0, 8.3, -1.5);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 6), new THREE.MeshBasicMaterial({ color: 0x8a8c96 }));
    chain.position.set(0, 10.3, -1.5);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xbfd8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
    glow.scale.setScalar(2.2); glow.position.copy(this.ball.position);
    this.group.add(this.ball, chain, glow);
    const light = new THREE.HemisphereLight(0xffffff, 0x222233, 1.5);
    this.group.add(light);
    for (let i = 0; i < 46; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(0.18 + Math.random() * 0.14);
      this.group.add(s);
      this.sparkles.push({ s, a: Math.random() * Math.PI * 2, y: 0.5 + Math.random() * 8, r: 0.4 + Math.random() * 0.6 });
    }
  }

  // ---- coloured spotlight beams from the lamps under the rig
  private buildBeams() {
    const len = 6.2;
    const geo = new THREE.ConeGeometry(1.1, len, 24, 1, true).translate(0, -len / 2, 0);
    const colours = ['#ff3bd0', '#25d4ff', '#9a4bff', '#25d4ff', '#ff3bd0'];
    [-2.8, -1.4, 0, 1.4, 2.8].forEach((x, i) => {
      const base = new THREE.Color(colours[i]);
      const mat = new THREE.ShaderMaterial({
        uniforms: { col: { value: base.clone() }, k: { value: 0.3 } },
        vertexShader: `varying float vY; void main() { vY = clamp(-position.y / ${len.toFixed(1)}, 0.0, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 col; uniform float k; varying float vY; void main() { float a = pow(1.0 - vY, 1.6) * k; gl_FragColor = vec4(col, a); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, 5.72, 1.9);
      this.group.add(m);
      this.beams.push({ m, mat, phase: i * 1.3, base });
    });
  }

  // ---- lasers from the lighting rig, sweeping down across the floor after a drop and in the build up
  private buildLasers() {
    const geo = new THREE.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, 0.5, 0);
    const emitters: [number, number][] = [[-3.5, 1], [-3.5, 1], [-3.5, 1], [3.5, -1], [3.5, -1], [3.5, -1]];
    emitters.forEach(([x, side], i) => {
      const colour = i % 3 === 1 ? 0x3bff9a : i % 3 === 2 ? 0x25d4ff : 0xff3bd0;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.position.set(x, 6.18, 1.9);
      m.visible = false;
      const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: colour, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      dot.scale.setScalar(0.5); dot.visible = false;
      this.group.add(m, dot);
      this.lasers.push({ m, dot, x, side, phase: (i % 3) * 0.9 });
    });
  }

  update(dt: number, timing: { until: number; building: boolean } | null, events: GameEvent[], npcs?: NSnap[]) {
    this.t += dt;
    if (events.some(e => e.k === 'drop')) { this.flash = 1; this.hot = 10; }
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.hot = Math.max(0, this.hot - dt);
    const beatF = this.t * BPM / 60, onBeat = 1 - (beatF % 1);
    // mirror ball turns, its sparkles drift round the walls and floor
    this.ball.rotation.y += dt * 0.6;
    for (const sp of this.sparkles) {
      const a = sp.a + this.t * 0.25;
      sp.s.position.set(Math.sin(a) * 12.5 * sp.r + Math.cos(a * 0.7) * 2, sp.y, -8.5 + (Math.cos(a) * 0.5 + 0.5) * 9);
      (sp.s.material as THREE.SpriteMaterial).opacity = 0.25 + 0.5 * Math.max(0, Math.sin(this.t * 3 + sp.a * 5));
    }
    // beams sweep and pulse on the beat; the build up makes them wild, the drop makes them full
    for (const b of this.beams) {
      const wild = timing?.building ? 2.5 : this.hot > 0 ? 1.6 : 1;
      b.m.rotation.z = Math.sin(this.t * 0.7 * wild + b.phase) * 0.5;
      b.m.rotation.x = Math.cos(this.t * 0.5 * wild + b.phase * 0.7) * 0.35;
      b.mat.uniforms.k.value = (0.12 + 0.2 * onBeat) * (this.hot > 0 ? 1.6 : 1) + this.flash * 0.4;
    }
    const lasersOn = this.hot > 0 || (timing?.building ?? false);
    for (const l of this.lasers) {
      l.m.visible = lasersOn; l.dot.visible = lasersOn;
      if (!lasersOn) continue;
      // pointing down from the rig, swinging out to the side; the beam stops where it meets the floor
      const a = Math.PI - l.side * (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.t * 1.3 + l.phase)));
      const dx = -Math.sin(a), dy = Math.cos(a);
      const len = Math.min(16, 6.18 / Math.max(0.25, -dy));
      l.m.rotation.set(0, 0, a); l.m.scale.set(1, len, 1);
      l.dot.position.set(l.x + dx * len, 6.18 + dy * len + 0.05, 1.9);
      l.dot.scale.setScalar(0.4 + 0.2 * Math.sin(this.t * 20 + l.phase));
    }
    // the people move on the beat, harder after a drop
    this.people.forEach((n, i) => {
      const ns = npcs?.[i];
      if (ns) n.follow(ns[0], ns[1], ns[2], ns[3], ns[4], ns[5], dt);
      n.update(beatF, this.hot > 0 ? 1 : 0, timing?.building ?? false);
    });
    const beat = this.t * BPM / 60;
    const step = Math.floor(beat);
    const pulse = 1 - (beat % 1); // bright on the beat, fading until the next one
    for (const tl of this.tiles) {
      const base = TILE_COLOURS[(tl.col + tl.row + step) % TILE_COLOURS.length];
      let k = (tl.col + tl.row) % 2 === step % 2 ? 0.45 + 0.55 * pulse : 0.18;
      const c = tl.m.color.copy(base);
      if (timing?.building) {
        // the build up: tiles blink faster and whiter as the drop gets close
        const rate = 2 + (1 - timing.until / 180) * 14;
        const on = Math.sin(this.t * rate * Math.PI * 2) > 0;
        c.lerp(WHITE, on ? 0.75 : 0); k = on ? 1 : 0.15;
      }
      if (this.flash > 0) { c.lerp(WHITE, this.flash); k = Math.max(k, this.flash); }
      c.multiplyScalar(k);
    }
  }
}
