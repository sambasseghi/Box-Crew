import { CHARS, CharId, CHAR_IDS, statScale, Move, Hit, DODGE_ANIM, Stats } from './defs';
import { STAGE, STAGES, groundAt, roofAt, setStage, danceTiming, windTiming, lightsTiming, onIce, onStreet, streetGround, ArenaId } from './stage';

export const B = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, LIGHT: 16, HEAVY: 32, SPECIAL: 64, ULT: 128, DODGE: 256, JUMP: 512 };

export type PState = 'idle' | 'run' | 'air' | 'land' | 'attack' | 'special' | 'dodge' | 'ult' | 'busy'
  | 'hitstun' | 'launch' | 'stunned' | 'dead' | 'respawn' | 'cling';

export interface Fx {
  rage: number; tired: number; mog: number; love: number; loveNext: number; sprint: number; still: number;
  copy: CharId | null; theft: number; theftChar: CharId | null; laser: number; beam: number; ultHeld: number;
  swimUsed: boolean; swim: number; charge: number; hidden: number; laserCd: number;
}

export interface Player {
  id: number; name: string; char: CharId; team: number; bot: boolean;
  x: number; y: number; d: number; vx: number; vy: number; vd: number;
  facing: number; grounded: boolean; onPlatform: boolean; jumps: number;
  health: number; lives: number; meter: number; out: boolean;
  state: PState; t: number; move: string; hitIds: number[]; hitTimers: Record<number, number>;
  anim: string; animStamp: number; animDur: number;
  inv: number; freeze: number; drop: number; dodgeCd: number; specialCd: number;
  chain: number; lastLight: number; stunLeft: number; lastHitBy: number;
  fx: Fx; input: number; prev: number; buf: number; kos: number;
  // feel: buffered actions and jumps, ledge grace, short hops, edge hang
  actBuf: number; actBufT: number; jumpBuf: number; coyote: number; hop: boolean; clingUsed: number; clingCd: number;
}

export interface Settings { lives: number; minutes: number; friendlyFire: boolean; teams: boolean; practice: boolean; arena?: string }

export type EventKind = 'hit' | 'clank' | 'ko' | 'riff' | 'slam' | 'heal' | 'ult' | 'respawn' | 'jump' | 'land' | 'bounce' | 'grab' | 'buildup' | 'drop' | 'gustwarn' | 'gust' | 'lightswarn' | 'lightsout' | 'lightson';
export interface GameEvent { k: EventKind; x: number; y: number; big?: boolean; who?: number; n?: number; dmg?: number; src?: 'beam' | 'rage'; d?: number; npc?: number }

/** A background person. st: 0 at home, 1 knocked about, 2 walking back home. seq goes up on every hit. */
export interface NpcState {
  x: number; y: number; d: number; vx: number; vy: number; vd: number;
  st: 0 | 1 | 2; t: number; seq: number; face: number; best: number; stuck: number; ghost: boolean;
}

export interface Game {
  frame: number; players: Player[]; timer: number; mode3d: number; sudden: boolean;
  over: boolean; winner: string; settings: Settings; events: GameEvent[]; arena: ArenaId; npcs: NpcState[];
}

const G = 32, JUMP_V = 12, FPS = 60;
export const MODE3D_FRAMES = 25 * FPS;
const MOG_FRAMES = 4.5 * FPS;
// how fast each fighter's ultimate fills: Ben's Mog takes a lot more charging than the others
const ULT_RATE: Record<CharId, number> = { sam: 1, ben: 0.55, dixon: 1, praneel: 1.1, devan: 1 };
const BOUNCE_V = 20.8, SOFT_BOUNCE_V = 7;
const ACT = B.LIGHT | B.HEAVY | B.SPECIAL | B.ULT | B.DODGE;
const EDGE_X = 13.02, CLING_FRAMES = 150;
// background people: how long they stay down after a hit, how fast they walk home, and an id range for hit lists
const NPC_HURT = 150, NPC_WALK = 2.4, NPC_ID = 1000;

function newFx(): Fx {
  return { rage: 0, tired: 0, mog: 0, love: 0, loveNext: 1800 + Math.floor(Math.random() * 900), sprint: 0, still: 0,
    copy: null, theft: 0, theftChar: null, laser: 0, beam: 0, ultHeld: 0, swimUsed: false, swim: 0, charge: 0, hidden: 0, laserCd: 0 };
}

export function createGame(entries: { id: number; name: string; char: CharId; team: number; bot?: boolean }[], settings: Settings): Game {
  // the arena must already be a real one; the host turns "random" into one before this
  const arena = (settings.arena && settings.arena in STAGES ? settings.arena : 'garden') as ArenaId;
  setStage(arena);
  const players: Player[] = entries.map((e, i) => ({
    id: e.id, name: e.name, char: e.char, team: e.team, bot: !!e.bot,
    x: STAGE.spawns[i % STAGE.spawns.length], y: 3, d: 0, vx: 0, vy: 0, vd: 0,
    facing: STAGE.spawns[i % STAGE.spawns.length] > 0 ? -1 : 1, grounded: false, onPlatform: false, jumps: CHARS[e.char].jumps,
    health: 100, lives: settings.lives, meter: 0, out: false,
    state: 'air', t: 0, move: '', hitIds: [], hitTimers: {}, anim: '', animStamp: 0, animDur: 0,
    inv: 0, freeze: 0, drop: 0, dodgeCd: 0, specialCd: 0, chain: 0, lastLight: 0, stunLeft: 0, lastHitBy: -1,
    fx: newFx(), input: 0, prev: 0, buf: 0, kos: 0,
    actBuf: 0, actBufT: 0, jumpBuf: 0, coyote: 0, hop: false, clingUsed: 0, clingCd: 0,
  }));
  const npcs: NpcState[] = STAGE.npcs.map(s => ({ x: s.x, y: s.y, d: s.d, vx: 0, vy: 0, vd: 0, st: 0, t: 0, seq: 0, face: s.turn, best: 0, stuck: 0, ghost: false }));
  return { frame: 0, players, timer: settings.minutes * 60 * FPS, mode3d: 0, sudden: false, over: false, winner: '', settings, events: [], arena, npcs };
}

export const effChar = (p: Player): CharId => (p.fx.theft > 0 && p.fx.theftChar ? p.fx.theftChar : p.char);

function stats(p: Player): Stats {
  const base = CHARS[effChar(p)].stats;
  let s = { ...base };
  if (p.fx.rage > 0) s = { weight: 8, speed: 8, air: 8, power: 8, range: 8 };
  if (p.fx.love > 0) s = { weight: s.weight * 1.1, speed: s.speed * 1.1, air: s.air * 1.1, power: s.power * 1.1, range: s.range * 1.1 };
  return s;
}

function runSpeed(p: Player): number {
  let v = statScale.run(stats(p));
  if (p.fx.rage > 0) v *= 1.15;
  if (p.fx.tired > 0) v *= 0.55;
  if (effChar(p) === 'dixon') v *= 1 + 0.4 * Math.min(1, p.fx.sprint / 120);
  return v;
}

function canHit(g: Game, a: Player, b: Player): boolean {
  if (a.id === b.id || b.out || b.state === 'dead') return false;
  if (g.settings.teams && !g.settings.friendlyFire && a.team === b.team) return false;
  return true;
}

function setState(p: Player, s: PState, move = '') {
  p.state = s; p.t = 0; p.move = move; p.hitIds = []; p.hitTimers = {};
}

function startMove(p: Player, s: PState, move: string) {
  setState(p, s, move);
  p.fx.still = 0;
}

// ---------------------------------------------------------------- hits

type HitInfo = { dmg: number; base: number; growth: number; angle: number; light?: boolean; special?: boolean; stun?: number; beam?: boolean };

// where a hit came from, for how it looks, sounds and how long it pauses
const hitSrc = (a: Player, hit: HitInfo): 'beam' | 'rage' | undefined => (hit.beam ? 'beam' : a.fx.rage > 0 && effChar(a) === 'sam' ? 'rage' : undefined);

function applyHit(g: Game, a: Player, v: Player, hit: HitInfo,
                  dirX: number, dirD = 0) {
  if (v.inv > 0) return;
  const vc = effChar(v);
  // Devan's Belly Bounce sends the attacker flying instead
  if (vc === 'devan' && v.state === 'dodge' && v.t >= 3 && v.t <= 26) {
    knock(g, v, a, { dmg: 0, base: 9, growth: 0, angle: 40 }, -dirX, -dirD, true);
    g.events.push({ k: 'bounce', x: v.x, y: v.y + 1, who: v.id, n: 2 });
    return;
  }
  // Praneel's Copy stance: any attack that lands in the window is blocked, the attacker is left
  // reeling, and Praneel learns their special to use next. A special that hits him outside it still teaches it.
  if (v.char === 'praneel' && v.fx.theft <= 0) {
    if (v.state === 'special' && v.move === 'copyStance' && v.t >= 2 && v.t <= 32 && !hit.beam) {
      v.fx.copy = effChar(a);
      setState(v, 'busy', 'copyCounter'); v.animDur = 22; v.inv = Math.max(v.inv, 24);
      a.freeze = Math.max(a.freeze, 10);
      knock(g, v, a, { dmg: 0, base: 7, growth: 0, angle: 30 }, Math.sign(a.x - v.x) || v.facing, 0, true);
      setState(a, 'stunned'); a.stunLeft = 40;
      g.events.push({ k: 'clank', x: v.x, y: v.y + 1, who: v.id, big: true });
      return;
    }
    if (hit.special) v.fx.copy = effChar(a);
  }
  const dmg = hit.dmg * statScale.power(stats(a));
  v.health = Math.max(0, v.health - dmg);
  // barely any charge while your ultimate is still going, so you can't chain them back to back
  const ulting = (x: Player) => x.state === 'ult' || x.fx.rage > 0 || x.fx.mog > 0 || x.fx.theft > 0 || (x.char === 'devan' && g.mode3d > 0);
  a.meter = Math.min(100, a.meter + dmg * 1.2 * ULT_RATE[a.char] * (ulting(a) ? 0.1 : 1));
  v.meter = Math.min(100, v.meter + dmg * 0.6 * ULT_RATE[v.char] * (ulting(v) ? 0.1 : 1));
  v.lastHitBy = a.id; v.fx.still = 0;
  if (v.health <= 0) {
    knock(g, a, v, { ...hit, base: hit.base + 14 }, dirX, dirD, true);
    g.events.push({ k: 'hit', x: v.x, y: v.y + 1, big: true, who: v.id, dmg, src: hitSrc(a, hit) });
    ko(g, v);
    return;
  }
  const armoured = hit.light && (vc === 'devan' || v.fx.rage > 0);
  if (armoured) { v.freeze = 3; a.freeze = 3; g.events.push({ k: 'clank', x: v.x, y: v.y + 1, who: v.id, dmg }); return; }
  knock(g, a, v, hit, dirX, dirD);
  if (hit.stun) { v.freeze += hit.stun; }
}

function knock(g: Game, a: Player, v: Player, hit: HitInfo, dirX: number, dirD = 0, quiet = false) {
  const lowHp = Math.pow(1 - v.health / 100, 1.5);
  const kb = (hit.base + hit.growth * hit.dmg * (0.4 + 2.6 * lowHp)) / statScale.weight(stats(v));
  const ang = hit.angle * Math.PI / 180;
  const h = Math.cos(ang) * kb, len = Math.hypot(dirX, dirD) || 1;
  if (hit.beam) {
    // Ben's held beam burns and shoves, but never stuns, so you can always fight back or get out of it
    v.vx += (h * dirX / len - v.vx) * 0.5; v.vd += (h * dirD / len - v.vd) * 0.5;
    if (!quiet) g.events.push({ k: 'hit', x: v.x, y: v.y + 1, who: v.id, dmg: hit.dmg, src: 'beam' });
    return;
  }
  v.vx = h * dirX / len; v.vd = h * dirD / len; v.vy = Math.sin(ang) * kb;
  if (kb < 0.5) return;
  v.grounded = false; v.y += 0.02;
  const stun = Math.round(8 + kb * 1.6);
  setState(v, kb > 11 ? 'launch' : 'hitstun'); v.stunLeft = stun;
  const src = hitSrc(a, hit);
  // hit pause: Sam's Rage punches hang longer, Ben's beam never freezes Ben so it stays steady
  const lag = Math.round((3 + hit.dmg / 3) * (src === 'rage' ? 1.8 : 1));
  if (src === 'beam') v.freeze = Math.max(v.freeze, 2);
  else { v.freeze = lag; a.freeze = Math.max(a.freeze, lag); }
  if (!quiet) g.events.push({ k: 'hit', x: v.x, y: v.y + 1, big: kb > 11, who: v.id, dmg: hit.dmg, src });
}

function ko(g: Game, p: Player) {
  g.events.push({ k: 'ko', x: p.x, y: p.y, who: p.id });
  const by = g.players.find(q => q.id === p.lastHitBy);
  if (by && by.id !== p.id) by.kos++;
  if (!g.settings.practice) p.lives--;
  setState(p, 'dead');
  p.vx = p.vy = p.vd = 0; p.fx.rage = 0; p.fx.mog = 0; p.fx.theft = 0; p.fx.laser = 0; p.fx.beam = 0;
  if (p.lives <= 0) p.out = true;
}

function boxHit(g: Game, a: Player, h: Hit, sx = 1, extra?: { special?: boolean }) {
  const r = statScale.range(stats(a)) * (a.fx.rage > 0 ? 1.25 : 1);
  const cx = a.x + a.facing * h.x * r, cy = a.y + h.y * (a.fx.rage > 0 ? 1.25 : 1);
  const hw = h.w * r * sx / 2, hh = h.h / 2;
  for (const v of g.players) {
    if (!canHit(g, a, v) || a.hitIds.includes(v.id)) continue;
    const vd = CHARS[effChar(v)];
    if (Math.abs(v.x - cx) > hw + vd.width / 2) continue;
    if (cy + hh < v.y || cy - hh > v.y + vd.height) continue;
    if (g.mode3d > 0 && Math.abs(v.d - a.d) > 0.9) continue;
    a.hitIds.push(v.id);
    applyHit(g, a, v, { ...h, ...extra }, a.facing, g.mode3d > 0 ? (v.d - a.d) * 0.5 : 0);
  }
  // the background people can be hit while the arena is 3D
  if (g.mode3d > 0) STAGE.npcs.forEach((s, i) => {
    const n = g.npcs[i];
    if (!n || a.hitIds.includes(NPC_ID + i)) return;
    if (Math.abs(n.x - cx) > hw + s.r) return;
    if (cy + hh < n.y || cy - hh > n.y + s.h) return;
    if (Math.abs(n.d - a.d) > 0.9) return;
    a.hitIds.push(NPC_ID + i);
    npcHit(g, a, i, { ...h, ...extra }, a.facing, (n.d - a.d) * 0.5);
  });
}

// ---------------------------------------------------------------- the background people

/** A person gets knocked flying. They stay down for a bit, then walk back to their spot. */
function npcHit(g: Game, a: Player, i: number, hit: HitInfo, dirX: number, dirD = 0) {
  const n = g.npcs[i];
  const kb = Math.min(20, Math.max(8, hit.base + hit.growth * hit.dmg * 1.4));
  const ang = Math.max(hit.angle, 35) * Math.PI / 180, len = Math.hypot(dirX, dirD) || 1;
  n.vx = Math.cos(ang) * kb * dirX / len; n.vd = Math.cos(ang) * kb * dirD / len; n.vy = Math.sin(ang) * kb;
  n.y += 0.02; n.st = 1; n.t = 0; n.seq++; n.ghost = false; n.stuck = 0;
  // they turn to face whoever hit them
  n.face = Math.atan2(a.x - n.x, n.d - a.d);
  if (!hit.beam) a.freeze = Math.max(a.freeze, 4);
  g.events.push({ k: 'hit', x: n.x, y: n.y + 1, d: n.d, npc: i, big: kb > 11, dmg: hit.beam ? 3 : hit.dmg, src: hit.beam ? 'beam' : undefined });
}

/** Hits from things that are not hitboxes, like Ben's lasers, use this to reach the people too. */
function npcsInLine(g: Game, p: Player, eyeY: number, beam: boolean) {
  if (g.mode3d <= 0) return;
  STAGE.npcs.forEach((s, i) => {
    const n = g.npcs[i]; if (!n) return;
    const dx = (n.x - p.x) * p.facing;
    if (dx < 0.3 || dx > 18 || eyeY < n.y || eyeY > n.y + s.h || Math.abs(n.d - p.d) > 0.9) return;
    if (beam) {
      const last = p.hitTimers[NPC_ID + i] ?? -99;
      if (g.frame - last < 10) return;
      p.hitTimers[NPC_ID + i] = g.frame;
      npcHit(g, p, i, { dmg: 3, base: 5.5, growth: 0.4, angle: 25, beam: true }, p.facing);
    } else {
      if (p.hitIds.includes(NPC_ID + i)) return;
      p.hitIds.push(NPC_ID + i);
      npcHit(g, p, i, { dmg: 8, base: 9.5, growth: 0.62, angle: 25 }, p.facing);
    }
  });
}

function stepNpcs(g: Game) {
  STAGE.npcs.forEach((spot, i) => {
    const n = g.npcs[i]; if (!n || n.st === 0) return;
    n.t++;
    const px = n.x, py = n.y;
    const home = () => Math.hypot(spot.x - n.x, spot.d - n.d);
    if (n.st === 2) {
      const dist = home();
      if (dist < 0.06) { n.x = spot.x; n.d = spot.d; n.y = spot.y; n.vx = n.vy = n.vd = 0; n.st = 0; n.t = 0; n.face = spot.turn; return; }
      // walk straight home; if something blocks the way for a while, walk through it
      if (dist < n.best - 0.01) { n.best = dist; n.stuck = 0; } else if (++n.stuck > 24) n.ghost = true;
      const sp = Math.min(NPC_WALK, dist * FPS);
      n.vx = (spot.x - n.x) / dist * sp; n.vd = (spot.d - n.d) / dist * sp;
      n.face = Math.atan2(spot.x - n.x, n.d - spot.d);
    }
    n.vy = Math.max(-26, n.vy - G / FPS);
    n.x += n.vx / FPS; n.y += n.vy / FPS; n.d += n.vd / FPS;
    // they never leave the room
    n.x = Math.max(-12.6, Math.min(12.6, n.x));
    n.d = Math.max(STAGE.depth.front + 0.4, Math.min(STAGE.depth.back - 0.4, n.d));
    if (!n.ghost) for (const w of STAGE.walls3d) {
      const top = w.top ?? 3;
      if (n.x > w.x0 - 0.2 && n.x < w.x1 + 0.2 && n.d > w.d0 - 0.2 && n.d < w.d1 + 0.2 && n.y < top && py < top) {
        const opts = [n.x - w.x0 + 0.2, w.x1 + 0.2 - n.x, n.d - w.d0 + 0.2, w.d1 + 0.2 - n.d];
        const k = opts.indexOf(Math.min(...opts));
        if (k < 2) { n.x = k === 0 ? w.x0 - 0.2 : w.x1 + 0.2; n.vx *= -0.3; } else { n.d = k === 2 ? w.d0 - 0.2 : w.d1 + 0.2; n.vd *= -0.3; }
      }
    }
    // knocked into someone else: shuffle apart rather than stand inside each other
    STAGE.npcs.forEach((o, j) => {
      const m = g.npcs[j]; if (j === i || !m) return;
      const dx = n.x - m.x, dd = n.d - m.d, dist = Math.hypot(dx, dd), min = spot.r + o.r;
      if (dist >= min || dist < 1e-4 || Math.abs(n.y - m.y) > 1.5) return;
      n.x = m.x + dx / dist * min; n.d = m.d + dd / dist * min;
    });
    // the floor: their little step at home, otherwise the ground under them
    let floor = groundAt(n.x) ?? 0;
    if (home() < 0.35) floor = Math.max(floor, spot.y);
    let grounded = false;
    if (n.y <= floor) {
      if (py >= floor - 0.4 || n.st === 2) { n.y = floor; n.vy = 0; grounded = true; }
      else { n.x = px; n.vx = 0; } // flew into the side of a step
    }
    if (grounded && n.st === 1) { n.vx *= 0.82; n.vd *= 0.82; }
    if (n.st === 1 && n.t >= NPC_HURT && grounded) { n.st = 2; n.t = 0; n.best = home() + 1; n.stuck = 0; n.ghost = false; }
  });
}

/** While the arena is 3D the people are solid: fighters walk round them, or jump over their heads. */
function collideNpcs(g: Game, p: Player) {
  const w = CHARS[effChar(p)].width * 0.4, h = CHARS[effChar(p)].height;
  STAGE.npcs.forEach((s, i) => {
    const n = g.npcs[i]; if (!n) return;
    if (p.y > n.y + s.h - 0.25 || p.y + h < n.y + 0.1) return;
    let dx = p.x - n.x, dd = p.d - n.d;
    const dist = Math.hypot(dx, dd), min = s.r + w;
    if (dist >= min) return;
    if (dist < 1e-4) { dx = p.facing || 1; dd = 0; }
    const l = Math.hypot(dx, dd);
    p.x = n.x + dx / l * min; p.d = n.d + dd / l * min;
  });
}

// ---------------------------------------------------------------- specials and ultimates

const SPECIAL_ANIM: Record<CharId, string> = {
  sam: 'Sam_HaymakerCharge', ben: 'Ben_NoodleArms', dixon: 'Dixon_BikeCharge', praneel: 'Praneel_Copy', devan: 'Devan_BurgerBreak',
};
const ULT_ANIM: Record<CharId, [string, number]> = {
  sam: ['Sam_Rage', 210], ben: ['Ben_MogStart', 62], dixon: ['Dixon_RockRiff', 70], praneel: ['Praneel_IdentityTheft', 70], devan: ['Devan_EarthquakeSlam', 190],
};

function doSpecial(g: Game, p: Player, c: CharId, asCopy = false) {
  p.specialCd = asCopy ? 60 : CHARS[p.char].specialCooldown;
  if (c === 'devan' && asCopy) p.specialCd = 300;
  startMove(p, 'special', c);
  p.fx.charge = 0;
  if (asCopy) p.move = c + ':copy';
}

function specialTick(g: Game, p: Player) {
  const key = p.move.split(':')[0] as CharId | 'copyStance';
  const t = p.t;
  switch (key) {
    case 'sam': {
      const held = (p.input & B.SPECIAL) && p.fx.charge >= 0;
      if (p.fx.charge >= 0 && held && p.fx.charge < 90) { p.fx.charge++; p.vx *= 0.8; return; }
      if (p.fx.charge >= 0) { p.move = 'samRelease:' + p.fx.charge; p.fx.charge = -1; p.t = 0; p.hitIds = []; return; }
      return;
    }
    case 'ben':
      if (t >= 10 && t <= 20) boxHit(g, p, { start: 0, end: 0, x: 1.9, y: 1.1, w: 3.4, h: 0.8, dmg: 9, base: 8, growth: 0.5, angle: 140 }, 1, { special: true });
      if (t >= 52) toFree(p);
      return;
    case 'dixon':
      if (t >= 6 && t <= 46) { p.vx = p.facing * 11; boxHit(g, p, { start: 0, end: 0, x: 0.6, y: 0.7, w: 1.2, h: 1.2, dmg: 9, base: 6, growth: 0.5, angle: 30 }, 1, { special: true }); }
      if (t >= 56) toFree(p);
      return;
    case 'praneel':
      if (p.move.endsWith(':copy')) { toFree(p); return; }
      return;
    case 'copyStance':
      p.vx *= 0.8;
      if (t >= 36) toFree(p);
      return;
    case 'devan':
      p.vx *= 0.7;
      if (t === 70) { p.health = Math.min(100, p.health + 15); g.events.push({ k: 'heal', x: p.x, y: p.y + 2, who: p.id }); }
      if (t >= 96) toFree(p);
      return;
  }
  if (p.move.startsWith('samRelease')) {
    const c = Number(p.move.split(':')[1]);
    if (t <= 12) p.vx = p.facing * 6;
    if (t >= 5 && t <= 12) boxHit(g, p, { start: 0, end: 0, x: 0.9, y: 1.1, w: 1.0, h: 0.8, dmg: 8 + c * 14 / 90, base: 5 + c * 0.08, growth: 0.5, angle: 30 }, 1, { special: true });
    if (t >= 32) toFree(p);
  }
}

function doUlt(g: Game, p: Player) {
  const c = effChar(p);
  p.meter = 0;
  const [anim, frames] = ULT_ANIM[c];
  startMove(p, 'ult', c);
  p.inv = Math.max(p.inv, frames);
  p.animDur = frames;
  g.events.push({ k: 'ult', x: p.x, y: p.y, who: p.id });
  if (c === 'praneel') {
    let best: Player | null = null, bd = 1e9;
    for (const q of g.players) if (canHit(g, p, q)) { const dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < bd) { bd = dd; best = q; } }
    p.fx.theftChar = best ? effChar(best) : 'sam';
    if (best) best.meter = Math.max(0, best.meter - 35);
  }
  void anim;
}

function ultTick(g: Game, p: Player) {
  const c = p.move as CharId, t = p.t;
  p.vx *= 0.85;
  const frames = ULT_ANIM[c][1];
  if (c === 'dixon' && t === 30) {
    for (const v of g.players) if (canHit(g, p, v) && v.inv <= 0) {
      v.health = Math.max(1, v.health - 6);
      setState(v, 'stunned'); v.stunLeft = 240; v.vx = 0; v.vd = 0;
    }
    g.events.push({ k: 'riff', x: p.x, y: p.y + 1 });
  }
  if (c === 'devan') {
    if (t < 25) p.vy = 0;
    if (t === 55) {
      for (const v of g.players) if (canHit(g, p, v) && Math.abs(v.x - p.x) < 3.5 && Math.abs(v.y - p.y) < 2.5)
        applyHit(g, p, v, { dmg: 18, base: 9, growth: 0.7, angle: 70, stun: 20 }, Math.sign(v.x - p.x) || 1);
      // a slam while the arena is already 3D flattens it back to 2D
      g.mode3d = g.mode3d > 0 ? 0 : MODE3D_FRAMES;
      // the slam that turns the arena 3D also throws anyone nearby off their feet
      STAGE.npcs.forEach((s, i) => {
        const n = g.npcs[i];
        if (n && Math.hypot(n.x - p.x, n.d - p.d) < 3.5 && Math.abs(n.y - p.y) < 2.5) npcHit(g, p, i, { dmg: 10, base: 8, growth: 0.5, angle: 70 }, Math.sign(n.x - p.x) || 1, (n.d - p.d) * 0.4);
      });
      g.events.push({ k: 'slam', x: p.x, y: p.y });
    }
  }
  if (t >= frames) {
    const usedTheft = p.char === 'praneel' && p.fx.theft > 0;
    if (c === 'sam') p.fx.rage = 600;
    if (c === 'ben') p.fx.mog = MOG_FRAMES;
    if (c === 'praneel' && !usedTheft) { p.fx.theft = 600; p.meter = 100; }
    if (usedTheft && c !== 'sam' && c !== 'ben') p.fx.theft = 1;
    if (usedTheft && (c === 'sam' || c === 'ben')) p.fx.theft = Math.max(p.fx.theft, c === 'sam' ? 600 : MOG_FRAMES);
    toFree(p);
  }
}

// ---------------------------------------------------------------- dodges

function dodgeTick(g: Game, p: Player) {
  const c = effChar(p), t = p.t;
  switch (c) {
    case 'sam': if (t >= 4 && t <= 24) p.vx = p.facing * 12; if (t >= 36) toFree(p); break;
    case 'ben': p.vx *= 0.7; if (t >= 28) toFree(p); break;
    case 'dixon':
      p.vx *= 0.7;
      if (t === 20) { const dir = (p.input & B.LEFT) ? -1 : (p.input & B.RIGHT) ? 1 : p.facing; p.x += dir * 2; }
      if (t >= 50) toFree(p); break;
    case 'praneel': if (t === 6) p.x += p.facing * 2.5; p.vx = 0; if (t >= 26) toFree(p); break;
    case 'devan': p.vx *= 0.6; if (t >= 34) toFree(p); break;
  }
}

function toFree(p: Player) {
  setState(p, p.grounded ? 'idle' : 'air');
}

// ---------------------------------------------------------------- per player step

/** The wind's sideways push right now, in metres a second, or 0 when it is calm. */
function windNow(g: Game): number {
  const w = windTiming(g.frame); if (!w || !STAGE.wind) return 0;
  return w.strength * w.dir * STAGE.wind.push;
}

function stepPlayer(g: Game, p: Player) {
  const inp = p.input;
  let pr = (inp & ~p.prev) | p.buf;
  const fx = p.fx, c = effChar(p), def = CHARS[c];
  // timers
  for (const k of ['rage', 'tired', 'mog', 'love', 'hidden', 'laserCd'] as const) if (fx[k] > 0) fx[k]--;
  if (p.freeze <= 0) { if (fx.laser > 0) fx.laser--; if (fx.beam > 0) fx.beam--; }
  if (fx.theft > 0) { fx.theft--; if (fx.theft === 0) fx.theftChar = null; }
  if (p.inv > 0) p.inv--;
  if (p.dodgeCd > 0) p.dodgeCd--;
  if (p.specialCd > 0) p.specialCd--;
  if (p.chain > 0) p.chain--;
  if (p.drop > 0) p.drop--;
  if (p.clingCd > 0) p.clingCd--;
  if (p.char === 'sam' && fx.rage === 1) { setState(p, 'busy', 'rageEnd'); p.animDur = 90; fx.tired = 90; }
  if (c === 'ben') { if (fx.love <= 0 && --fx.loveNext <= 0) { fx.love = 480; fx.loveNext = 1800 + Math.floor(Math.random() * 900); } }

  // hit pause: attacker and victim both hold still for a few frames on a solid hit
  if (p.freeze > 0 && p.state !== 'dead') { p.freeze--; p.buf = pr; return; }
  p.buf = 0;
  p.t++;

  if (p.state === 'dead') {
    if (p.out) return;
    if (p.t > 60) {
      p.x = STAGE.respawn.x + (p.id % 3 - 1) * 1.5; p.y = STAGE.respawn.y; p.d = 0; p.vx = p.vy = p.vd = 0;
      p.health = 100; p.inv = 120; setState(p, 'respawn'); fx.swimUsed = false;
      g.events.push({ k: 'respawn', x: p.x, y: p.y, who: p.id });
    }
    return;
  }

  const free = p.state === 'idle' || p.state === 'run' || p.state === 'air' || p.state === 'land' || p.state === 'respawn';
  // attacks pressed slightly early still come out as soon as you are free
  if (p.actBufT > 0 && --p.actBufT === 0) p.actBuf = 0;
  if (!free && (pr & ACT)) { p.actBuf = pr & ACT; p.actBufT = 9; }
  else if (free && p.state !== 'respawn' && p.actBuf) { pr |= p.actBuf; p.actBuf = 0; p.actBufT = 0; }
  const dirX = ((inp & B.RIGHT) ? 1 : 0) - ((inp & B.LEFT) ? 1 : 0);
  const in3d = g.mode3d > 0;
  const jumpKeys = in3d ? B.JUMP : (B.UP | B.JUMP);
  const jumpPressed = (pr & jumpKeys) !== 0;
  if (jumpPressed) p.jumpBuf = 7; else if (p.jumpBuf > 0) p.jumpBuf--;
  if (p.grounded) p.coyote = 6; else if (p.coyote > 0) p.coyote--;
  const dirD = in3d ? (((inp & B.UP) ? 1 : 0) - ((inp & B.DOWN) ? 1 : 0)) : 0;
  const slick = p.grounded && !p.onPlatform && onIce(p.x, p.y, p.d, in3d);

  if (p.state === 'respawn') {
    p.vy = 0; p.vx = dirX * 3;
    if (p.t > 120 || (pr & ~0)) { setState(p, 'air'); }
  }

  // ---- actions
  if (free && p.state !== 'respawn') {
    if (inp !== 0) fx.still = 0;
    if ((pr & B.ULT) && p.meter >= 100) doUlt(g, p);
    else if ((pr & B.DODGE) && p.dodgeCd <= 0) { startMove(p, 'dodge', c); p.dodgeCd = 90; p.inv = CHARS[c].dodgeFrames > 0 ? (c === 'devan' ? 0 : c === 'dixon' ? 42 : 26) : 0; if (c === 'dixon') fx.hidden = 30; }
    else if (pr & B.SPECIAL && p.specialCd <= 0) {
      if (c === 'praneel' && p.char === 'praneel' && fx.theft <= 0) {
        if (fx.copy) { const stolen = fx.copy; fx.copy = null; doSpecial(g, p, stolen, true); p.move = stolen + ':copy'; }
        else { startMove(p, 'special', 'copyStance'); p.specialCd = 30; }
      } else doSpecial(g, p, c);
    }
    else if (pr & B.HEAVY) startMove(p, 'attack', 'heavy');
    else if (pr & B.LIGHT) { const second = p.chain > 0 && p.lastLight === 1; startMove(p, 'attack', second ? 'light2' : 'light1'); p.lastLight = second ? 2 : 1; }
  }
  // Ben's lasers work during Mog while moving freely
  if (fx.mog > 0 && effChar(p) === 'ben' && p.state !== 'ult') {
    if (inp & B.ULT) fx.ultHeld++; else { if (fx.ultHeld > 0 && fx.ultHeld < 12 && fx.laserCd <= 0) { fx.laser = 12; fx.laserCd = 20; p.hitIds = []; } fx.ultHeld = 0; }
    if (fx.ultHeld >= 12) fx.beam = 2;
    if (fx.laser > 0 || fx.beam > 0) laserHits(g, p, fx.beam > 0);
  }

  // ---- state logic
  const atkSpd = statScale.attackSpeed(stats(p)) * (fx.rage > 0 ? 1.15 : 1);
  switch (p.state) {
    case 'attack': {
      const m: Move = (def as any)[p.move];
      const f = p.t * atkSpd;
      if (m.dash && f >= m.dash.from && f <= m.dash.to) p.vx = p.facing * m.dash.speed;
      else if (p.grounded) p.vx *= slick ? 0.95 : 0.75;
      for (const h of m.hits) if (f >= h.start && f <= h.end) boxHit(g, p, h);
      if (c === 'praneel' && p.move === 'heavy' && Math.floor(f) === 48) {
        // Thousand Cuts: the damage lands once the swords click back in
        for (const id of p.hitIds) { const v = g.players.find(q => q.id === id); if (v && v.state !== 'dead') { v.hitIds = []; applyHit(g, p, v, { dmg: 16, base: 8, growth: 0.65, angle: 45 }, -p.facing); } }
      }
      if (f >= m.frames) { if (m.light) p.chain = 18; toFree(p); }
      p.animDur = m.frames / atkSpd;
      break;
    }
    case 'special': specialTick(g, p); break;
    case 'ult': ultTick(g, p); break;
    case 'dodge': dodgeTick(g, p); break;
    case 'busy': p.vx *= 0.8; if (p.t >= p.animDur) toFree(p); break;
    case 'cling': {
      // hanging on the side of the garden, sliding down faster the longer you hold on
      const out = p.x > 0 ? 1 : -1;
      p.x = out * EDGE_X; p.vx = 0; p.facing = -out;
      p.vy = -Math.min(4, 0.45 + p.t * 0.022);
      if (jumpPressed) {
        p.vy = JUMP_V * 1.12; p.vx = -out * 3.5; p.jumps = def.jumps - 1; p.clingCd = 20; p.jumpBuf = 0;
        setState(p, 'air'); p.animStamp++;
        g.events.push({ k: 'jump', x: p.x, y: p.y, who: p.id, n: 1 });
      } else if ((pr & B.DOWN) || dirX === out || p.t > CLING_FRAMES || p.y < -2.9) {
        setState(p, 'air'); p.clingCd = 40; p.vy = -2;
      }
      break;
    }
    case 'hitstun': case 'launch': case 'stunned':
      if (p.state === 'launch') { p.vx *= 0.985; } else if (p.grounded) p.vx *= slick ? 0.97 : 0.85;
      if (--p.stunLeft <= 0) toFree(p);
      break;
  }

  // ---- movement
  const control = p.state === 'idle' || p.state === 'run' || p.state === 'air' || p.state === 'land';
  const wind = windNow(g);
  if (control) {
    // the wind shifts where you end up drifting to, a bit more in the air
    const target = dirX * runSpeed(p) + wind * (p.grounded ? 0.85 : 1.35);
    const turning = p.grounded && dirX !== 0 && Math.sign(p.vx) === -dirX;
    // on the ice you get going slowly and slide when you stop
    const grip = slick ? (turning ? 0.06 : 0.035) : (turning ? 0.45 : 0.3);
    p.vx += (target - p.vx) * (p.grounded ? grip : 0.09 * statScale.air(stats(p)) / 0.9);
    if (in3d) p.vd += (dirD * runSpeed(p) * 0.8 - p.vd) * (p.grounded ? (slick ? 0.035 : 0.3) : 0.1);
    if (dirX !== 0) p.facing = dirX;
    if (c === 'dixon' && p.grounded && dirX !== 0 && Math.abs(p.vx) > 4) fx.sprint = Math.min(160, fx.sprint + 1); else if (c === 'dixon' && dirX === 0) fx.sprint = 0;
    const groundJump = p.grounded || (p.coyote > 0 && p.jumps === def.jumps && p.vy <= 0);
    if (jumpPressed || (p.jumpBuf > 0 && p.grounded)) {
      p.jumpBuf = 0;
      if (groundJump) { p.vy = JUMP_V * (0.95 + 0.01 * stats(p).air); p.grounded = false; p.coyote = 0; p.hop = !p.bot; p.jumps = def.jumps - 1; setState(p, 'air'); g.events.push({ k: 'jump', x: p.x, y: p.y, who: p.id, n: 1 }); }
      else if (p.jumps > 0) { p.vy = JUMP_V * 0.92; p.jumps--; setState(p, 'air'); p.animStamp++; g.events.push({ k: 'jump', x: p.x, y: p.y, who: p.id, n: 2 }); }
      else if (c === 'sam' && !fx.swimUsed) { fx.swimUsed = true; fx.swim = 36; p.vy = 10; p.vx = p.facing * 5; setState(p, 'air'); g.events.push({ k: 'jump', x: p.x, y: p.y, who: p.id, n: 3 }); }
    }
    // let go of jump early for a short hop
    if (p.hop && p.vy > 0 && !(inp & jumpKeys)) { p.vy *= 0.5; p.hop = false; }
    if (p.vy <= 0) p.hop = false;
    if (!in3d && (pr & B.DOWN)) {
      if (p.grounded && p.onPlatform) { p.drop = 14; p.grounded = false; p.y -= 0.05; }
      else if (!p.grounded && p.vy < 6) p.vy = Math.min(p.vy, -15);
    }
    // walking in depth with W and S counts as running too, so the fighter runs and turns to face that way
    const moving = (Math.abs(p.vx) > 0.6 && dirX !== 0) || (in3d && Math.abs(p.vd) > 0.6 && dirD !== 0);
    if (p.grounded) setState2(p, moving ? 'run' : (p.state === 'land' && p.t < 8 ? 'land' : 'idle'));
  } else {
    if (in3d && p.grounded) p.vd *= slick ? 0.97 : 0.8;
    // mid attack or knocked about: the wind still nudges you along
    if (wind && p.state !== 'cling' && p.state !== 'respawn') p.x += wind * 0.5 / FPS;
  }
  if (!in3d) { p.vd = 0; p.d *= 0.85; if (Math.abs(p.d) < 0.01) p.d = 0; }
  if (fx.swim > 0) fx.swim--;

  // stillness for Praneel's Shadow
  if (c === 'praneel' && p.grounded && p.state === 'idle' && inp === 0) fx.still++; else if (inp !== 0 || p.state !== 'idle') fx.still = 0;

  // ---- physics
  if (p.state !== 'respawn' && p.state !== 'cling' && !(p.state === 'ult' && effChar(p) === 'devan' && p.t < 25)) p.vy -= G / FPS * (p.vy < 0 && (inp & B.DOWN) && !in3d ? 1.4 : 1);
  if (p.vy < -26) p.vy = -26;
  const px = p.x, py = p.y;
  p.x += p.vx / FPS; p.y += p.vy / FPS; p.d += p.vd / FPS;
  if (in3d) { collide3d(p, py); collideNpcs(g, p); }
  land(g, p, px, py);
  if (p.state === 'air' && !p.grounded && p.vy <= 0 && p.clingCd <= 0 && p.clingUsed < 2
      && Math.abs(p.x) >= 12.9 && Math.abs(p.x) <= 13.8 && p.vx * Math.sign(p.x) < 2 && p.y < 0.4 && p.y > -2.8) {
    p.x = Math.sign(p.x) * EDGE_X;
    p.y = Math.min(p.y, -1.15); // hang by the hands just under the lip
    setState(p, 'cling'); p.clingUsed++; p.vx = 0; p.vy = 0; p.hop = false;
    g.events.push({ k: 'grab', x: p.x, y: p.y + 1, who: p.id });
  }

  // ---- blast zones
  const b = STAGE.blast;
  if (p.x < b.left || p.x > b.right || p.y < b.bottom || p.y > b.top) ko(g, p);
}

function setState2(p: Player, s: PState) {
  if (p.state !== s) { p.state = s; p.t = 0; }
}

function collide3d(p: Player, py = -Infinity) {
  for (const w of STAGE.walls3d) {
    // the house walls reach up to its roof; the shed's top is a platform at 3.1
    const ry = roofAt(Math.min(Math.max(p.x, w.x0), w.x1), Math.min(Math.max(p.d, w.d0), w.d1));
    const top = w.top ?? (ry !== null ? ry - 0.3 : 3);
    // only push out from the side; dropping onto the top from above is a landing
    if (p.x > w.x0 && p.x < w.x1 && p.d > w.d0 && p.d < w.d1 && p.y < top && py < top) {
      const opts = [p.x - w.x0, w.x1 - p.x, p.d - w.d0, w.d1 - p.d];
      const i = opts.indexOf(Math.min(...opts));
      if (i === 0) p.x = w.x0; else if (i === 1) p.x = w.x1; else if (i === 2) p.d = w.d0; else p.d = w.d1;
    }
  }
  const back = STAGE.depth.back, st = STAGE.street;
  if (!st) { if (p.d > back) p.d = back; return; }
  // the back railings: a thin wall you can only pass through at the open gates
  if (p.d > back && p.d < back + 0.3 && (p.x < st.gx0 || p.x > st.gx1)) p.d = p.d - back < 0.15 ? back : back + 0.3;
  if (p.d > back) { p.d = Math.min(p.d, st.d1); p.x = Math.max(st.x0, Math.min(st.x1, p.x)); }
}

function land(g: Game, p: Player, px: number, py: number) {
  const wasGrounded = p.grounded, fallV = p.vy;
  if (bounce(g, p, py, wasGrounded)) return;
  p.grounded = false; p.onPlatform = false;
  const outside = g.mode3d > 0 && onStreet(p.d);
  const onDepth = outside || g.mode3d <= 0 || (p.d >= STAGE.depth.front && p.d <= STAGE.depth.back + 0.5);
  const gy = outside ? streetGround(p.d) : groundAt(p.x);
  if (gy !== null && onDepth) {
    if (p.y <= gy && py >= gy - 0.4 && p.vy <= 0) { p.y = gy; p.vy = 0; p.grounded = true; }
    else if (!outside && p.y < gy - 0.3 && p.y > -3.2) {
      // inside the soil block from the side: push back out of the cut edge
      const pgy = groundAt(px);
      if (pgy === null || py < gy - 0.3) {
        p.x = px; p.vx = 0;
        // pushed back off a step: stand on the ground you came from
        if (pgy !== null && p.y <= pgy + 0.01 && p.vy <= 0) { p.y = pgy; p.vy = 0; p.grounded = true; }
      }
    }
  } else if (gy === null && p.y < 0 && p.y > -3.2 && py >= -3.2 && Math.abs(p.x) < 13.4 && onDepth) {
    p.x = p.x < 0 ? Math.min(p.x, -13.0) : Math.max(p.x, 13.0); p.vx = 0;
  }
  if (!p.grounded && p.drop <= 0 && p.vy <= 0) {
    for (const pl of STAGE.platforms) {
      if (pl.only3d && g.mode3d <= 0) continue;
      if (p.x >= pl.x0 && p.x <= pl.x1 && py >= pl.y - 0.05 && p.y <= pl.y && (g.mode3d <= 0 || (p.d >= pl.d0 && p.d <= pl.d1))) {
        p.y = pl.y; p.vy = 0; p.grounded = true; p.onPlatform = true; break;
      }
    }
  }
  // standing on the house roof while the arena is 3D, following its slope
  if (!p.grounded && g.mode3d > 0 && p.vy <= 0) {
    const ry = roofAt(p.x, p.d);
    if (ry !== null && ((p.y <= ry && py >= ry - 0.35) || (wasGrounded && p.y - ry < 0.25 && p.y - ry > -0.6))) {
      p.y = ry; p.vy = 0; p.grounded = true;
    }
  }
  if (p.grounded) {
    if (!wasGrounded) g.events.push({ k: 'land', x: p.x, y: p.y, who: p.id, big: fallV < -16 });
    p.jumps = CHARS[effChar(p)].jumps; p.fx.swimUsed = false; p.clingUsed = 0;
    if (!wasGrounded && (p.state === 'air')) setState(p, 'land');
    if (p.state === 'launch' || p.state === 'hitstun') { if (p.vy <= 0 && p.stunLeft < 6) toFree(p); }
  } else if (p.state === 'idle' || p.state === 'run' || p.state === 'land') setState(p, 'air');
}

// Trampoline: landing on it, or walking onto it, throws you up to the high platforms.
// Holding down on it gives a small hop instead so you can cross it.
function bounce(g: Game, p: Player, py: number, wasGrounded: boolean): boolean {
  if (p.vy > 0) return false;
  for (const t of STAGE.trampolines) {
    if (Math.abs(p.x - t.x) > t.r) continue;
    if (g.mode3d > 0 && Math.abs(p.d - t.d) > t.r) continue;
    const fromAbove = p.y <= t.top && py >= t.top - 0.35;
    // walking onto a low trampoline bounces you too, but not walking underneath a high one like the fort
    const walkedOn = wasGrounded && p.y <= t.top && p.y >= -0.1 && t.top - p.y < 0.7;
    if (!fromAbove && !walkedOn) continue;
    const soft = (p.input & B.DOWN) !== 0;
    p.y = t.top; p.grounded = false; p.onPlatform = false;
    p.vy = soft ? SOFT_BOUNCE_V : Math.max(BOUNCE_V, -p.vy * 0.6);
    const def = CHARS[effChar(p)];
    p.jumps = def.jumps - 1; p.fx.swimUsed = false; p.hop = false;
    if (p.state === 'idle' || p.state === 'run' || p.state === 'land' || p.state === 'air') { setState(p, 'air'); p.animStamp++; }
    g.events.push({ k: 'bounce', x: t.r > 1.5 ? p.x : t.x, y: t.top, who: p.id, n: soft ? 0 : 1 });
    return true;
  }
  return false;
}

function laserHits(g: Game, p: Player, beam: boolean) {
  // the laser comes out of the console Ben holds at chest height
  const eyeY = p.y + 1.0;
  npcsInLine(g, p, eyeY, beam);
  for (const v of g.players) {
    if (!canHit(g, p, v)) continue;
    const dx = (v.x - p.x) * p.facing;
    if (dx < 0.3 || dx > 18) continue;
    const vd = CHARS[effChar(v)];
    if (eyeY < v.y || eyeY > v.y + vd.height + 0.3) continue;
    if (g.mode3d > 0 && Math.abs(v.d - p.d) > 0.9) continue;
    if (beam) {
      const last = p.hitTimers[v.id] ?? -99;
      if (g.frame - last < 10) continue;
      p.hitTimers[v.id] = g.frame;
      applyHit(g, p, v, { dmg: 3, base: 5.5, growth: 0.4, angle: 12, beam: true }, p.facing);
    } else {
      if (p.hitIds.includes(v.id)) continue;
      p.hitIds.push(v.id);
      applyHit(g, p, v, { dmg: 8, base: 9.5, growth: 0.62, angle: 18 }, p.facing);
    }
  }
}

// ---------------------------------------------------------------- animation choice

function pickAnim(g: Game, p: Player) {
  const c = effChar(p), pre = CHARS[c].prefix, fx = p.fx;
  let name = '', dur = 0;
  switch (p.state) {
    case 'dead': name = pre + 'Tumble'; break;
    case 'respawn': name = pre + 'Idle'; break;
    case 'idle': name = pre + (fx.rage > 0 && c === 'sam' ? 'RageIdle' : fx.mog > 0 && c === 'ben' ? (fx.beam > 0 ? 'MogBeamHold' : fx.laser > 0 ? 'MogFire' : 'MogIdle') : 'Idle'); break;
    case 'run': name = pre + (c === 'dixon' && fx.sprint > 60 ? 'Sprint' : 'Run'); break;
    case 'air': name = fx.swim > 0 ? 'Sam_Swim' : pre + (p.vy > 0 ? 'Jump' : 'Fall'); break;
    case 'land': name = pre + 'Land'; dur = 14; break;
    case 'attack': { const m: Move = (CHARS[c] as any)[p.move]; name = m.anim; dur = p.animDur; break; }
    case 'special': {
      const key = p.move.split(':')[0];
      if (p.move.endsWith(':copy')) { name = 'Praneel_Copy'; dur = 30; }
      else if (key === 'copyStance') { name = 'Praneel_Copy'; dur = 40; }
      else if (key.startsWith('samRelease')) { name = 'Sam_HaymakerRelease'; dur = 32; }
      else { name = SPECIAL_ANIM[key as CharId]; dur = ({ sam: 0, ben: 52, dixon: 56, praneel: 40, devan: 96 } as any)[key]; }
      break;
    }
    case 'ult': name = ULT_ANIM[p.move as CharId][0]; dur = ULT_ANIM[p.move as CharId][1]; break;
    case 'dodge': name = DODGE_ANIM[c]; dur = ({ sam: 36, ben: 28, dixon: 50, praneel: 26, devan: 34 } as any)[c]; break;
    case 'busy': name = p.move === 'rageEnd' ? 'Sam_RageEnd' : p.move === 'copyCounter' ? 'Praneel_Shove' : pre + 'Idle'; dur = p.animDur; break;
    case 'hitstun': name = pre + 'Hit'; dur = 18; break;
    case 'launch': name = pre + (p.t < 8 ? 'Launch' : 'Tumble'); break;
    case 'stunned': name = pre + 'Stunned'; break;
    case 'cling': name = pre + 'Fall'; break;
  }
  const restart = p.t === 0 && (p.state === 'attack' || p.state === 'special' || p.state === 'dodge' || p.state === 'ult' || p.state === 'hitstun');
  if (name !== p.anim || restart) { p.anim = name; p.animStamp++; }
  p.animDur = dur || (p.state === 'attack' ? p.animDur : 0);
}

// ---------------------------------------------------------------- game step

export function step(g: Game, inputs: Record<number, number>) {
  // clear last frame's events first: once the match is over nothing new happens, and the final
  // knockout must not fire again every frame (that was the explosion stuck shaking the screen)
  g.events = [];
  if (g.over) return;
  g.frame++;
  for (const p of g.players) { p.prev = p.input; p.input = inputs[p.id] ?? 0; }
  for (const p of g.players) if (!p.out) stepPlayer(g, p);
  danceFloor(g);
  windEvents(g);
  lightsEvents(g);
  stepNpcs(g);
  for (const p of g.players) pickAnim(g, p);
  if (g.mode3d > 0) g.mode3d--;
  if (!g.settings.practice) {
    if (g.timer > 0) { g.timer--; if (g.timer === 0) timeUp(g); }
    checkWin(g);
  }
}

// The Nightclub's dance floor: a warning build up, then on the drop everyone standing on it goes flying.
function danceFloor(g: Game) {
  const d = STAGE.dance; if (!d) return;
  const t = danceTiming(g.frame); if (!t) return;
  if (t.until === d.warn) g.events.push({ k: 'buildup', x: 0, y: 0 });
  if (t.until !== 0 || g.frame < d.first) return;
  let n = 0;
  for (const p of g.players) {
    if (p.out || p.state === 'dead' || p.state === 'respawn' || p.state === 'cling') continue;
    if (p.x < d.x0 || p.x > d.x1 || p.y > 0.4) continue;
    if (g.mode3d > 0 && (p.d < d.d0 || p.d > d.d1)) continue;
    p.vy = d.launchV; p.grounded = false; p.onPlatform = false; p.hop = false;
    p.jumps = CHARS[effChar(p)].jumps - 1; p.fx.swimUsed = false;
    if (p.state === 'idle' || p.state === 'run' || p.state === 'land' || p.state === 'air') { setState(p, 'air'); p.animStamp++; }
    g.events.push({ k: 'bounce', x: p.x, y: p.y, who: p.id, n: 3 });
    n++;
  }
  g.events.push({ k: 'drop', x: (d.x0 + d.x1) / 2, y: 0, n });
}

// The Snowy Park's wind: a warning as it picks up, then the gust itself.
function windEvents(g: Game) {
  const w = windTiming(g.frame); if (!w || !STAGE.wind) return;
  if (w.building && w.until === STAGE.wind.warn) g.events.push({ k: 'gustwarn', x: 0, y: 0, n: w.dir });
  if (w.until === 0 && g.frame >= STAGE.wind.first) g.events.push({ k: 'gust', x: 0, y: 0, n: w.dir });
}

// The Sleepover's lights: Mum shouts, the lights go off, then back on.
function lightsEvents(g: Game) {
  const l = lightsTiming(g.frame), L = STAGE.lights; if (!l || !L) return;
  if (l.warn && l.until === L.warn) g.events.push({ k: 'lightswarn', x: 0, y: 0 });
  if (l.until === 0 && g.frame >= L.first) g.events.push({ k: 'lightsout', x: 0, y: 0 });
  if (g.frame >= L.first && (g.frame - L.first) % L.period === L.dur) g.events.push({ k: 'lightson', x: 0, y: 0 });
}

function sideOf(g: Game, p: Player) { return g.settings.teams ? 'team' + p.team : 'p' + p.id; }

function checkWin(g: Game) {
  const alive = g.players.filter(p => !p.out);
  const sides = new Set(alive.map(p => sideOf(g, p)));
  if (g.players.length > 1 && sides.size <= 1) {
    g.over = true;
    const w = alive[0];
    g.winner = !w ? 'Nobody' : g.settings.teams ? `Team ${w.team + 1}` : w.name;
  }
}

function timeUp(g: Game) {
  const alive = g.players.filter(p => !p.out);
  const score = (p: Player) => p.lives * 1000 + p.health;
  const best = Math.max(...alive.map(score));
  const top = alive.filter(p => score(p) === best);
  const topSides = new Set(top.map(p => sideOf(g, p)));
  if (topSides.size === 1) { for (const p of alive) if (!top.includes(p)) p.out = true; return; }
  // sudden death
  g.sudden = true; g.timer = -1;
  for (const p of alive) {
    if (!top.includes(p)) { p.out = true; continue; }
    p.health = 10; p.lives = 1; p.x = STAGE.spawns[top.indexOf(p) % 5]; p.y = 3; setState(p, 'air');
  }
}

// ---------------------------------------------------------------- practice bot
// Keeps a few metres away, darts in to attack, then backs off again.

interface BotMem { mode: 'space' | 'engage' | 'retreat'; timer: number; gap: number; hp: number; shuffle: number; combo: number }
const botMem = new Map<number, BotMem>();

export function botInput(g: Game, p: Player): number {
  if (p.out || p.state === 'dead') return 0;
  const foes = g.players.filter(q => q.id !== p.id && !q.out && q.state !== 'dead' && canHit(g, p, q));
  if (!foes.length) return 0;
  const t = foes.reduce((a, b) => (Math.abs(a.x - p.x) < Math.abs(b.x - p.x) ? a : b));
  let m = botMem.get(p.id);
  if (!m || g.frame < 5) { m = { mode: 'space', timer: 90, gap: 4.5, hp: p.health, shuffle: 0, combo: 0 }; botMem.set(p.id, m); }
  let inp = 0;
  const dx = t.x - p.x, adx = Math.abs(dx), toward = dx > 0 ? B.RIGHT : B.LEFT, away = dx > 0 ? B.LEFT : B.RIGHT;
  const edge = 11.5;

  // off the stage: get back
  if (p.x < -12.5 || p.x > 12.5 || p.y < -0.5) {
    inp |= p.x < 0 ? B.RIGHT : B.LEFT;
    if (p.vy < 0 && g.frame % 10 === 0) inp |= B.UP;
    return inp;
  }

  // took a hit: sometimes dodge, otherwise back off
  if (p.health < m.hp - 0.5) {
    if (p.dodgeCd <= 0 && Math.random() < 0.3) inp |= B.DODGE;
    else if (Math.random() < 0.6) { m.mode = 'retreat'; m.timer = 30 + Math.random() * 30; }
  }
  m.hp = p.health;
  m.timer--;

  const cornered = (dx > 0 && p.x < -edge + 1.5) || (dx < 0 && p.x > edge - 1.5);
  switch (m.mode) {
    case 'space': {
      if (adx < m.gap - 0.8 && !cornered) inp |= away;
      else if (adx > m.gap + 1.2) inp |= toward;
      else if (--m.shuffle <= 0) { m.shuffle = 20 + Math.random() * 40; if (Math.random() < 0.4) inp |= Math.random() < 0.5 ? toward : away; }
      if (g.frame % 70 === 0 && Math.random() < 0.3) inp |= B.UP;
      if (m.timer <= 0 || cornered) { m.mode = 'engage'; m.timer = 120; m.combo = Math.random() < 0.45 ? 2 : 1; }
      break;
    }
    case 'engage': {
      const busy = p.state === 'attack' || p.state === 'special' || p.state === 'ult';
      if (busy) break;
      if (adx > 1.0 || Math.abs(t.y - p.y) > 1.5) inp |= toward;
      else {
        if (p.grounded) p.facing = dx > 0 ? 1 : -1;
        const r = Math.random();
        if (p.meter >= 100 && r < 0.5) inp |= B.ULT;
        else if (p.specialCd <= 0 && r < 0.2) inp |= B.SPECIAL;
        else inp |= r < 0.7 ? B.LIGHT : B.HEAVY;
        if (--m.combo <= 0) { m.mode = 'retreat'; m.timer = 30 + Math.random() * 35; }
      }
      if (t.y > p.y + 2 && p.grounded && g.frame % 30 === 0) inp |= B.UP;
      if (m.timer <= 0) { m.mode = 'retreat'; m.timer = 30; }
      break;
    }
    case 'retreat': {
      // wait for the attack to finish, then back off
      if (p.state === 'idle' || p.state === 'run' || p.state === 'air') { if (!cornered) inp |= away; else inp |= B.UP; }
      if (m.timer <= 0) { m.mode = 'space'; m.timer = 50 + Math.random() * 100; m.gap = 3.5 + Math.random() * 2; }
      break;
    }
  }
  return inp;
}

export const CHAR_INDEX = (c: CharId | null) => (c ? CHAR_IDS.indexOf(c) : -1);
