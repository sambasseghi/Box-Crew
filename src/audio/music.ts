import { engine as E, mtof } from './engine';

// Two original tracks played by a small step sequencer.
// "Sunny Patio" plays in the menus and lobby. "Garden Brawl" plays during matches,
// and gets busier while the arena is 3D or in sudden death.

type Note = [step: number, midi: number, len: number];

interface Song {
  bpm: number; swing: number; bars: number;
  step(bar: number, s: number, t: number, out: GainNode, intensity: number, stepLen: number): void;
}

const CH: Record<string, number[]> = {
  Cmaj7: [48, 52, 55, 59], Am7: [45, 48, 52, 55], Dm7: [50, 53, 57, 60], G7: [43, 47, 50, 53],
  Em7: [40, 43, 47, 50], Fmaj7: [41, 45, 48, 52], G: [43, 47, 50, 55],
  Am: [45, 48, 52], F: [41, 45, 48], E: [40, 44, 47], Em: [40, 43, 47], C: [48, 52, 55],
  Dm: [50, 53, 57], Bb: [46, 50, 53], Gm: [43, 46, 50], A: [45, 49, 52],
};

// ---------------------------------------------------------------- drums
const kick = (t: number, out: AudioNode, v = 1) => E.osc({ t, f: 150, f2: 45, slide: 0.12, dur: 0.22, vol: 0.55 * v, dest: out });
const snare = (t: number, out: AudioNode, v = 1) => { E.noise({ t, f: 1800, q: 0.8, dur: 0.14, vol: 0.28 * v, dest: out }); E.osc({ t, type: 'triangle', f: 190, f2: 160, dur: 0.08, vol: 0.14 * v, dest: out }); };
const hat = (t: number, out: AudioNode, v = 1, open = false) => E.noise({ t, type: 'highpass', f: 7500, dur: open ? 0.09 : 0.035, vol: 0.06 * v, dest: out });
const rim = (t: number, out: AudioNode, v = 1) => { E.noise({ t, f: 1900, q: 3, dur: 0.03, vol: 0.12 * v, dest: out }); E.osc({ t, type: 'triangle', f: 420, dur: 0.03, vol: 0.05 * v, dest: out }); };
const shaker = (t: number, out: AudioNode, v = 1) => E.noise({ t, type: 'highpass', f: 6000, dur: 0.04, vol: 0.035 * v, a: 0.01, dest: out });

// ---------------------------------------------------------------- Sunny Patio
const PATIO_CHORDS = ['Cmaj7', 'Am7', 'Dm7', 'G7', 'Em7', 'Am7', 'Fmaj7', 'G'];
const PATIO_MELODY: Note[][] = [
  [[0, 76, 3], [4, 79, 2], [6, 81, 2], [8, 79, 4], [12, 76, 4]],
  [[0, 72, 6], [6, 74, 2], [8, 76, 8]],
  [[0, 74, 3], [4, 77, 2], [6, 81, 2], [8, 79, 3], [12, 77, 2], [14, 76, 2]],
  [[0, 74, 8], [10, 71, 2], [12, 74, 4]],
  [[0, 71, 3], [4, 76, 2], [6, 79, 2], [8, 83, 4], [12, 81, 4]],
  [[0, 79, 6], [6, 76, 2], [8, 72, 8]],
  [[0, 77, 3], [4, 76, 2], [6, 74, 2], [8, 72, 3], [12, 74, 4]],
  [[0, 74, 6], [8, 79, 2], [10, 77, 2], [12, 74, 4]],
];

const patio: Song = {
  bpm: 92, swing: 0.14, bars: 8,
  step(bar, s, t, out, _i, sl) {
    const pass = Math.floor(bar / 8);
    const b = bar % 8;
    const ch = CH[PATIO_CHORDS[b]];
    // electric piano, a little off the beat
    if (s === 0 || s === 7 || s === 10) {
      const len = s === 10 ? sl * 4 : sl * 6;
      for (const m of ch) {
        E.osc({ t, f: mtof(m + 12), dur: len, vol: 0.045, a: 0.01, dest: out, lp: 2600, pan: -0.15 });
        E.osc({ t, type: 'triangle', f: mtof(m + 12), dur: len * 0.6, vol: 0.02, detune: 7, dest: out, pan: 0.15 });
      }
    }
    // bass
    const root = ch[0] - 12;
    const next = CH[PATIO_CHORDS[(b + 1) % 8]][0] - 12;
    const bassAt: Record<number, number> = { 0: root, 6: root + 7, 8: root + 12, 14: next + (next > root ? -1 : 1) };
    if (bassAt[s] !== undefined) E.osc({ t, type: 'triangle', f: mtof(bassAt[s]), dur: sl * (s === 14 ? 1.8 : 3.5), vol: 0.2, dest: out });
    // soft brushed kit
    if (s === 0 || s === 10) kick(t, out, 0.45);
    if (s === 4 || s === 12) rim(t, out, 0.8);
    if (s % 2 === 0) shaker(t, out, s % 4 === 2 ? 1 : 0.6);
    // the tune comes in every other time round
    if (pass % 2 === 1) for (const [st, m, len] of PATIO_MELODY[b]) if (st === s)
      E.osc({ t, f: mtof(m), dur: sl * len + 0.1, vol: 0.075, a: 0.03, hold: sl * len * 0.5, vib: [5, 4], dest: out, verb: 0.35 });
    // garden birds now and then
    if (s === 9 && Math.random() < 0.18) {
      const pan = Math.random() * 1.4 - 0.7, f = 2800 + Math.random() * 900;
      for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) E.osc({ t: t + k * 0.09, f, f2: f * 1.35, dur: 0.06, vol: 0.02, dest: out, pan, verb: 0.3 });
    }
  },
};

// ---------------------------------------------------------------- Garden Brawl
const BRAWL_A = ['Am', 'Am', 'F', 'G', 'Am', 'Am', 'F', 'E'];
const BRAWL_B = ['F', 'G', 'Em', 'Am', 'F', 'G', 'E', 'E'];
const HOOK: Note[][] = [
  [[0, 69, 2], [2, 72, 2], [4, 76, 3], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 72, 2]],
  [[0, 69, 6], [8, 64, 2], [10, 67, 2], [12, 69, 4]],
  [[0, 72, 2], [2, 74, 2], [4, 77, 3], [8, 76, 2], [10, 74, 2], [12, 72, 4]],
  [[0, 74, 6], [8, 71, 2], [10, 67, 2], [12, 71, 4]],
  [[0, 69, 2], [2, 72, 2], [4, 76, 3], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 72, 2]],
  [[0, 69, 4], [4, 72, 2], [6, 76, 2], [8, 81, 6], [14, 79, 2]],
  [[0, 77, 2], [2, 76, 2], [4, 74, 2], [6, 72, 2], [8, 74, 4], [12, 72, 2], [14, 71, 2]],
  [[0, 68, 4], [4, 71, 2], [6, 74, 2], [8, 76, 8]],
];

const brawl: Song = {
  bpm: 140, swing: 0, bars: 32,
  step(bar, s, t, out, intensity, sl) {
    const sec = Math.floor(bar / 8) % 2; // 0 = verse with the hook, 1 = chorus with arps
    const b = bar % 8;
    const ch = CH[(sec === 0 ? BRAWL_A : BRAWL_B)[b]];
    const hot = intensity > 0;
    // drums
    if (s % 4 === 0) kick(t, out, 1);
    if (hot && s === 14 && b % 2 === 1) kick(t, out, 0.7);
    const fill = b === 7 && s >= 12;
    if (fill) snare(t, out, 0.6 + (s - 12) * 0.12);
    else if (s === 4 || s === 12) snare(t, out, 1);
    if (hot) hat(t, out, s % 2 === 0 ? 1 : 0.55, s % 4 === 2);
    else if (s % 2 === 0) hat(t, out, s % 4 === 2 ? 1 : 0.6, s % 4 === 2);
    if (b === 0 && s === 0 && bar > 0) E.noise({ t, type: 'highpass', f: 5000, dur: 1.2, vol: 0.09, dest: out });
    // driving bass, octave bounce on the off beats
    if (s % 2 === 0) {
      const m = ch[0] - 12 + (s % 4 === 2 ? 12 : 0);
      E.osc({ t, type: 'sawtooth', f: mtof(m), dur: sl * 1.7, vol: 0.13, lp: hot ? 1600 : 750, q: 5, dest: out });
    }
    // chorus arpeggio
    if (sec === 1 || hot) {
      const notes = [...ch.map(m => m + 12), ...ch.map(m => m + 24)];
      const m = notes[s % notes.length];
      E.osc({ t, type: 'square', f: mtof(m), dur: sl * 0.9, vol: 0.028, lp: 2600, dest: out, pan: s % 2 ? 0.35 : -0.35 });
    }
    // power stabs while the arena is 3D or in sudden death
    if (hot && (s === 0 || s === 3 || s === 6 || s === 10)) for (const m of ch)
      E.osc({ t, type: 'sawtooth', f: mtof(m + 12), dur: sl * 1.5, vol: 0.03, lp: 2000, dest: out, detune: 8 });
    // the hook
    if (sec === 0) for (const [st, m, len] of HOOK[b]) if (st === s) {
      E.osc({ t, type: 'square', f: mtof(m), dur: sl * len, vol: 0.05, lp: 3200, hold: sl * len * 0.6, vib: [6, 3], dest: out, verb: 0.2 });
      E.osc({ t, type: 'sawtooth', f: mtof(m), dur: sl * len, vol: 0.025, lp: 2000, detune: 10, hold: sl * len * 0.6, dest: out });
    }
  },
};

// ---------------------------------------------------------------- Night Shift (the Nightclub)
const CLUB_CHORDS = ['Am7', 'Fmaj7', 'Dm7', 'Em7'];
const clap = (t: number, out: AudioNode, v = 1) => {
  for (let i = 0; i < 3; i++) E.noise({ t: t + i * 0.011, f: 1300, q: 0.8, dur: i === 2 ? 0.14 : 0.03, vol: 0.2 * v, dest: out, verb: i === 2 ? 0.25 : 0 });
};
// the lead hook: two bars, played over and over in the second half and after drops
const CLUB_HOOK: Note[] = [[0, 76, 2], [3, 76, 1], [4, 79, 2], [6, 76, 2], [8, 74, 2], [10, 72, 2], [12, 74, 4],
  [16, 76, 2], [19, 76, 1], [20, 81, 2], [22, 79, 2], [24, 76, 4], [28, 74, 2], [30, 72, 2]];
// a short sung "ah", like a chopped up vocal sample
const chop = (t: number, m: number, out: AudioNode, v = 1) => E.voice({ t, dur: 0.2, vol: 0.09 * v, a: 0.01, dest: out, verb: 0.3,
  pitch: [[0, mtof(m)], [0.2, mtof(m) * 0.98]], formants: [[820, 8, 1], [1250, 9, 0.6], [2900, 10, 0.25]], vib: [6, 4] });

const nightShift: Song = {
  bpm: 124, swing: 0, bars: 16,
  step(bar, s, t, out, intensity, sl) {
    const b = bar % 16;
    const ch = CH[CLUB_CHORDS[Math.floor(b / 2) % 4]];
    const hot = intensity > 0 || b >= 8;
    // four on the floor, with a deep sub under each kick
    if (s % 4 === 0) { E.osc({ t, f: 150, f2: 42, slide: 0.11, dur: 0.28, vol: 0.68, dest: out }); E.osc({ t, f: 55, dur: 0.22, vol: 0.25, dest: out }); }
    if (s === 4 || s === 12) clap(t, out);
    // open hats on the off beat, ticking sixteenths and a shaker when it gets going
    if (s % 4 === 2) E.noise({ t, type: 'highpass', f: 7000, dur: 0.12, vol: 0.08, dest: out });
    else if (hot && s % 2 === 1) E.noise({ t, type: 'highpass', f: 9000, dur: 0.025, vol: 0.035, dest: out });
    // rolling off beat bass that answers the kick
    if (s % 4 === 2 || (hot && s % 4 === 3)) {
      const m = ch[0] - 12 + (s === 14 && b % 2 === 1 ? 12 : 0);
      E.osc({ t, type: 'sawtooth', f: mtof(m), dur: sl * 1.4, vol: s % 4 === 3 ? 0.09 : 0.15, lp: hot ? 1300 : 850, q: 7, dest: out });
      E.osc({ t, f: mtof(m - 12), dur: sl * 1.4, vol: 0.13, dest: out });
    }
    // pumping pads: they swell up after each kick, like a sidechain
    if (s % 4 === 0) for (const m of ch)
      E.osc({ t: t + sl * 0.3, type: 'sawtooth', f: mtof(m + 12), dur: sl * 3.4, vol: 0.016, a: sl * 1.6, lp: 1800, detune: m % 2 ? 9 : -9, dest: out, pan: m % 2 ? 0.35 : -0.35 });
    // chord stabs, pushed off the beat
    if (s === 3 || s === 11 || (hot && s === 14)) for (const m of ch)
      E.osc({ t, type: 'sawtooth', f: mtof(m + 12), dur: sl * 1.1, vol: 0.026, lp: 2600, detune: 9, dest: out, verb: 0.3 });
    // the lead hook, a bright detuned saw
    if (hot) for (const [st, m, len] of CLUB_HOOK) if (st === s + (b % 2) * 16) {
      for (const d of [-12, 0, 12]) E.osc({ t, type: 'sawtooth', f: mtof(m), dur: sl * len + 0.05, vol: 0.022, lp: 4200, detune: d, hold: sl * len * 0.6, dest: out, verb: 0.25 });
    }
    // vocal chops on the off beats
    if (hot && (s === 6 || s === 14) && b % 2 === 0) chop(t, ch[2] + 24, out);
    if (!hot && s === 14 && b % 4 === 3) chop(t, ch[0] + 24, out, 0.8);
    // a sweep into every fourth bar
    if (b % 4 === 3 && s === 8) E.noise({ t, f: 600, f2: 6000, q: 1.2, dur: sl * 8, vol: 0.05, a: sl * 7, dest: out });
  },
};

// ---------------------------------------------------------------- Frostbite (the Snowy Park)
const FROST_A = ['Dm', 'Bb', 'C', 'A', 'Dm', 'Bb', 'Gm', 'A'];
const FROST_B = ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'A', 'A'];
const FROST_HOOK: Note[][] = [
  [[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 76, 2], [14, 77, 2]],
  [[0, 74, 4], [4, 70, 2], [6, 74, 2], [8, 77, 6], [14, 74, 2]],
  [[0, 76, 2], [2, 79, 2], [4, 84, 4], [8, 82, 2], [10, 81, 2], [12, 79, 2], [14, 76, 2]],
  [[0, 73, 4], [4, 76, 2], [6, 79, 2], [8, 81, 8]],
  [[0, 74, 2], [2, 77, 2], [4, 81, 4], [8, 79, 2], [10, 77, 2], [12, 76, 2], [14, 77, 2]],
  [[0, 82, 4], [4, 81, 2], [6, 79, 2], [8, 77, 4], [12, 74, 4]],
  [[0, 79, 2], [2, 77, 2], [4, 74, 2], [6, 70, 2], [8, 74, 4], [12, 76, 4]],
  [[0, 73, 2], [2, 76, 2], [4, 81, 4], [8, 85, 8]],
];
// sleigh bells: a bright rattle with a few little metal pings in it
const jingle = (t: number, out: AudioNode, v = 1) => {
  E.noise({ t, type: 'highpass', f: 7000, dur: 0.07, vol: 0.05 * v, trem: [45, 0.8], dest: out });
  for (const f of [2700, 3400, 4300]) E.osc({ t: t + Math.random() * 0.012, f: f * (0.98 + Math.random() * 0.04), dur: 0.05, vol: 0.006 * v, dest: out });
};
// glockenspiel: a pure tone with a quick bright ping on top
const glock = (t: number, m: number, out: AudioNode, v = 1) => {
  E.osc({ t, f: mtof(m), dur: 0.7, vol: 0.055 * v, dest: out, verb: 0.35 });
  E.osc({ t, f: mtof(m) * 4.07, dur: 0.1, vol: 0.012 * v, dest: out });
  E.osc({ t, type: 'triangle', f: mtof(m + 12), dur: 0.22, vol: 0.016 * v, dest: out });
};
const frostbite: Song = {
  bpm: 152, swing: 0, bars: 32,
  step(bar, s, t, out, intensity, sl) {
    const sec = Math.floor(bar / 8) % 4; // verse, chorus, verse, chorus with everything
    const b = bar % 8;
    const chorus = sec % 2 === 1;
    const ch = CH[(chorus ? FROST_B : FROST_A)[b]];
    const hot = intensity > 0 || sec === 3;
    // drums: a bouncy beat, kick doubled up in the chorus
    if (s === 0 || s === 8 || (chorus && s === 10) || (hot && s === 3)) kick(t, out, 1);
    const fill = b === 7 && s >= 12;
    if (fill) snare(t, out, 0.5 + (s - 12) * 0.15);
    else if (s === 4 || s === 12) snare(t, out, 1);
    // sleigh bells on the eighths, louder on the off beats
    if (s % 2 === 0) jingle(t, out, s % 4 === 2 ? 1 : 0.55);
    if (hot && s % 2 === 1) hat(t, out, 0.5);
    if (b === 0 && s === 0 && bar > 0) E.noise({ t, type: 'highpass', f: 5000, dur: 1.4, vol: 0.08, dest: out });
    // plucky bass: root, a bounce up the octave, and the fifth
    if (s === 0 || s === 6 || s === 8 || s === 14 || (hot && s === 11)) {
      const m = ch[0] - 12 + (s === 6 || s === 14 ? 12 : 0) + (s === 11 ? 7 : 0);
      E.osc({ t, type: 'triangle', f: mtof(m), dur: sl * 2.2, vol: 0.2, dest: out });
      E.osc({ t, type: 'sawtooth', f: mtof(m), dur: sl * 1.2, vol: 0.05, lp: 700, dest: out });
    }
    // the glockenspiel hook in the verses
    if (!chorus) for (const [st, m, len] of FROST_HOOK[b]) if (st === s) {
      glock(t, m, out);
      if (hot) E.osc({ t, type: 'square', f: mtof(m - 12), dur: sl * len, vol: 0.025, lp: 2400, hold: sl * len * 0.6, dest: out });
    }
    // chorus: warm string pad, brass stabs and bells running up the chord
    if (chorus) {
      if (s === 0) for (const m of ch) E.osc({ t, type: 'sawtooth', f: mtof(m + 12), dur: sl * 16, vol: 0.014, a: sl * 3, lp: 1500, detune: m % 2 ? 7 : -7, dest: out, pan: m % 2 ? 0.3 : -0.3, verb: 0.3 });
      if (s === 0 || s === 6 || s === 12) for (const m of ch) E.osc({ t, type: 'sawtooth', f: mtof(m + 12), dur: sl * 1.6, vol: 0.03, lp: 2200, detune: 6, dest: out, verb: 0.2 });
      const run = [...ch.map(m => m + 24), ...ch.map(m => m + 36)];
      if (s % 2 === 0) glock(t, run[(s / 2) % run.length], out, 0.7);
    }
    // a soft chime at the end of each section
    if (b === 7 && s === 8) glock(t, ch[0] + 36, out, 0.8);
  },
};

// ---------------------------------------------------------------- Midnight Feast (the Sleepover)
// A sneaky, swung little tune: a music box melody over soft electric piano, a round plucky bass,
// brushy drums and a shaker. It gets busier in 3D and sudden death like the others.
const FEAST_A: number[][] = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];       // Fmaj7 Em7 Dm7 Cmaj7
const FEAST_B: number[][] = [[46, 50, 53, 57], [45, 48, 52, 55], [43, 46, 50, 53], [48, 53, 55, 58]];       // Bbmaj7 Am7 Gm7 C7sus
const FEAST_TUNE: Note[][] = [
  [[0, 81, 2], [2, 79, 2], [4, 76, 4], [10, 74, 2], [12, 76, 4]],
  [[0, 79, 3], [3, 76, 1], [4, 74, 4], [8, 72, 2], [10, 74, 2], [12, 71, 4]],
  [[0, 77, 2], [2, 76, 2], [4, 74, 2], [6, 72, 2], [8, 69, 4], [12, 72, 4]],
  [[0, 71, 2], [2, 72, 2], [4, 74, 4], [8, 76, 6], [14, 79, 2]],
];
// a music box: a pure tone and its octave, quick to fade, with a little wobble
const musicBox = (t: number, m: number, out: AudioNode, v = 1) => {
  E.osc({ t, f: mtof(m), dur: 0.9, vol: 0.05 * v, vib: [6, 4], dest: out, verb: 0.4 });
  E.osc({ t, f: mtof(m + 12), dur: 0.35, vol: 0.018 * v, dest: out, verb: 0.4 });
};
const feast: Song = {
  bpm: 98, swing: 0.32, bars: 32,
  step(bar, s, t, out, intensity, sl) {
    const sec = Math.floor(bar / 8) % 4, b = bar % 8;
    const chorus = sec % 2 === 1;
    const ch = (chorus ? FEAST_B : FEAST_A)[b % 4];
    const hot = intensity > 0 || sec === 3;
    // brushy drums: a soft kick, a rim click on two and four, a shaker on the eighths
    if (s === 0 || s === 10 || (hot && s === 7)) kick(t, out, 0.6);
    if (s === 4 || s === 12) { E.noise({ t, type: 'highpass', f: 3000, dur: 0.05, vol: 0.12, dest: out }); E.osc({ t, type: 'triangle', f: 900, dur: 0.02, vol: 0.05, dest: out }); }
    if (hot && (s === 4 || s === 12)) snare(t, out, 0.6);
    if (s % 2 === 0) E.noise({ t, type: 'highpass', f: 6500, dur: 0.05, vol: s % 4 === 2 ? 0.05 : 0.03, dest: out });
    if (hot && s % 2 === 1) hat(t, out, 0.4);
    // round plucky bass walking under the chords
    if (s === 0 || s === 6 || s === 10 || (s === 14 && b % 2 === 1)) {
      const m = ch[0] - 12 + (s === 6 ? 7 : s === 10 ? 12 : s === 14 ? 10 : 0);
      E.osc({ t, type: 'triangle', f: mtof(m), dur: sl * 2.5, vol: 0.2, dest: out });
      E.osc({ t, f: mtof(m), dur: sl * 1.5, vol: 0.08, dest: out });
    }
    // soft electric piano comping on the off beats
    if (s === 2 || s === 8 || (chorus && s === 13)) for (const m of ch) E.osc({ t, type: 'triangle', f: mtof(m + 12), dur: sl * 3, vol: 0.022, vib: [5, 3], dest: out, pan: m % 2 ? 0.25 : -0.25, verb: 0.25 });
    // the music box tune in the verses, an answer an octave up in the chorus
    for (const [st, m] of FEAST_TUNE[b % 4]) if (st === s) {
      if (!chorus || b >= 4) musicBox(t, m + (chorus ? 5 : 0), out, chorus ? 0.8 : 1);
      if (hot) E.osc({ t, type: 'square', f: mtof(m - 12), dur: sl * 1.5, vol: 0.02, lp: 2000, dest: out });
    }
    if (chorus && b < 4 && s % 4 === 0) musicBox(t, ch[(s / 4) % 4] + 24, out, 0.6);
  },
};

const SONGS = { lobby: patio, match: brawl, club: nightShift, snow: frostbite, living: feast };
export type SongName = keyof typeof SONGS;

class Music {
  private song: Song | null = null;
  private name: SongName | null = null;
  private out: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private dropUntil = 0;
  private next = 0; private bar = 0; private s = 0;
  private timer: number | null = null;
  intensity = 0;

  play(name: SongName | null) {
    if (name === this.name) return;
    this.name = name;
    E.whenReady(() => { if (this.name === name) this.start(name); });
  }

  private start(name: SongName | null) {
    const ctx = E.ctx!;
    if (this.out) { const old = this.out; old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25); setTimeout(() => old.disconnect(), 1500); this.out = null; }
    this.song = name ? SONGS[name] : null;
    if (!this.song) return;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.out.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
    // a filter on the whole track, swept down for the club's build ups
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000; this.filter.Q.value = 1.2;
    this.out.connect(this.filter); this.filter.connect(E.musicBus);
    this.bar = 0; this.s = 0; this.next = ctx.currentTime + 0.1;
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 25);
  }

  /** The build up before a drop: the music closes in over this many seconds. */
  build(seconds: number) {
    const ctx = E.ctx; if (!ctx || !this.filter) return;
    const f = this.filter.frequency, t = ctx.currentTime;
    f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.exponentialRampToValueAtTime(380, t + seconds);
  }

  /** Lights out: the music goes muffled, like it's coming from the next room. */
  muffle(on: boolean) {
    const ctx = E.ctx; if (!ctx || !this.filter) return;
    const f = this.filter.frequency, t = ctx.currentTime;
    f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.exponentialRampToValueAtTime(on ? 650 : 20000, t + (on ? 0.25 : 0.8));
  }

  /** The drop: the filter snaps open and the track goes full for a while. */
  drop() {
    const ctx = E.ctx; if (!ctx || !this.filter) return;
    const f = this.filter.frequency, t = ctx.currentTime;
    f.cancelScheduledValues(t); f.setValueAtTime(20000, t);
    this.dropUntil = t + 16;
  }

  private tick() {
    const ctx = E.ctx; if (!ctx || !this.song || !this.out) return;
    const song = this.song;
    const sl = 60 / song.bpm / 4;
    // a hidden tab slows timers down; skip ahead rather than playing a burst of notes
    if (this.next < ctx.currentTime - 0.1) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.12) {
      const swingOff = this.s % 2 === 1 ? song.swing * sl : 0;
      song.step(this.bar, this.s, this.next + swingOff, this.out, this.intensity || (this.next < this.dropUntil ? 1 : 0), sl);
      this.next += sl;
      if (++this.s >= 16) { this.s = 0; this.bar = (this.bar + 1) % (song.bars * 4); }
    }
  }
}

export const music = new Music();
