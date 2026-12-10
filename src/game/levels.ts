// Fighter levels. Every fighter levels up on their own, from 1 to 100, with XP from online matches.
// Each level costs a bit more XP every 10 levels, so the climb to 100 takes about 500 matches.

export const MAX_LEVEL = 100;
const BASE = 150, STEP = 75;

/** XP needed to go from this level to the next. */
export const xpToNext = (level: number) => BASE + STEP * Math.floor((level - 1) / 10);

/** XP for one match, the same sum the database uses: 60 for playing, 40 for a win, 10 per KO up to 5. */
export const matchXp = (won: boolean, kos: number) => 60 + (won ? 40 : 0) + 10 * Math.max(0, Math.min(5, kos));

export interface LevelInfo { level: number; into: number; need: number; max: boolean }

/** Turn a fighter's total XP into their level and how far through it they are. */
export function levelOf(xp: number): LevelInfo {
  let level = 1, left = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && left >= xpToNext(level)) { left -= xpToNext(level); level++; }
  const max = level >= MAX_LEVEL;
  return { level, into: max ? 0 : left, need: max ? 0 : xpToNext(level), max };
}

/** How far through the current level, from 0 to 1. */
export const progress = (l: LevelInfo) => (l.max ? 1 : l.into / l.need);
