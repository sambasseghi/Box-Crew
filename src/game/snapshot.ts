import { Game, GameEvent, effChar } from './sim';
import { CharId } from './defs';

export const F = { RAGE: 1, MOG: 2, LOVE: 4, LASER: 8, BEAM: 16, INVIS: 32, THEFT: 64, INV: 128, TIRED: 256, SWIM: 512, FREEZE: 1024, GROUND: 2048 };

export interface PSnap {
  id: number; name: string; char: CharId; eff: CharId; team: number;
  x: number; y: number; d: number; f: number;
  vx: number; vy: number;
  hp: number; lives: number; meter: number; st: string;
  anim: string; stamp: number; dur: number; flags: number;
  sCd: number; dCd: number; copy: CharId | null; kos: number; out: boolean; t: number;
}

export interface Snap {
  frame: number; timer: number; mode3d: number; sudden: boolean; over: boolean; winner: string;
  teams: boolean; practice: boolean; players: PSnap[]; events: GameEvent[]; arena: string;
  /** background people: x, y, d, state, hit count, facing */
  npcs: NSnap[];
}
export type NSnap = [number, number, number, number, number, number];

const r2 = (v: number) => Math.round(v * 100) / 100;

export function snapshot(g: Game, events: GameEvent[] = g.events): Snap {
  return {
    frame: g.frame, timer: g.timer, mode3d: g.mode3d, sudden: g.sudden, over: g.over, winner: g.winner,
    teams: g.settings.teams, practice: g.settings.practice, events, arena: g.arena,
    npcs: g.npcs.map(n => [r2(n.x), r2(n.y), r2(n.d), n.st, n.seq, r2(n.face)] as NSnap),
    players: g.players.map(p => {
      const fx = p.fx;
      let flags = 0;
      if (fx.rage > 0) flags |= F.RAGE;
      if (fx.mog > 0) flags |= F.MOG;
      if (fx.love > 0) flags |= F.LOVE;
      if (fx.laser > 0) flags |= F.LASER;
      if (fx.beam > 0) flags |= F.BEAM;
      if (fx.still >= 150) flags |= F.INVIS;
      if (fx.theft > 0) flags |= F.THEFT;
      if (p.inv > 0) flags |= F.INV;
      if (fx.tired > 0) flags |= F.TIRED;
      if (fx.swim > 0) flags |= F.SWIM;
      if (p.freeze > 0) flags |= F.FREEZE;
      if (p.grounded) flags |= F.GROUND;
      return {
        id: p.id, name: p.name, char: p.char, eff: effChar(p), team: p.team,
        x: r2(p.x), y: r2(p.y), d: r2(p.d), f: p.facing, vx: Math.round(p.vx * 10) / 10, vy: Math.round(p.vy * 10) / 10,
        hp: Math.ceil(p.health), lives: p.lives, meter: Math.floor(p.meter), st: p.state,
        anim: p.anim, stamp: p.animStamp, dur: Math.round(p.animDur), flags,
        sCd: p.specialCd, dCd: p.dodgeCd, copy: fx.copy, kos: p.kos, out: p.out, t: p.t,
      };
    }),
  };
}
