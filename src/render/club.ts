import * as THREE from 'three';
import { makeToon, makeOutline } from './toon';
import { STAGES } from '../game/stage';
import { GameEvent } from '../game/sim';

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

  constructor() {
    this.blockout();
    this.buildTiles();
  }

  // ---- temporary blockout, replaced by the Blender model
  private blockout() {
    const box = (x0: number, x1: number, y0: number, y1: number, d0: number, d1: number, c: [number, number, number]) => {
      const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, d1 - d0);
      const m = new THREE.Mesh(geo, makeToon({ name: 'Block', color: c, kind: 'toon', alpha: 1 }));
      m.add(new THREE.Mesh(geo, makeOutline(0.02)));
      // depth d runs into the screen, so z is minus d
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -(d0 + d1) / 2);
      this.group.add(m);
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

  update(dt: number, timing: { until: number; building: boolean } | null, events: GameEvent[]) {
    this.t += dt;
    if (events.some(e => e.k === 'drop')) this.flash = 1;
    this.flash = Math.max(0, this.flash - dt * 1.6);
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
