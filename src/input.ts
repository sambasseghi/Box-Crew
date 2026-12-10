import { B } from './game/sim';

// Keyboard: arrows or WASD to move, W / Space / Up to jump, J light, K heavy, L special, U ultimate, Shift dodge.
const MAP: Record<string, number> = {
  KeyA: B.LEFT, ArrowLeft: B.LEFT, KeyD: B.RIGHT, ArrowRight: B.RIGHT,
  KeyW: B.UP, ArrowUp: B.UP, KeyS: B.DOWN, ArrowDown: B.DOWN, Space: B.JUMP,
  KeyJ: B.LIGHT, KeyK: B.HEAVY, KeyL: B.SPECIAL, KeyU: B.ULT, ShiftLeft: B.DODGE, ShiftRight: B.DODGE,
};

let bits = 0;
// keys pressed since the game last read input, so a very quick tap is never lost
let tapped = 0;
let enabled = false;
let changed: () => void = () => {};

window.addEventListener('keydown', e => {
  if (!enabled) return;
  const b = MAP[e.code];
  if (b) { const was = bits; bits |= b; tapped |= b; e.preventDefault(); if (bits !== was) changed(); }
});
window.addEventListener('keyup', e => { const b = MAP[e.code]; if (b && (bits & b)) { bits &= ~b; if (enabled) changed(); } });
window.addEventListener('blur', () => { bits = 0; tapped = 0; });

export const input = {
  get: () => (enabled ? bits | tapped : 0),
  /** Only the keys still held down, without quick taps. */
  held: () => (enabled ? bits : 0),
  /** Call once the game has used the current input. */
  consume() { tapped = 0; },
  enable(on: boolean) { enabled = on; if (!on) { bits = 0; tapped = 0; } },
  /** Called whenever a game key goes down or up. */
  onChange(fn: () => void) { changed = fn; },
};
