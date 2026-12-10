// Characters, stats and moves. Frames are game frames at 60 per second.

export type CharId = 'sam' | 'ben' | 'dixon' | 'praneel' | 'devan';
export const CHAR_IDS: CharId[] = ['sam', 'ben', 'dixon', 'praneel', 'devan'];

export interface Stats { weight: number; speed: number; air: number; power: number; range: number }

export interface Hit {
  start: number; end: number;      // active frames
  x: number; y: number;            // hitbox centre, x is forward from the character
  w: number; h: number;            // hitbox size
  dmg: number; base: number; growth: number;
  angle: number;                   // launch angle in degrees, 0 is forward, 90 is straight up
  stun?: number;                   // extra freeze on the victim in frames
}

export interface Move {
  anim: string;
  frames: number;
  hits: Hit[];
  dash?: { from: number; to: number; speed: number };  // push forward while active
  light?: boolean;
}

export interface CharDef {
  id: CharId;
  name: string;
  prefix: string;
  stats: Stats;
  height: number;
  width: number;
  jumps: number;
  light1: Move; light2: Move; heavy: Move;
  specialCooldown: number;
  dodgeFrames: number;
  colour: string;
}

const L = (anim: string, frames: number, hit: Partial<Hit> & { start: number; end: number }): Move => ({
  anim, frames, light: true,
  hits: [{ x: 0.7, y: 1.1, w: 0.8, h: 0.6, dmg: 5, base: 3, growth: 0.25, angle: 25, ...hit }],
});

export const CHARS: Record<CharId, CharDef> = {
  sam: {
    id: 'sam', name: 'Sam', prefix: 'Sam_', colour: '#ff6b3d',
    stats: { weight: 5, speed: 5, air: 5, power: 5, range: 5 },
    height: 1.95, width: 0.8, jumps: 2, specialCooldown: 50, dodgeFrames: 40,
    light1: L('Sam_Jab', 20, { start: 4, end: 9, x: 0.75, dmg: 4 }),
    light2: L('Sam_Cross', 24, { start: 6, end: 12, x: 0.8, dmg: 6, base: 4, angle: 30 }),
    heavy: { anim: 'Sam_Uppercut', frames: 44, hits: [{ start: 14, end: 26, x: 0.55, y: 1.6, w: 0.8, h: 1.2, dmg: 12, base: 6, growth: 0.6, angle: 80 }] },
  },
  ben: {
    id: 'ben', name: 'Ben', prefix: 'Ben_', colour: '#3d7bff',
    stats: { weight: 3, speed: 6, air: 6, power: 4, range: 8 },
    height: 1.95, width: 0.65, jumps: 2, specialCooldown: 80, dodgeFrames: 40,
    light1: L('Ben_Poke', 22, { start: 5, end: 11, x: 1.05, w: 1.3, dmg: 4 }),
    light2: L('Ben_Slap', 26, { start: 7, end: 14, x: 0.85, w: 1.0, dmg: 5, angle: 35 }),
    heavy: { anim: 'Ben_BatSwing', frames: 50, hits: [{ start: 20, end: 30, x: 1.2, y: 1.0, w: 1.6, h: 1.0, dmg: 12, base: 7, growth: 0.6, angle: 35 }] },
  },
  dixon: {
    id: 'dixon', name: 'Dixon', prefix: 'Dixon_', colour: '#ffb020',
    stats: { weight: 2, speed: 9, air: 8, power: 3, range: 3 },
    height: 1.75, width: 0.85, jumps: 3, specialCooldown: 110, dodgeFrames: 50,
    light1: L('Dixon_Knee', 16, { start: 3, end: 8, x: 0.55, y: 0.6, dmg: 4 }),
    light2: L('Dixon_Kick', 22, { start: 6, end: 12, x: 0.7, y: 0.6, dmg: 5, angle: 30 }),
    heavy: { anim: 'Dixon_GuitarSwing', frames: 46, hits: [{ start: 20, end: 30, x: 0.95, y: 0.8, w: 1.3, h: 1.4, dmg: 11, base: 6, growth: 0.55, angle: 45 }] },
  },
  praneel: {
    id: 'praneel', name: 'Praneel', prefix: 'Praneel_', colour: '#a463ff',
    stats: { weight: 5, speed: 8, air: 7, power: 6, range: 6 },
    height: 1.85, width: 0.7, jumps: 2, specialCooldown: 45, dodgeFrames: 40,
    light1: L('Praneel_Swipe', 18, { start: 4, end: 9, x: 0.75, y: 0.8, dmg: 5 }),
    light2: L('Praneel_Shove', 22, { start: 7, end: 13, x: 0.8, dmg: 6, base: 4.5, angle: 20 }),
    heavy: { anim: 'Praneel_ThousandCuts', frames: 70, dash: { from: 14, to: 20, speed: 16 },
      hits: [{ start: 14, end: 22, x: 0.3, y: 0.9, w: 1.4, h: 1.4, dmg: 0, base: 0, growth: 0, angle: 0 }] },
  },
  devan: {
    id: 'devan', name: 'Devan', prefix: 'Devan_', colour: '#2fbf71',
    stats: { weight: 10, speed: 2, air: 2, power: 9, range: 5 },
    height: 2.0, width: 1.2, jumps: 2, specialCooldown: 1200, dodgeFrames: 45,
    light1: L('Devan_BellyBump', 26, { start: 8, end: 14, x: 0.8, y: 0.8, w: 0.9, h: 0.9, dmg: 6, base: 4 }),
    light2: L('Devan_Slap', 26, { start: 9, end: 15, x: 0.9, y: 1.2, w: 1.0, dmg: 6, base: 4, angle: 30 }),
    heavy: { anim: 'Devan_RollingThunder', frames: 56, dash: { from: 12, to: 42, speed: 7 },
      hits: [{ start: 12, end: 44, x: 0.4, y: 0.6, w: 1.4, h: 1.2, dmg: 13, base: 7, growth: 0.6, angle: 40 }] },
  },
};

export const statScale = {
  run: (s: Stats) => 5 + 0.55 * s.speed,
  air: (s: Stats) => 0.6 + 0.06 * s.air,
  power: (s: Stats) => 0.75 + 0.06 * s.power,
  weight: (s: Stats) => 0.7 + 0.06 * s.weight,
  attackSpeed: (s: Stats) => 0.85 + 0.03 * s.speed,
  range: (s: Stats) => 0.8 + 0.04 * s.range,
};

// Animation names every character has
export const COMMON = ['Idle', 'Run', 'Jump', 'Fall', 'Land', 'Hit', 'Launch', 'Tumble', 'Stunned'] as const;

export const DODGE_ANIM: Record<CharId, string> = {
  sam: 'Sam_Dive', ben: 'Ben_PaperThin', dixon: 'Dixon_Cloud', praneel: 'Praneel_Vanish', devan: 'Devan_BellyBounce',
};
