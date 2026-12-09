// Collision for the Back Garden arena, in game units (metres).
// x runs left to right, y is height, d is depth (only used in 3D mode, positive is further back).

export interface Ground { x0: number; x1: number; y: number }
export interface Platform { x0: number; x1: number; y: number; d0: number; d1: number }
export interface Wall3D { x0: number; x1: number; d0: number; d1: number }
export interface Roof { x0: number; x1: number; d0: number; d1: number; ridgeX: number; top: number; slope: number }
export interface Trampoline { x: number; d: number; r: number; top: number }

export const STAGE = {
  name: 'Back Garden',
  grounds: [
    { x0: -13, x1: -5.5, y: 0.06 },
    { x0: -5.5, x1: 5.0, y: 0.0 },
    { x0: 5.0, x1: 13, y: 0.2 },
  ] as Ground[],
  platforms: [
    { x0: -11.7, x1: -6.3, y: 3.15, d0: -2.2, d1: 1.9 },  // pergola
    { x0: 6.3, x1: 11.7, y: 3.1, d0: -1.5, d1: 4.8 },      // shed roof
    { x0: -2.75, x1: 2.75, y: 5.67, d0: -1.6, d1: 2.0 },   // treehouse
  ] as Platform[],
  walls3d: [
    { x0: -13, x1: -5, d0: 2.5, d1: 9 },   // house
    { x0: 6.8, x1: 11.2, d0: 1.0, d1: 4.6 }, // shed
  ] as Wall3D[],
  // the house roof: solid in 3D mode only, a pitched roof with the ridge running front to back
  roofs: [
    { x0: -13.4, x1: -4.6, d0: 2.22, d1: 9.1, ridgeX: -9, top: 6.6, slope: 0.5 },
  ] as Roof[],
  trampolines: [
    { x: -4.35, d: 0, r: 1.0, top: 0.55 },  // on the lawn, bounces up to the pergola or treehouse
  ] as Trampoline[],
  depth: { front: -3, back: 8.7 },
  blast: { left: -21, right: 21, bottom: -12, top: 17 },
  spawns: [-8, 8, -3, 3, 0],
  respawn: { x: 0, y: 9 },
};

export function groundAt(x: number): number | null {
  for (const g of STAGE.grounds) if (x >= g.x0 && x <= g.x1) return g.y;
  return null;
}

/** Height of the house roof at a point, or null if the point is not over the roof. */
export function roofAt(x: number, d: number): number | null {
  for (const r of STAGE.roofs) if (x >= r.x0 && x <= r.x1 && d >= r.d0 && d <= r.d1) return r.top - r.slope * Math.abs(x - r.ridgeX);
  return null;
}
