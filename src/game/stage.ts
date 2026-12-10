// Collision for every arena, in game units (metres).
// x runs left to right, y is height, d is depth (only used in 3D mode, positive is further back).
// The match picks one arena with setStage; everything reads the live STAGE binding.

export interface Ground { x0: number; x1: number; y: number }
export interface Platform { x0: number; x1: number; y: number; d0: number; d1: number; only3d?: boolean }
export interface Wall3D { x0: number; x1: number; d0: number; d1: number; top?: number }
/** A sloped surface, solid in 3D only. A house roof slopes away from a ridge in x; a ramp (along 'd') rises towards ridgeX in depth. */
export interface Roof { x0: number; x1: number; d0: number; d1: number; ridgeX: number; top: number; slope: number; along?: 'd' }
export interface Trampoline { x: number; d: number; r: number; top: number }
/** A dance floor that throws everyone standing on it into the air when the beat drops. */
export interface DanceFloor { x0: number; x1: number; d0: number; d1: number; period: number; warn: number; first: number; launchV: number }
export type Surface = 'stone' | 'grass' | 'wood' | 'snow' | 'ice';
/** Slippery ground: you speed up and slow down slowly while standing on it. */
export interface Ice { x0: number; x1: number; d0: number; d1: number }
/**
 * Space behind the park you can only reach in 3D, through a gap in the back railings.
 * gx0 to gx1 is the gap, d1 how far back you can go, x0 to x1 how far along, and the road dips a little.
 */
export interface Street { gx0: number; gx1: number; d1: number; x0: number; x1: number; road: [number, number]; roadY: number }
/** Lights out: every so often the room goes dark for a few seconds, with a shout first. */
export interface Lights { period: number; warn: number; dur: number; first: number }
/** Gusts of wind that blow everyone sideways for a few seconds, with a warning first. */
export interface Wind { period: number; warn: number; dur: number; first: number; push: number }
/**
 * Where a background person stands. They are scenery in 2D, but while the arena is 3D
 * they are solid and can be knocked about, then walk back here.
 * y is the height they stand at home, r their width as a circle and h their height.
 */
export interface NpcSpot { x: number; y: number; d: number; turn: number; r: number; h: number }

export interface StageDef {
  id: ArenaId;
  name: string;
  /** shown in the lobby once its look is finished */
  ready: boolean;
  colour: string;
  grounds: Ground[];
  platforms: Platform[];
  walls3d: Wall3D[];
  roofs: Roof[];
  trampolines: Trampoline[];
  dance?: DanceFloor;
  npcs: NpcSpot[];
  ice?: Ice;
  wind?: Wind;
  street?: Street;
  lights?: Lights;
  depth: { front: number; back: number };
  blast: { left: number; right: number; bottom: number; top: number };
  spawns: number[];
  respawn: { x: number; y: number };
  surface: (x: number, y: number) => Surface;
}

export type ArenaId = 'garden' | 'club' | 'snow' | 'living';

const FPS = 60;

const GARDEN: StageDef = {
  id: 'garden',
  name: 'Back Garden',
  ready: true,
  colour: '#5cbf4a',
  grounds: [
    { x0: -13, x1: -5.5, y: 0.06 },
    { x0: -5.5, x1: 5.0, y: 0.0 },
    { x0: 5.0, x1: 13, y: 0.2 },
  ],
  platforms: [
    { x0: -11.7, x1: -6.3, y: 3.15, d0: -2.2, d1: 1.9 },  // pergola
    { x0: 6.3, x1: 11.7, y: 3.1, d0: -1.5, d1: 4.8 },      // shed roof
    { x0: -2.75, x1: 2.75, y: 5.67, d0: -1.6, d1: 2.0 },   // treehouse
  ],
  walls3d: [
    { x0: -13, x1: -5, d0: 2.5, d1: 9 },     // house, blocks up to its roof
    { x0: 6.8, x1: 11.2, d0: 1.0, d1: 4.6, top: 3 }, // shed
  ],
  // the house roof: solid in 3D mode only, a pitched roof with the ridge running front to back
  roofs: [
    { x0: -13.4, x1: -4.6, d0: 2.22, d1: 9.1, ridgeX: -9, top: 6.6, slope: 0.5 },
  ],
  trampolines: [
    { x: -4.35, d: 0, r: 1.0, top: 0.55 },  // on the lawn, bounces up to the pergola or treehouse
  ],
  npcs: [],
  depth: { front: -3, back: 8.7 },
  blast: { left: -21, right: 21, bottom: -12, top: 17 },
  spawns: [-8, 8, -3, 3, 0],
  respawn: { x: 0, y: 9 },
  surface: (x, y) => (y > 2 ? 'wood' : x < -5.5 ? 'stone' : x > 5 ? 'wood' : 'grass'),
};

// The Nightclub: bar on the left with the VIP balcony above it, the dance floor in the middle
// under the lighting rig, and the DJ booth up on a raised stage on the right.
const CLUB: StageDef = {
  id: 'club',
  name: 'Nightclub',
  ready: true,
  colour: '#c13dff',
  grounds: [
    { x0: -13, x1: 6.5, y: 0 },     // club floor, with the dance floor in the middle
    { x0: 6.5, x1: 13, y: 1.1 },    // the DJ's raised stage
  ],
  platforms: [
    { x0: -12.36, x1: -7.64, y: 1.15, d0: -0.1, d1: 2.0 }, // bar counter, the low one
    { x0: -13, x1: -6.2, y: 4.4, d0: -2.2, d1: 3.5 },     // VIP balcony
    { x0: 8.2, x1: 11.4, y: 2.35, d0: -0.1, d1: 1.3 },    // DJ decks
    { x0: -3.6, x1: 3.6, y: 6.3, d0: -2, d1: 6 },         // lighting rig over the dance floor
    { x0: 6.6, x1: 7.8, y: 3.5, d0: 2.5, d1: 4.5, only3d: true },   // speaker stack, left of the booth
    { x0: 11.8, x1: 13, y: 3.5, d0: 2.5, d1: 4.5, only3d: true },   // speaker stack, right of the booth
  ],
  walls3d: [
    { x0: -12.2, x1: -7.8, d0: 0.14, d1: 1.9, top: 1.1 },  // the bar's body
    { x0: -12.6, x1: -7.4, d0: 3.0, d1: 3.6, top: 3.85 },  // the tall bottle shelf behind it
    { x0: 8.3, x1: 11.3, d0: 0.13, d1: 1.22, top: 2.3 },   // the DJ booth
    { x0: 6.6, x1: 7.8, d0: 2.5, d1: 4.5, top: 3.45 },     // speakers
    { x0: 11.8, x1: 13, d0: 2.5, d1: 4.5, top: 3.45 },
  ],
  roofs: [],
  trampolines: [],
  dance: { x0: -4.5, x1: 4.5, d0: -2.6, d1: 4.5, period: 20 * FPS, warn: 3 * FPS, first: 15 * FPS, launchV: 21 },
  npcs: [
    { x: 10.75, y: 1.5, d: 1.75, turn: -0.2, r: 0.36, h: 1.95 },  // the DJ, on a low step behind the decks
    { x: -2.8, y: 0, d: 5.6, turn: 0.25, r: 0.34, h: 1.85 },       // dancers at the back
    { x: 0.5, y: 0, d: 6.2, turn: -0.1, r: 0.34, h: 1.85 },
    { x: 3.2, y: 0, d: 5.5, turn: -0.3, r: 0.34, h: 1.85 },
  ],
  depth: { front: -3, back: 8.7 },
  blast: { left: -21, right: 21, bottom: -12, top: 17 },
  spawns: [-8, 8.8, -3, 3, 0],
  respawn: { x: 0, y: 9 },
  surface: (x, y) => (y > 0.5 ? 'wood' : 'stone'),
};

// The Snowy Park: a bandstand on the left bank, a frozen pond in the middle under the old oak's
// long branch, and the hot chocolate kiosk on the right bank. Gusts of wind blow across now and then.
const SNOW: StageDef = {
  id: 'snow',
  name: 'Snowy Park',
  ready: true,
  colour: '#8fd3ff',
  grounds: [
    { x0: -13, x1: -5.5, y: 0.25 },  // left bank
    { x0: -5.5, x1: 5.5, y: 0 },     // round the pond, and the ice itself
    { x0: 5.5, x1: 13, y: 0.25 },    // right bank
  ],
  platforms: [
    { x0: -12.2, x1: -6.8, y: 0.95, d0: -0.05, d1: 5.6 },  // bandstand floor
    { x0: -12.6, x1: -6.4, y: 4.6, d0: -0.2, d1: 5.8 },    // bandstand roof
    { x0: -2.9, x1: 2.9, y: 5.85, d0: -0.1, d1: 0.8 },     // the oak's long branch over the pond
    { x0: 7.8, x1: 10.6, y: 1.37, d0: -0.05, d1: 0.65 },   // kiosk counter
    { x0: 6.8, x1: 11.6, y: 3.3, d0: -0.05, d1: 3.65 },    // kiosk roof
  ],
  walls3d: [
    { x0: -12.2, x1: -6.8, d0: 0.05, d1: 5.55, top: 0.9 }, // bandstand's brick base
    { x0: -0.3, x1: 1.1, d0: 3.4, d1: 4.8, top: 12 },     // the oak's trunk
    { x0: 7.0, x1: 11.4, d0: 0.45, d1: 3.4, top: 3.25 },   // kiosk
    { x0: 5.5, x1: 6.4, d0: 1.85, d1: 2.75, top: 2.1 },    // snowman
    // out on the street, through the park gates
    { x0: 4.02, x1: 4.58, d0: 9.62, d1: 10.18, top: 1.45 },  // post box
    { x0: -7.8, x1: -7.2, d0: 10.0, d1: 10.6, top: 12 },     // street trees
    { x0: 6.7, x1: 7.3, d0: 10.0, d1: 10.6, top: 12 },
    { x0: -3.62, x1: -3.38, d0: 15.73, d1: 15.97, top: 5 },  // street lamps
    { x0: 10.38, x1: 10.62, d0: 15.73, d1: 15.97, top: 5 },
  ],
  roofs: [],
  trampolines: [],
  npcs: [],
  ice: { x0: -4.5, x1: 4.5, d0: -3, d1: 4.6 },
  street: { gx0: -1.55, gx1: 1.55, d1: 16.3, x0: -12.8, x1: 12.8, road: [11.4, 15.0], roadY: -0.12 },
  wind: { period: 24 * FPS, warn: Math.round(2.5 * FPS), dur: Math.round(4.5 * FPS), first: 20 * FPS, push: 2.4 },
  depth: { front: -3, back: 8.7 },
  blast: { left: -21, right: 21, bottom: -12, top: 17 },
  spawns: [-8, 8.8, -3, 3, 0],
  respawn: { x: 0, y: 9 },
  surface: (x, y) => (y > 3.2 ? 'snow' : y > 0.6 ? 'wood' : Math.abs(x) < 4.5 ? 'ice' : 'snow'),
};

// The Sleepover: a living room late at night. The sofa on the left with the landing above it,
// a blanket fort in the middle whose sheet you can bounce on, the TV and a bookcase you can climb on
// the right, and a big lampshade hanging at the top. Every so often Mum shouts lights out.
const LIVING: StageDef = {
  id: 'living',
  name: 'Sleepover',
  ready: true,
  colour: '#ff9f43',
  grounds: [{ x0: -13, x1: 13, y: 0 }],
  platforms: [
    { x0: -12.0, x1: -7.0, y: 0.95, d0: -0.62, d1: 1.4 },    // sofa seat
    { x0: -12.4, x1: -11.98, y: 1.25, d0: -0.6, d1: 2.05 },  // sofa arms
    { x0: -7.02, x1: -6.6, y: 1.25, d0: -0.6, d1: 2.05 },
    { x0: -12.4, x1: -6.6, y: 1.8, d0: 1.0, d1: 2.2 },       // top of the sofa back
    { x0: -13, x1: -9.4, y: 4.4, d0: -0.45, d1: 2.9 },       // the landing at the top of the stairs
    { x0: 5.2, x1: 9.8, y: 0.75, d0: -0.05, d1: 1.15 },      // TV cabinet
    { x0: 5.6, x1: 9.4, y: 3.05, d0: -0.05, d1: 0.62 },      // top of the TV
    { x0: 10.52, x1: 12.88, y: 1.72, d0: -0.2, d1: 1.0 },    // bookcase shelves
    { x0: 10.52, x1: 12.88, y: 3.37, d0: -0.2, d1: 1.0 },
    { x0: 10.4, x1: 13, y: 5.0, d0: -0.2, d1: 1.0 },         // top of the bookcase
    { x0: -1.2, x1: 2.0, y: 6.58, d0: -1.3, d1: 1.9 },       // the hanging lampshade
  ],
  walls3d: [
    { x0: -11.98, x1: -7.02, d0: -0.62, d1: 1.4, top: 0.93 }, // sofa seat cushions
    { x0: -12.4, x1: -11.98, d0: -0.6, d1: 2.05, top: 1.23 }, // sofa arms
    { x0: -7.02, x1: -6.6, d0: -0.6, d1: 2.05, top: 1.23 },
    { x0: -12.4, x1: -6.6, d0: 1.0, d1: 2.2, top: 1.78 },    // sofa back and its cushions
    { x0: -13, x1: -10.4, d0: 2.9, d1: 8.5 },                // the stairs: their top follows the slope below
    { x0: -6.15, x1: -5.75, d0: 1.4, d1: 1.8, top: 3.6 },    // floor lamp
    { x0: -3.8, x1: 3.8, d0: 2.35, d1: 2.45, top: 2.75 },    // back of the blanket fort
    { x0: 5.2, x1: 9.8, d0: 0.0, d1: 1.15, top: 0.72 },      // TV cabinet
    { x0: 5.6, x1: 9.4, d0: 0.4, d1: 0.62, top: 3.0 },       // TV
    { x0: 10.4, x1: 13, d0: 0.45, d1: 1.05, top: 4.95 },     // books at the back of the bookcase
  ],
  // the stairs as a slope in 3D: up from the back wall to the landing
  roofs: [{ x0: -13, x1: -10.4, d0: 2.9, d1: 8.5, ridgeX: 2.9, top: 4.4, slope: 0.74, along: 'd' }],
  trampolines: [{ x: 0, d: 1.05, r: 3.0, top: 2.56 }],      // the sheet over the fort
  npcs: [],
  lights: { period: 28 * FPS, warn: Math.round(1.5 * FPS), dur: 7 * FPS, first: 22 * FPS },
  depth: { front: -3, back: 8.5 },
  blast: { left: -21, right: 21, bottom: -12, top: 17 },
  spawns: [-9.5, 7.5, -4.6, 4.6, 11.7],
  respawn: { x: -4.8, y: 8.5 },
  surface: (x, y) => (y > 0.5 && y < 2 && x < -6.5 ? 'grass' : y < 0.1 && Math.abs(x - 0.2) < 3.8 ? 'grass' : 'wood'),
};

export const STAGES: Record<ArenaId, StageDef> = { garden: GARDEN, club: CLUB, snow: SNOW, living: LIVING };
export const ARENA_IDS = Object.keys(STAGES) as ArenaId[];
/** Arenas players can pick right now. */
export const readyArenas = () => ARENA_IDS.filter(id => STAGES[id].ready);

export let STAGE: StageDef = GARDEN;

export function setStage(id: ArenaId) { STAGE = STAGES[id] ?? GARDEN; }

/** Turns "random" into a real arena, from the ones that are ready. */
export function pickArena(choice: string): ArenaId {
  const ready = readyArenas();
  if ((ARENA_IDS as string[]).includes(choice) && STAGES[choice as ArenaId].ready) return choice as ArenaId;
  return ready[Math.floor(Math.random() * ready.length)] ?? 'garden';
}

export function groundAt(x: number): number | null {
  for (const g of STAGE.grounds) if (x >= g.x0 && x <= g.x1) return g.y;
  return null;
}

/** Height of a roof at a point, or null if the point is not over one. */
export function roofAt(x: number, d: number): number | null {
  for (const r of STAGE.roofs) if (x >= r.x0 && x <= r.x1 && d >= r.d0 && d <= r.d1) return r.top - r.slope * Math.abs((r.along === 'd' ? d : x) - r.ridgeX);
  return null;
}

/**
 * Where the wind is up to. strength ramps 0 to 1 while a gust blows, dir is which way it blows,
 * until counts frames to the next gust and building is the warning before it.
 */
export function windTiming(frame: number): { until: number; building: boolean; strength: number; dir: number } | null {
  const w = STAGE.wind; if (!w) return null;
  const t = frame - w.first;
  if (t < 0) return { until: -t, building: -t <= w.warn, strength: 0, dir: 1 };
  const cycle = Math.floor(t / w.period), ph = t % w.period;
  const blowing = ph < w.dur;
  const strength = blowing ? Math.min(1, ph / 30, (w.dur - ph) / 45) : 0;
  const until = ph === 0 ? 0 : w.period - ph;
  const dir = blowing ? (cycle % 2 ? -1 : 1) : ((cycle + 1) % 2 ? -1 : 1);
  return { until, building: !blowing && until <= w.warn, strength, dir };
}

/** Is this depth out past the back railings, on the street? */
export function onStreet(d: number): boolean { return !!STAGE.street && d > STAGE.depth.back + 0.3; }
/** Ground height out on the street: the pavements are level, the road sits a little lower. */
export function streetGround(d: number): number {
  const s = STAGE.street!; return d > s.road[0] && d < s.road[1] ? s.roadY : 0;
}

/**
 * Where lights out is up to. dark ramps 0 to 1 while the room is dark, warn is the second or so
 * before when Mum shouts, until counts frames to the next time the lights go off.
 */
export function lightsTiming(frame: number): { until: number; warn: boolean; dark: number } | null {
  const l = STAGE.lights; if (!l) return null;
  const t = frame - l.first;
  if (t < 0) return { until: -t, warn: -t <= l.warn, dark: 0 };
  const ph = t % l.period;
  const off = ph < l.dur;
  const until = ph === 0 ? 0 : l.period - ph;
  return { until, warn: !off && until <= l.warn, dark: off ? Math.min(1, ph / 6, (l.dur - ph) / 20) : 0 };
}

/** Is this spot on the ice? */
export function onIce(x: number, y: number, d: number, in3d: boolean): boolean {
  const i = STAGE.ice; if (!i) return false;
  return y < 0.05 && x > i.x0 && x < i.x1 && (!in3d || (d > i.d0 && d < i.d1));
}

/** Where a dance floor's beat drop is up to: frames until the next drop, given the match frame. */
export function danceTiming(frame: number): { until: number; building: boolean } | null {
  const d = STAGE.dance; if (!d) return null;
  const t = frame - d.first;
  const until = t < 0 ? -t : (d.period - (t % d.period)) % d.period;
  return { until, building: until > 0 && until <= d.warn };
}
