import { engine as E, mtof } from './engine';

// Every sound effect in the game. Each one is a short recipe of tones and filtered noise.
// x is the position on the stage, used to pan the sound left or right.

interface Ctx { t: number; pan: number; p: number; v: number }
type Recipe = (c: Ctx) => void;

const R: Record<string, Recipe> = {
  // ---------------- menus
  hover: ({ t, v }) => E.osc({ t, f: 1250, dur: 0.05, vol: 0.035 * v }),
  click: ({ t, v }) => { E.osc({ t, type: 'triangle', f: 660, f2: 990, dur: 0.08, vol: 0.16 * v }); E.osc({ t, f: 1320, dur: 0.06, vol: 0.05 * v }); },
  back: ({ t, v }) => E.osc({ t, type: 'triangle', f: 660, f2: 420, dur: 0.1, vol: 0.14 * v }),
  join: ({ t, v }) => { E.osc({ t, type: 'triangle', f: mtof(79), dur: 0.16, vol: 0.16 * v }); E.osc({ t: t + 0.09, type: 'triangle', f: mtof(86), dur: 0.22, vol: 0.16 * v }); },
  leave: ({ t, v }) => { E.osc({ t, type: 'triangle', f: mtof(74), dur: 0.16, vol: 0.14 * v }); E.osc({ t: t + 0.09, type: 'triangle', f: mtof(67), dur: 0.22, vol: 0.14 * v }); },
  pick: ({ t, v, p }) => { E.osc({ t, type: 'square', f: 520 * p, f2: 780 * p, dur: 0.07, vol: 0.06 * v, lp: 2400 }); E.osc({ t: t + 0.05, type: 'triangle', f: 1040 * p, dur: 0.12, vol: 0.1 * v }); },
  start: ({ t, v }) => {
    [72, 76, 79, 84].forEach((m, i) => E.osc({ t: t + i * 0.08, type: 'square', f: mtof(m), dur: i === 3 ? 0.7 : 0.12, vol: 0.09 * v, lp: 3200, verb: 0.3 }));
    [60, 64, 67].forEach(m => E.osc({ t: t + 0.24, type: 'sawtooth', f: mtof(m), dur: 0.8, vol: 0.05 * v, lp: 1800, a: 0.02, verb: 0.3 }));
    E.noise({ t: t + 0.24, type: 'highpass', f: 6000, dur: 0.9, vol: 0.12 * v, verb: 0.3 });
    E.osc({ t: t + 0.24, f: 120, f2: 45, dur: 0.3, vol: 0.5 * v });
  },
  tick: ({ t, v }) => E.osc({ t, f: 1000, dur: 0.06, vol: 0.12 * v, verb: 0.1 }),
  gong: ({ t, v }) => {
    [[98, 0.3], [196 * 1.41, 0.12], [294 * 1.73, 0.08], [392 * 2.1, 0.05]].forEach(([f, vol]) => E.osc({ t, f, dur: 3, vol: vol * v, verb: 0.6 }));
    E.noise({ t, type: 'lowpass', f: 400, dur: 1.4, vol: 0.2 * v, a: 0.3 });
  },
  win: ({ t, v }) => {
    const seq: [number, number, number][] = [[0, 72, 0.12], [0.13, 72, 0.12], [0.26, 72, 0.12], [0.4, 76, 0.4], [0.82, 74, 0.12], [0.96, 76, 0.12], [1.1, 79, 0.9]];
    for (const [d, m, len] of seq) {
      E.osc({ t: t + d, type: 'square', f: mtof(m), dur: len, vol: 0.09 * v, lp: 3000, verb: 0.35, hold: len * 0.6 });
      E.osc({ t: t + d, type: 'sawtooth', f: mtof(m - 12), dur: len, vol: 0.04 * v, lp: 1500, hold: len * 0.6 });
    }
    [60, 64, 67, 72].forEach(m => E.osc({ t: t + 1.1, type: 'triangle', f: mtof(m), dur: 1.4, vol: 0.06 * v, a: 0.05, verb: 0.4 }));
    for (let i = 0; i < 8; i++) E.noise({ t: t + 0.82 + i * 0.035, type: 'bandpass', f: 1800, dur: 0.05, vol: 0.06 * v });
    E.noise({ t: t + 1.1, type: 'highpass', f: 6000, dur: 1.4, vol: 0.12 * v, verb: 0.4 });
  },
  ready: ({ t, v }) => [81, 85, 88, 93].forEach((m, i) => E.osc({ t: t + i * 0.05, f: mtof(m), dur: 0.35, vol: 0.07 * v, verb: 0.5 })),

  // ---------------- moving around
  jump: ({ t, pan, p, v }) => { E.noise({ t, pan, f: 600 * p, f2: 1800 * p, q: 1.2, dur: 0.18, vol: 0.2 * v }); E.osc({ t, pan, f: 300 * p, f2: 620 * p, dur: 0.1, vol: 0.06 * v }); },
  jump2: ({ t, pan, p, v }) => { E.noise({ t, pan, f: 900 * p, f2: 2600 * p, q: 1.4, dur: 0.16, vol: 0.18 * v }); E.osc({ t, pan, f: 460 * p, f2: 920 * p, dur: 0.1, vol: 0.06 * v }); },
  swim: ({ t, pan, v }) => {
    E.noise({ t, pan, type: 'lowpass', f: 3500, f2: 700, dur: 0.35, vol: 0.28 * v });
    for (let i = 0; i < 4; i++) E.osc({ t: t + 0.05 + i * 0.05, pan, f: 500 + Math.random() * 500, f2: 900 + Math.random() * 400, dur: 0.05, vol: 0.05 * v });
  },
  land: ({ t, pan, v }) => { E.osc({ t, pan, f: 130, f2: 55, dur: 0.12, vol: 0.3 * v }); E.noise({ t, pan, type: 'lowpass', f: 800, dur: 0.08, vol: 0.18 * v }); },
  landBig: ({ t, pan, v }) => { E.osc({ t, pan, f: 95, f2: 35, dur: 0.25, vol: 0.55 * v }); E.noise({ t, pan, type: 'lowpass', f: 1200, f2: 300, dur: 0.18, vol: 0.35 * v }); },
  stepStone: ({ t, pan, p, v }) => { E.noise({ t, pan, f: 2600 * p, q: 2, dur: 0.03, vol: 0.05 * v }); E.osc({ t, pan, f: 240 * p, dur: 0.03, vol: 0.03 * v }); },
  stepGrass: ({ t, pan, p, v }) => E.noise({ t, pan, type: 'lowpass', f: 1400 * p, f2: 400, dur: 0.07, vol: 0.07 * v }),
  stepWood: ({ t, pan, p, v }) => { E.osc({ t, pan, f: 190 * p, f2: 140 * p, dur: 0.06, vol: 0.08 * v }); E.noise({ t, pan, f: 900 * p, q: 2, dur: 0.03, vol: 0.04 * v }); },
  // Mum calling from the hall: "Lights out!"
  mumShout: ({ t, v }) => {
    E.voice({ t, dur: 0.34, vol: 0.26 * v, a: 0.02, drive: 1.5, breath: 0.1, verb: 0.45,
      pitch: [[0, 250], [0.12, 300], [0.34, 285]], formants: [[760, 8, 1], [1250, 9, 0.6], [2650, 11, 0.22]] });
    E.noise({ t: t + 0.3, type: 'highpass', f: 5200, dur: 0.07, vol: 0.06 * v });
    E.voice({ t: t + 0.44, dur: 0.5, vol: 0.28 * v, a: 0.02, drive: 1.5, breath: 0.1, verb: 0.45,
      pitch: [[0, 330], [0.15, 320], [0.5, 230]], formants: [[640, 8, 1], [980, 9, 0.6], [2450, 11, 0.2]] });
  },
  // the light switch going click
  switchClick: ({ t, v }) => { E.noise({ t, type: 'highpass', f: 2500, dur: 0.025, vol: 0.2 * v }); E.osc({ t, type: 'square', f: 1800, f2: 900, dur: 0.02, vol: 0.06 * v }); E.osc({ t: t + 0.03, type: 'triangle', f: 220, dur: 0.05, vol: 0.08 * v }); },
  levelUp: ({ t, v }) => {
    // a bright rising arpeggio with a sparkle on top
    [72, 76, 79, 84, 88].forEach((m, i) => { E.osc({ t: t + i * 0.07, type: 'square', f: mtof(m), dur: 0.22, vol: 0.06 * v, lp: 3500, verb: 0.3 }); E.osc({ t: t + i * 0.07, f: mtof(m + 12), dur: 0.3, vol: 0.03 * v }); });
    E.noise({ t: t + 0.32, type: 'highpass', f: 6000, dur: 0.5, vol: 0.05 * v, verb: 0.5 });
  },
  // snow crunches, ice gives a light skittery tick
  stepSnow: ({ t, pan, p, v }) => { E.noise({ t, pan, f: 1100 * p, q: 1.2, dur: 0.09, vol: 0.075 * v, trem: [60, 0.7] }); E.noise({ t: t + 0.02, pan, type: 'lowpass', f: 700 * p, dur: 0.06, vol: 0.05 * v }); },
  stepIce: ({ t, pan, p, v }) => { E.noise({ t, pan, type: 'highpass', f: 4200 * p, dur: 0.05, vol: 0.04 * v }); E.osc({ t, pan, type: 'triangle', f: 1300 * p, f2: 1100 * p, dur: 0.03, vol: 0.02 * v }); },
  // the wind picking up before a gust, then the gust itself
  gustWarn: ({ t, v }) => {
    E.noise({ t, f: 400, f2: 1600, q: 3, dur: 2.6, vol: 0.12 * v, a: 2.0, verb: 0.3 });
    E.osc({ t, f: 700, f2: 1500, dur: 2.6, vol: 0.025 * v, a: 2.2, vib: [5, 40] });
  },
  gust: ({ t, v, pan }) => {
    E.noise({ t, pan, f: 900, f2: 350, q: 0.8, dur: 4.6, vol: 0.26 * v, a: 0.25, trem: [3, 0.35], verb: 0.25 });
    E.noise({ t, pan, type: 'highpass', f: 2500, dur: 4.4, vol: 0.06 * v, a: 0.4, trem: [7, 0.5] });
    E.osc({ t, f: 520, f2: 380, dur: 4.4, vol: 0.022 * v, a: 0.5, vib: [4, 60] });
  },
  bounce: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 140, f2: 520, slide: 0.28, dur: 0.4, vol: 0.32 * v, vib: [22, 30] });
    E.osc({ t, pan, type: 'triangle', f: 280, f2: 1000, slide: 0.25, dur: 0.3, vol: 0.08 * v });
    E.noise({ t, pan, type: 'lowpass', f: 600, dur: 0.06, vol: 0.2 * v });
  },
  bounceSoft: ({ t, pan, v }) => E.osc({ t, pan, f: 200, f2: 380, slide: 0.12, dur: 0.18, vol: 0.18 * v, vib: [25, 20] }),
  bellyBoing: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 85, f2: 260, slide: 0.3, dur: 0.45, vol: 0.45 * v, vib: [16, 18] });
    E.osc({ t, pan, f: 110, f2: 50, dur: 0.12, vol: 0.4 * v });
  },

  // ---------------- swings
  swingLight: ({ t, pan, p, v }) => E.noise({ t, pan, f: 1300 * p, f2: 3200 * p, q: 1.6, dur: 0.09, vol: 0.2 * v }),
  swingHeavy: ({ t, pan, p, v }) => { E.noise({ t, pan, f: 480 * p, f2: 1700 * p, q: 1.3, dur: 0.24, vol: 0.3 * v }); E.osc({ t, pan, f: 130 * p, f2: 80, dur: 0.15, vol: 0.07 * v }); },
  guitarSwing: ({ t, pan, v }) => {
    R.swingHeavy({ t, pan, p: 0.9, v });
    [40, 47, 52].forEach((m, i) => E.osc({ t: t + 0.02 + i * 0.025, pan, type: 'sawtooth', f: mtof(m), dur: 0.6, vol: 0.06 * v, drive: 3, lp: 3000 }));
  },
  thousandCuts: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 2400, dur: 0.4, vol: 0.06 * v, verb: 0.3 }); E.osc({ t, pan, f: 3610, dur: 0.3, vol: 0.04 * v });
    for (let i = 0; i < 7; i++) E.noise({ t: t + 0.25 + i * 0.06, pan: pan + (i % 2 ? 0.2 : -0.2), f: 2500 + i * 200, f2: 5000, q: 2, dur: 0.06, vol: 0.13 * v });
    E.osc({ t: t + 0.75, pan, f: 1800, dur: 0.12, vol: 0.08 * v }); E.osc({ t: t + 0.78, pan, f: 2700, dur: 0.15, vol: 0.06 * v });
  },
  rollingThunder: ({ t, pan, v }) => {
    E.noise({ t, pan, type: 'lowpass', f: 380, dur: 0.75, vol: 0.32 * v, a: 0.06, trem: [14, 0.8] });
    E.osc({ t, pan, f: 55, f2: 70, dur: 0.75, vol: 0.18 * v, a: 0.05 });
  },

  // ---------------- specials
  haymakerCharge: ({ t, pan, v }) => {
    E.osc({ t, pan, type: 'sawtooth', f: 110, f2: 240, dur: 1.5, vol: 0.06 * v, lp: 400, lp2: 2200, a: 0.1 });
    E.noise({ t, pan, f: 300, f2: 2000, dur: 1.5, vol: 0.06 * v, a: 0.3 });
  },
  haymakerRelease: ({ t, pan, v }) => { E.noise({ t, pan, f: 400, f2: 2400, q: 1, dur: 0.3, vol: 0.4 * v }); E.osc({ t, pan, f: 180, f2: 70, dur: 0.2, vol: 0.15 * v }); },
  noodle: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 260, f2: 900, slide: 0.2, dur: 0.4, vol: 0.17 * v, vib: [18, 40] });
    E.osc({ t: t + 0.05, pan, type: 'square', f: 1200, f2: 1500, dur: 0.12, vol: 0.03 * v, vib: [30, 60], lp: 3000 });
    E.osc({ t: t + 0.32, pan, f: 900, f2: 300, dur: 0.25, vol: 0.12 * v, vib: [18, 30] });
  },
  bike: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 2000, dur: 0.5, vol: 0.1 * v, verb: 0.2 }); E.osc({ t, pan, f: 2650, dur: 0.45, vol: 0.06 * v });
    E.osc({ t: t + 0.13, pan, f: 2000, dur: 0.5, vol: 0.08 * v }); E.osc({ t: t + 0.13, pan, f: 2650, dur: 0.45, vol: 0.05 * v });
    for (let i = 0; i < 10; i++) E.noise({ t: t + 0.1 + i * 0.045, pan, f: 3500, q: 3, dur: 0.02, vol: 0.06 * v });
    E.noise({ t: t + 0.1, pan, type: 'lowpass', f: 500, dur: 0.7, vol: 0.12 * v, trem: [20, 0.6] });
  },
  copy: ({ t, pan, v }) => {
    [84, 83, 82, 81].forEach((m, i) => E.osc({ t: t + i * 0.05, pan, type: 'triangle', f: mtof(m), dur: 0.12, vol: 0.07 * v }));
    E.noise({ t, pan, type: 'highpass', f: 3000, f2: 8000, dur: 0.25, vol: 0.05 * v });
  },
  burger: ({ t, pan, v }) => {
    for (const d of [0.05, 0.32, 0.6]) {
      E.noise({ t: t + d, pan, f: 1800, q: 0.8, dur: 0.08, vol: 0.3 * v });
      E.noise({ t: t + d + 0.02, pan, type: 'lowpass', f: 500, dur: 0.06, vol: 0.25 * v });
    }
    E.osc({ t: t + 0.95, pan, f: 320, f2: 150, dur: 0.14, vol: 0.18 * v });
  },
  heal: ({ t, pan, v }) => [76, 81, 88, 93].forEach((m, i) => E.osc({ t: t + i * 0.06, pan, f: mtof(m), dur: 0.4, vol: 0.08 * v, verb: 0.5 })),

  // ---------------- dodges
  dive: ({ t, pan, v }) => { R.swingHeavy({ t, pan, p: 1.2, v: v * 0.7 }); R.swim({ t: t + 0.02, pan, p: 1, v }); E.noise({ t: t + 0.18, pan, type: 'lowpass', f: 1800, f2: 600, dur: 0.4, vol: 0.12 * v, trem: [16, 0.5] }); },
  paper: ({ t, pan, v }) => { E.noise({ t, pan, type: 'highpass', f: 2000, f2: 5500, dur: 0.12, vol: 0.14 * v }); E.noise({ t: t + 0.13, pan, type: 'highpass', f: 5500, f2: 2000, dur: 0.12, vol: 0.12 * v }); },
  vape: ({ t, pan, v }) => { E.noise({ t, pan, type: 'lowpass', f: 900, f2: 280, dur: 0.7, vol: 0.25 * v, a: 0.05 }); E.noise({ t, pan, type: 'highpass', f: 5000, dur: 0.5, vol: 0.04 * v, a: 0.05 }); },
  vanish: ({ t, pan, v }) => { E.osc({ t, pan, f: 1800, f2: 300, dur: 0.15, vol: 0.1 * v }); E.osc({ t: t + 0.1, pan, type: 'triangle', f: 300, f2: 1800, dur: 0.13, vol: 0.08 * v }); },
  grab: ({ t, pan, v }) => { E.noise({ t, pan, type: 'lowpass', f: 1400, dur: 0.06, vol: 0.25 * v }); E.osc({ t, pan, f: 220, f2: 160, dur: 0.06, vol: 0.12 * v }); },
  slide: ({ t, pan, v }) => E.noise({ t, pan, f: 1200, q: 0.8, dur: 1.6, vol: 0.06 * v, a: 0.2, trem: [11, 0.5] }),
  hup: ({ t, pan, v }) => E.osc({ t, pan, f: 170, f2: 120, dur: 0.12, vol: 0.18 * v }),

  // ---------------- hits
  hit: ({ t, pan, p, v }) => {
    E.osc({ t, pan, f: 170 * p, f2: 60, dur: 0.11, vol: 0.5 * v });
    E.noise({ t, pan, f: 2100 * p, q: 0.7, dur: 0.055, vol: 0.38 * v });
  },
  hitHeavy: ({ t, pan, p, v }) => {
    E.osc({ t, pan, f: 125 * p, f2: 40, dur: 0.22, vol: 0.7 * v });
    E.noise({ t, pan, type: 'lowpass', f: 3200, dur: 0.13, vol: 0.5 * v });
    E.noise({ t, pan, type: 'highpass', f: 3500, dur: 0.045, vol: 0.32 * v });
  },
  launch: ({ t, pan, v }) => { R.hitHeavy({ t, pan, p: 0.9, v }); E.osc({ t: t + 0.05, pan, f: 1300, f2: 500, dur: 0.6, vol: 0.05 * v, verb: 0.4 }); E.noise({ t, pan, f: 700, f2: 2500, dur: 0.4, vol: 0.12 * v }); },
  rageHit: ({ t, pan, p, v }) => {
    E.osc({ t, pan, f: 115 * p, f2: 32, slide: 0.3, dur: 0.38, vol: 1.0 * v });
    E.osc({ t, pan, type: 'triangle', f: 190 * p, f2: 60, dur: 0.16, vol: 0.45 * v, drive: 3 });
    E.noise({ t, pan, type: 'lowpass', f: 2600, f2: 500, dur: 0.2, vol: 0.65 * v });
    E.noise({ t, pan, type: 'highpass', f: 3200, dur: 0.05, vol: 0.5 * v });
    E.noise({ t: t + 0.02, pan, type: 'lowpass', f: 320, dur: 0.6, vol: 0.32 * v, verb: 0.45 });
  },
  rageHitHeavy: ({ t, pan, p, v }) => {
    R.rageHit({ t, pan, p: p * 0.85, v: v * 1.1 });
    E.osc({ t, pan, f: 70, f2: 25, dur: 0.7, vol: 0.6 * v });
    E.noise({ t: t + 0.03, pan, f: 600, f2: 2600, q: 0.8, dur: 0.35, vol: 0.18 * v });
  },
  sizzle: ({ t, pan, v }) => { E.noise({ t, pan, type: 'highpass', f: 5200, dur: 0.08, vol: 0.06 * v }); E.osc({ t, pan, type: 'square', f: 2300, f2: 1500, dur: 0.05, vol: 0.015 * v, lp: 5000 }); },
  beamOn: ({ t, pan, v }) => { E.osc({ t, pan, f: 280, f2: 1250, dur: 0.24, vol: 0.09 * v }); E.noise({ t, pan, f: 800, f2: 5000, q: 1.2, dur: 0.22, vol: 0.08 * v }); },
  beamOff: ({ t, pan, v }) => { E.osc({ t, pan, f: 1100, f2: 180, dur: 0.28, vol: 0.07 * v }); E.noise({ t, pan, type: 'highpass', f: 5000, f2: 1500, dur: 0.2, vol: 0.04 * v }); },
  // the club's build up and drop
  riser: ({ t, v }) => {
    E.noise({ t, f: 300, f2: 7000, q: 1.5, dur: 3, vol: 0.16 * v, a: 2.6 });
    E.osc({ t, type: 'sawtooth', f: 110, f2: 880, dur: 3, vol: 0.05 * v, a: 2.6, lp: 600, lp2: 5000 });
    // a snare roll that speeds up into the drop
    let d = 0;
    for (const [n, gap] of [[4, 0.24], [8, 0.12], [16, 0.06]] as const) for (let i = 0; i < n; i++) {
      E.noise({ t: t + d, f: 1800, q: 0.8, dur: 0.06, vol: (0.05 + d / 3 * 0.12) * v });
      d += gap;
    }
  },
  drop: ({ t, v }) => {
    // the crowd goes up: a roar and a few "woo"s
    E.noise({ t: t + 0.05, f: 1400, q: 0.6, dur: 1.8, vol: 0.16 * v, a: 0.15, trem: [13, 0.5] });
    for (let i = 0; i < 4; i++) {
      const f0 = 260 + i * 70;
      E.voice({ t: t + 0.08 + i * 0.12, dur: 0.7, vol: 0.06 * v, pan: (i - 1.5) * 0.4, verb: 0.4,
        pitch: [[0, f0], [0.35, f0 * 1.9], [0.7, f0 * 1.6]], formants: [[320, 7, 1], [880, 8, 0.5], [2300, 10, 0.2]] });
    }
    E.osc({ t, f: 90, f2: 28, dur: 1.2, vol: 0.9 * v });
    E.osc({ t, f: 150, f2: 45, slide: 0.12, dur: 0.3, vol: 0.6 * v });
    E.noise({ t, type: 'highpass', f: 4500, dur: 1.6, vol: 0.22 * v, verb: 0.5 });
    E.noise({ t, type: 'lowpass', f: 1800, f2: 200, dur: 0.6, vol: 0.4 * v });
  },
  npcOw: ({ t, pan, p, v }) => {
    // a short "ow!" from someone in the crowd; p sets how high their voice is
    const f = 150 * p;
    E.voice({ t, pan, dur: 0.34, vol: 0.22 * v, a: 0.01, drive: 2.5, breath: 0.18, verb: 0.2,
      pitch: [[0, f * 1.45], [0.07, f * 1.75], [0.34, f * 0.95]],
      formants: [[560, 8, 1], [880, 9, 0.6], [2500, 11, 0.2]] });
  },
  floorLaunch: ({ t, pan, v }) => { E.noise({ t, pan, f: 500, f2: 3000, q: 1, dur: 0.35, vol: 0.14 * v }); E.osc({ t, pan, f: 300, f2: 900, dur: 0.25, vol: 0.05 * v }); },
  clank: ({ t, pan, v }) => {
    [1480, 2230, 3010].forEach((f, i) => E.osc({ t, pan, f, dur: 0.35, vol: (0.08 - i * 0.02) * v, verb: 0.2 }));
    E.noise({ t, pan, f: 3000, q: 4, dur: 0.06, vol: 0.2 * v });
  },
  ko: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 85, f2: 28, dur: 0.9, vol: 0.9 * v });
    E.noise({ t, pan, type: 'lowpass', f: 2600, f2: 180, dur: 1.1, vol: 0.7 * v, verb: 0.6 });
    E.noise({ t, pan, type: 'highpass', f: 3000, dur: 0.12, vol: 0.4 * v });
    E.osc({ t: t + 0.2, pan, f: 1900, f2: 2900, dur: 0.25, vol: 0.04 * v, verb: 0.6 });
  },
  respawn: ({ t, pan, v }) => [84, 88, 91, 96].forEach((m, i) => E.osc({ t: t + i * 0.06, pan, f: mtof(m), dur: 0.3, vol: 0.08 * v, verb: 0.45 })),
  dizzy: ({ t, pan, v }) => { for (let i = 0; i < 3; i++) E.osc({ t: t + i * 0.13, pan, f: 2500, f2: 3200, dur: 0.07, vol: 0.035 * v }); },

  // ---------------- ultimates
  ultStart: ({ t, pan, v }) => {
    [57, 64, 69].forEach(m => E.osc({ t, pan, type: 'sawtooth', f: mtof(m), dur: 0.7, vol: 0.06 * v, lp: 300, lp2: 3500, a: 0.02 }));
    E.noise({ t, pan, type: 'highpass', f: 4000, dur: 0.55, vol: 0.14 * v, a: 0.45 });
  },
  // Sam's Rage, 3.5 seconds: button mashing, his game's losing jingle, the throw, the controller
  // smashing into the wall, then a full rage yell and steam
  rage: ({ t, pan, v }) => {
    for (let i = 0; i < 16; i++) R.mash({ t: t + 0.3 + i * 0.058 + Math.random() * 0.03, pan, p: 1, v });
    R.gameOver({ t: t + 1.12, pan, p: 1, v });
    R.swingHeavy({ t: t + 1.62, pan, p: 0.85, v });
    R.smash({ t: t + 1.8, pan: pan + 0.15, p: 1, v });
    R.rageYell({ t: t + 1.9, pan, p: 1, v });
    E.noise({ t: t + 2.15, pan, type: 'highpass', f: 4500, dur: 1.4, vol: 0.13 * v, a: 0.15, trem: [9, 0.4] });
  },
  mash: ({ t, pan, v }) => { E.noise({ t, pan, f: 3200 + Math.random() * 1200, q: 2.5, dur: 0.018, vol: 0.06 * v }); E.osc({ t, pan, type: 'square', f: 900, dur: 0.012, vol: 0.012 * v }); },
  gameOver: ({ t, pan, v }) => {
    // a sad little tune from the TV speaker
    const notes: [number, number, number][] = [[0, 67, 0.2], [0.24, 66, 0.2], [0.48, 65, 0.2], [0.72, 64, 0.75]];
    for (const [d, m, len] of notes) {
      E.osc({ t: t + d, pan: pan - 0.2, type: 'square', f: mtof(m), dur: len, vol: 0.07 * v, lp: 2800, hp: 450, hold: len * 0.7, vib: d > 0.7 ? [6, 9] : undefined });
      E.osc({ t: t + d, pan: pan - 0.2, type: 'square', f: mtof(m - 12), dur: len, vol: 0.035 * v, lp: 1600, hp: 300, hold: len * 0.7 });
    }
    E.noise({ t: t + 0.72, pan: pan - 0.2, f: 900, f2: 200, dur: 0.6, vol: 0.05 * v });
  },
  smash: ({ t, pan, v }) => {
    // plastic cracking against the wall, then the bits clattering down
    E.osc({ t, pan, f: 150, f2: 55, dur: 0.18, vol: 0.55 * v });
    E.noise({ t, pan, type: 'lowpass', f: 1000, dur: 0.12, vol: 0.45 * v });
    E.noise({ t, pan, type: 'highpass', f: 2600, dur: 0.06, vol: 0.55 * v });
    E.osc({ t, pan, type: 'square', f: 1500, f2: 420, dur: 0.05, vol: 0.07 * v, lp: 4000 });
    [0.11, 0.2, 0.27, 0.33, 0.38].forEach((d, i) => {
      E.noise({ t: t + d, pan: pan + (Math.random() - 0.5) * 0.3, f: 2200 + Math.random() * 2200, q: 3, dur: 0.03, vol: (0.22 - i * 0.035) * v });
      E.osc({ t: t + d, pan, type: 'triangle', f: 700 + Math.random() * 900, dur: 0.03, vol: (0.06 - i * 0.01) * v });
    });
  },
  rageYell: ({ t, pan, v }) => {
    // "AAARGH": a strained voice with an "ah" vowel, rising then cracking down
    E.voice({ t, pan, dur: 1.45, vol: 0.42 * v, a: 0.05, drive: 5, breath: 0.25, vib: [7, 9], verb: 0.25,
      pitch: [[0, 150], [0.12, 245], [0.7, 265], [1.1, 230], [1.45, 120]],
      formants: [[760, 9, 1], [1150, 10, 0.75], [2500, 12, 0.35], [3400, 12, 0.15]] });
    E.voice({ t: t + 0.02, pan, dur: 1.4, vol: 0.2 * v, drive: 3, vib: [26, 6],
      pitch: [[0, 75], [0.15, 120], [1.1, 112], [1.4, 60]],
      formants: [[500, 6, 1], [900, 7, 0.6]] });
    E.osc({ t: t + 0.05, pan, type: 'sawtooth', f: 70, f2: 52, dur: 1.4, vol: 0.12 * v, drive: 4, lp: 900, vib: [28, 7], a: 0.08 });
  },
  rageEnd: ({ t, pan, v }) => { E.osc({ t, pan, type: 'sawtooth', f: 300, f2: 80, dur: 0.8, vol: 0.09 * v, lp: 1200 }); E.noise({ t, pan, type: 'lowpass', f: 1200, f2: 300, dur: 0.6, vol: 0.12 * v }); },
  mog: ({ t, pan, v }) => {
    for (const d of [0, 0.42]) [38, 45, 50].forEach(m => E.osc({ t: t + d, pan, type: 'sawtooth', f: mtof(m), dur: 0.4, vol: 0.09 * v, lp: 1300, hold: 0.15, verb: 0.4 }));
    E.osc({ t: t + 0.42, pan, f: 2200, f2: 3300, dur: 0.6, vol: 0.04 * v, verb: 0.6 });
  },
  mogEnd: ({ t, pan, v }) => E.osc({ t, pan, f: 600, f2: 150, dur: 0.5, vol: 0.08 * v }),
  laser: ({ t, pan, v }) => { E.osc({ t, pan, type: 'square', f: 2400, f2: 200, dur: 0.18, vol: 0.1 * v, lp: 5000 }); E.osc({ t, pan, type: 'sawtooth', f: 1200, f2: 100, dur: 0.2, vol: 0.05 * v }); },
  love: ({ t, pan, v }) => { [84, 88, 91].forEach((m, i) => E.osc({ t: t + i * 0.07, pan, f: mtof(m), dur: 0.25, vol: 0.07 * v, verb: 0.4 })); E.osc({ t: t + 0.25, pan, f: 600, f2: 1200, dur: 0.15, vol: 0.05 * v, vib: [12, 40] }); },
  riff: ({ t, pan, v }) => {
    E.noise({ t, pan, type: 'highpass', f: 6000, f2: 1500, dur: 0.25, vol: 0.1 * v });
    const riff: [number, number, number][] = [[0.05, 40, 0.13], [0.2, 43, 0.13], [0.35, 45, 0.22], [0.62, 40, 0.13], [0.77, 47, 0.13], [0.92, 45, 0.9]];
    for (const [d, m, len] of riff) {
      for (const k of [0, 7, 12]) E.osc({ t: t + d, pan, type: 'sawtooth', f: mtof(m + k), dur: len + 0.1, vol: 0.07 * v, drive: 6, lp: 3200, hold: len * 0.7, verb: 0.35, detune: k ? 6 : 0 });
    }
    E.osc({ t: t + 0.92, pan, f: 82, dur: 1, vol: 0.2 * v });
    E.noise({ t: t + 0.92, type: 'highpass', f: 5000, dur: 1.2, vol: 0.12 * v, verb: 0.5 });
  },
  theft: ({ t, pan, v }) => {
    [76, 75, 74, 73, 72].forEach((m, i) => E.osc({ t: t + i * 0.08, pan, type: 'triangle', f: mtof(m), dur: 0.1, vol: 0.09 * v }));
    E.noise({ t: t + 0.42, pan, f: 1500, f2: 4500, q: 1.5, dur: 0.15, vol: 0.2 * v });
    E.osc({ t: t + 0.6, pan, f: 2000, dur: 0.3, vol: 0.08 * v, verb: 0.4 }); E.osc({ t: t + 0.68, pan, f: 2660, dur: 0.4, vol: 0.08 * v, verb: 0.4 });
  },
  invis: ({ t, pan, v }) => { E.osc({ t, pan, f: 1500, f2: 3200, dur: 0.45, vol: 0.05 * v, verb: 0.4 }); E.noise({ t, pan, type: 'highpass', f: 6000, dur: 0.4, vol: 0.04 * v }); },
  reveal: ({ t, pan, v }) => E.osc({ t, pan, f: 3200, f2: 1400, dur: 0.3, vol: 0.05 * v }),
  slamRise: ({ t, pan, v }) => {
    E.osc({ t, pan, f: 90, f2: 320, dur: 0.95, vol: 0.16 * v, a: 0.3 });
    E.noise({ t, pan, f: 200, f2: 1600, dur: 0.95, vol: 0.16 * v, a: 0.5 });
  },
  slam: ({ t, pan, v }) => {
    // the biggest sound in the game: a deep boom, a crack, then the ground rumbling
    E.osc({ t, pan, f: 62, f2: 24, dur: 2.2, vol: 1.0 * v });
    E.osc({ t, pan, type: 'triangle', f: 120, f2: 35, dur: 0.6, vol: 0.5 * v });
    E.noise({ t, pan, type: 'lowpass', f: 2200, f2: 90, dur: 2.6, vol: 0.85 * v, verb: 0.8 });
    E.noise({ t, pan, type: 'highpass', f: 2500, dur: 0.14, vol: 0.6 * v });
    E.noise({ t: t + 0.05, type: 'lowpass', f: 140, dur: 3.2, vol: 0.55 * v, trem: [9, 0.7], a: 0.1 });
    // the world turning 3D
    E.noise({ t: t + 0.4, f: 250, f2: 3200, q: 0.8, dur: 1.3, vol: 0.18 * v, a: 0.6, verb: 0.5 });
    [33, 40, 45].forEach(m => E.osc({ t: t + 0.4, type: 'sawtooth', f: mtof(m), dur: 2.2, vol: 0.07 * v, lp: 200, lp2: 1600, a: 0.8, verb: 0.5 }));
  },
  flat: ({ t, v }) => E.noise({ t, f: 3000, f2: 250, q: 0.8, dur: 1.0, vol: 0.14 * v, a: 0.3, verb: 0.4 }),
};

export type SfxName = keyof typeof R;

export function sfx(name: string, o: { x?: number; v?: number; p?: number; delay?: number } = {}) {
  if (!E.ctx) return;
  const r = R[name]; if (!r) return;
  const jitter = 1 + (Math.random() - 0.5) * 0.08;
  r({ t: E.now + 0.005 + (o.delay ?? 0), pan: o.x !== undefined ? Math.max(-0.8, Math.min(0.8, o.x / 16)) : 0, p: (o.p ?? 1) * jitter, v: o.v ?? 1 });
}

/** Ben's beam hums while it is held: a smooth chorused tone, a soft sub and a little shimmer. */
export function beamLoop(on: boolean, id: number, x: number) {
  const key = 'beam' + id;
  if (!on) { E.stopLoop(key); return; }
  E.loop(key, (ctx, out) => {
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.8, Math.min(0.8, x / 16));
    pan.connect(out);
    const stops: (() => void)[] = [];
    const osc = (type: OscillatorType, f: number, gain: number, dest: AudioNode, detune = 0) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(dest); o.start(); stops.push(() => o.stop());
      return o;
    };
    // the main hum, gently swept so it feels alive rather than buzzing
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 2.5; lp.connect(pan);
    osc('sawtooth', 220, 0.03, lp, -6); osc('sawtooth', 220, 0.03, lp, 7); osc('sawtooth', 440, 0.015, lp, 3);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 4.5; lg.gain.value = 350;
    lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); stops.push(() => lfo.stop());
    osc('sine', 110, 0.06, pan);
    const sh = osc('sine', 1760, 0.01, pan);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 7; vg.gain.value = 14;
    vib.connect(vg); vg.connect(sh.frequency); vib.start(); stops.push(() => vib.stop());
    // a faint energy hiss
    const n = ctx.createBufferSource(); n.buffer = E.noiseBuf; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 1.4;
    const ng = ctx.createGain(); ng.gain.value = 0.025;
    n.connect(bp); bp.connect(ng); ng.connect(pan); n.start(); stops.push(() => n.stop());
    return () => stops.forEach(f => f());
  });
}
