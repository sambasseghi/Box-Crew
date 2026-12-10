import { Game, Player, NpcState, Settings, createGame, step } from '../game/sim';
import { Snap, PSnap, snapshot } from '../game/snapshot';
import { CharId } from '../game/defs';

// Your own fighter, run on your own computer.
// Online, the host's game decides everything, but waiting for it to answer every key press makes your
// fighter feel slow to react. So a friend's game runs their own fighter itself, straight from their keys.
// Each update from the host says where your fighter really was and which of your keys it had used by then.
// Your game starts again from there and replays the keys the host hasn't seen yet. Usually that lands in
// the same place. When it doesn't (you got hit, or a move worked out differently) the difference is eased
// out over a few frames rather than jumping.

const lerpOut = 14; // how quickly a correction is eased out, per second

export class Predictor {
  private g: Game | null = null;
  private id = -1;
  private hist: [number, number][] = []; // steps of keys the host hasn't used yet: [step, keys]
  private lastFrame = -1;
  private ready = false;
  private off = { x: 0, y: 0, d: 0 };

  start(id: number, entry: { name: string; char: CharId; team: number }, settings: Settings, arena: string) {
    this.id = id;
    // practice rules, so a game with only you in it never ends
    this.g = createGame([{ id, ...entry }], { ...settings, arena, practice: true });
    this.hist = []; this.lastFrame = -1; this.ready = false; this.off = { x: 0, y: 0, d: 0 };
  }

  stop() { this.g = null; this.ready = false; }

  /** One step of your keys: kept until the host confirms it, and run straight away. */
  record(seq: number, keys: number) {
    if (!this.g) return;
    this.hist.push([seq, keys]);
    if (this.hist.length > 180) this.hist.shift();
    if (this.ready) step(this.g, { [this.id]: keys });
  }

  /** A host update: start again from where your fighter really is and replay what the host hasn't used. */
  reconcile(s: Snap, me: Player, ack: number) {
    const g = this.g; if (!g) return;
    if (s.frame <= this.lastFrame) return; // an older update that arrived late
    this.lastFrame = s.frame;
    const before = this.ready ? this.pos() : null;
    this.hist = this.hist.filter(h => h[0] > ack);
    g.players = [JSON.parse(JSON.stringify(me)) as Player];
    g.frame = s.frame; g.mode3d = s.mode3d; g.over = false; g.sudden = s.sudden;
    // the people in the background, so you bump into them the same way the host does
    g.npcs = (s.npcs ?? []).map(n => ({ x: n[0], y: n[1], d: n[2], vx: 0, vy: 0, vd: 0, st: n[3] as NpcState['st'], t: 0, seq: n[4], face: n[5], best: 1e9, stuck: 0, ghost: false }));
    for (const h of this.hist) step(g, { [this.id]: h[1] });
    this.ready = true;
    if (before) {
      const now = this.pos();
      this.off.x += before.x - now.x; this.off.y += before.y - now.y; this.off.d += before.d - now.d;
      // a big gap is a knockout, a respawn or a teleport: show it as it is
      if (Math.abs(this.off.x) > 2.5 || Math.abs(this.off.y) > 2.5 || Math.abs(this.off.d) > 2.5) this.off = { x: 0, y: 0, d: 0 };
    }
  }

  private pos() { const p = this.g!.players[0]; return { x: p.x, y: p.y, d: p.d }; }

  /** Your fighter as it should be drawn now, or null before the first update. */
  view(dt: number): PSnap | null {
    if (!this.g || !this.ready) return null;
    const k = Math.exp(-lerpOut * dt);
    this.off.x *= k; this.off.y *= k; this.off.d *= k;
    const p = snapshot(this.g, []).players[0];
    if (!p) return null;
    return { ...p, x: p.x + this.off.x, y: p.y + this.off.y, d: p.d + this.off.d };
  }
}
