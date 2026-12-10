import { Snap, PSnap } from '../game/snapshot';

// Smooth motion on screen.
// The host blends between its last two game frames, so motion stays smooth on any refresh rate.
// Friends receive 30 updates a second, so they play back slightly behind the newest one and
// blend between the two either side, which hides gaps and jitter in the connection.

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function blendPlayers(a: Snap, b: Snap, t: number, keep?: (p: PSnap) => PSnap | null): Snap {
  const players = b.players.map(pb => {
    const k = keep?.(pb); if (k) return k;
    const pa = a.players.find(q => q.id === pb.id);
    // big jumps are teleports or respawns, never blend those
    if (!pa || Math.abs(pa.x - pb.x) > 2 || Math.abs(pa.y - pb.y) > 2 || Math.abs(pa.d - pb.d) > 2) return pb;
    return { ...pb, x: lerp(pa.x, pb.x, t), y: lerp(pa.y, pb.y, t), d: lerp(pa.d, pb.d, t) };
  });
  // the background people blend the same way, unless they were just hit
  const npcs = (b.npcs ?? []).map((nb, i) => {
    const na = a.npcs?.[i];
    if (!na || na[4] !== nb[4] || Math.abs(na[0] - nb[0]) > 2 || Math.abs(na[2] - nb[2]) > 2) return nb;
    return [lerp(na[0], nb[0], t), lerp(na[1], nb[1], t), lerp(na[2], nb[2], t), nb[3], nb[4], nb[5]] as typeof nb;
  });
  return { ...b, players, npcs };
}

/** Host and practice: blend the previous and current game frames. */
export function blendFrames(prev: Snap | null, cur: Snap, alpha: number): Snap {
  if (!prev) return cur;
  return blendPlayers(prev, cur, Math.max(0, Math.min(1, alpha)));
}

/** Friends: a short buffer of host updates played back a few frames behind. */
export class SnapBuffer {
  private buf: { s: Snap; at: number }[] = [];
  private play = -1;
  private readonly delay = 3.5; // frames behind the newest update, about 60ms

  push(s: Snap) {
    const last = this.buf[this.buf.length - 1];
    if (last && s.frame <= last.s.frame) return;
    this.buf.push({ s, at: performance.now() });
    if (this.buf.length > 16) this.buf.shift();
  }

  clear() { this.buf = []; this.play = -1; }

  get latest(): Snap | null { return this.buf.length ? this.buf[this.buf.length - 1].s : null; }

  sample(dt: number, localId: number, predicted: PSnap | null = null): Snap | null {
    const n = this.buf.length;
    if (!n) return null;
    const newest = this.buf[n - 1];
    const target = newest.s.frame - this.delay;
    if (this.play < 0 || Math.abs(this.play - target) > 12) this.play = target;
    else this.play += dt * 60 + (target - this.play) * 0.06;
    let a = this.buf[0], b = newest;
    for (let i = 0; i < n - 1; i++) {
      if (this.buf[i].s.frame <= this.play && this.buf[i + 1].s.frame >= this.play) { a = this.buf[i]; b = this.buf[i + 1]; break; }
    }
    if (this.play >= newest.s.frame) { a = newest; b = newest; }
    const span = b.s.frame - a.s.frame;
    const t = span > 0 ? (this.play - a.s.frame) / span : 1;
    // your own fighter is drawn from the newest update, nudged forward by its speed, so it feels responsive
    const since = Math.min(0.05, (performance.now() - newest.at) / 1000);
    const own = newest.s.players.find(p => p.id === localId);
    // when your own game is running your fighter, draw that instead
    const ownNow = predicted ?? (own ? { ...own, x: own.x + own.vx * since, y: own.y + (own.flags & 2048 ? 0 : own.vy * since) } : null);
    const out = blendPlayers(a.s, b.s, t, p => (p.id === localId ? ownNow : null));
    // match state such as the clock, health and animations comes from the newest update
    return { ...newest.s, players: out.players.map(p => {
      const lp = newest.s.players.find(q => q.id === p.id);
      return lp && p.id !== localId ? { ...lp, x: p.x, y: p.y, d: p.d } : p;
    }) };
  }
}
