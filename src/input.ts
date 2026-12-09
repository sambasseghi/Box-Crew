import { B } from './game/sim';

// Keyboard: arrows or WASD to move, W / Space / Up to jump, J light, K heavy, L special, U ultimate, Shift dodge.
const MAP: Record<string, number> = {
  KeyA: B.LEFT, ArrowLeft: B.LEFT, KeyD: B.RIGHT, ArrowRight: B.RIGHT,
  KeyW: B.UP, ArrowUp: B.UP, KeyS: B.DOWN, ArrowDown: B.DOWN, Space: B.JUMP,
  KeyJ: B.LIGHT, KeyK: B.HEAVY, KeyL: B.SPECIAL, KeyU: B.ULT, ShiftLeft: B.DODGE, ShiftRight: B.DODGE,
};

let bits = 0;
let enabled = false;

window.addEventListener('keydown', e => {
  if (!enabled) return;
  const b = MAP[e.code];
  if (b) { bits |= b; e.preventDefault(); }
});
window.addEventListener('keyup', e => { const b = MAP[e.code]; if (b) bits &= ~b; });
window.addEventListener('blur', () => { bits = 0; });

export const input = {
  get: () => (enabled ? bits : 0),
  enable(on: boolean) { enabled = on; if (!on) bits = 0; },
};
