import { CharId, CHAR_IDS } from './defs';
import { levelOf } from './levels';

// Cosmetics. Each fighter unlocks them by levelling up that fighter, and they're for accounts only.
// Outfits are colour versions of each fighter's own clothes. Hats, frames and titles are the same list
// for everyone, but each fighter has to reach the level to unlock them for that fighter.
// Titles belong to you rather than a fighter: you can wear any title one of your fighters has unlocked.

type Rgb = [number, number, number];
export interface Outfit { name: string; level: number; colours: Record<string, Rgb> }
export interface Item { id: string; name: string; level: number }

/** Colour versions of each fighter's clothes. The first is how they normally look. */
export const OUTFITS: Record<CharId, Outfit[]> = {
  sam: [
    { name: 'Classic', level: 1, colours: {} },
    { name: 'Midnight', level: 5, colours: { S_Shirt: [0.07, 0.07, 0.09], S_ShirtTrim: [0.16, 0.16, 0.19], S_Print: [0.92, 0.72, 0.2], S_Shoe: [0.1, 0.1, 0.12] } },
    { name: 'Royal', level: 15, colours: { S_Shirt: [0.1, 0.24, 0.75], S_ShirtTrim: [0.07, 0.17, 0.55], S_Print: [0.97, 0.97, 0.97], S_Pants: [0.92, 0.92, 0.94], S_PantsTrim: [0.1, 0.24, 0.75] } },
    { name: 'Champion', level: 30, colours: { S_Shirt: [0.8, 0.08, 0.1], S_ShirtTrim: [0.6, 0.05, 0.07], S_Print: [0.95, 0.75, 0.2], S_Pants: [0.88, 0.66, 0.15], S_PantsTrim: [0.6, 0.05, 0.07], S_Wrap: [0.95, 0.75, 0.2] } },
    { name: 'Toxic', level: 50, colours: { S_Shirt: [0.35, 0.9, 0.18], S_ShirtTrim: [0.2, 0.65, 0.1], S_Print: [0.08, 0.08, 0.1], S_Pants: [0.34, 0.08, 0.55], S_PantsTrim: [0.35, 0.9, 0.18], S_Shoe: [0.34, 0.08, 0.55] } },
  ],
  ben: [
    { name: 'Classic', level: 1, colours: {} },
    { name: 'Forest', level: 5, colours: { B_Hoodie: [0.08, 0.34, 0.17], B_HoodieTrim: [0.05, 0.23, 0.11] } },
    { name: 'Ash', level: 15, colours: { B_Hoodie: [0.68, 0.68, 0.7], B_HoodieTrim: [0.52, 0.52, 0.55] } },
    { name: 'Bubblegum', level: 30, colours: { B_Hoodie: [0.95, 0.45, 0.65], B_HoodieTrim: [0.8, 0.3, 0.5], B_Joggers: [0.48, 0.48, 0.52], B_JoggersTrim: [0.95, 0.45, 0.65] } },
    { name: 'Sunrise', level: 50, colours: { B_Hoodie: [0.96, 0.5, 0.08], B_HoodieTrim: [0.8, 0.34, 0.04], B_Joggers: [0.06, 0.08, 0.2], B_Shoe: [0.96, 0.5, 0.08] } },
  ],
  dixon: [
    { name: 'Classic', level: 1, colours: {} },
    { name: 'Ocean', level: 5, colours: { D_Top: [0.08, 0.58, 0.68], D_ShortsTrim: [0.08, 0.58, 0.68], D_Shoe: [0.95, 0.95, 0.95] } },
    { name: 'Lemon', level: 15, colours: { D_Top: [1.0, 0.84, 0.12], D_TopTrim: [0.06, 0.06, 0.07], D_Shorts: [0.06, 0.06, 0.07], D_ShortsTrim: [1.0, 0.84, 0.12], D_Shoe: [0.06, 0.06, 0.07] } },
    { name: 'Grape', level: 30, colours: { D_Top: [0.5, 0.18, 0.75], D_ShortsTrim: [0.5, 0.18, 0.75], D_Shoe: [0.95, 0.45, 0.7] } },
    { name: 'Stealth', level: 50, colours: { D_Top: [0.07, 0.07, 0.09], D_TopTrim: [0.85, 0.1, 0.12], D_Shorts: [0.07, 0.07, 0.09], D_ShortsTrim: [0.85, 0.1, 0.12], D_Shoe: [0.85, 0.1, 0.12] } },
  ],
  praneel: [
    { name: 'Classic', level: 1, colours: {} },
    { name: 'Maroon', level: 5, colours: { P_Jacket: [0.45, 0.05, 0.1] } },
    { name: 'Emerald', level: 15, colours: { P_Jacket: [0.04, 0.38, 0.24], P_PocketSq: [0.95, 0.93, 0.88] } },
    { name: 'Ivory', level: 30, colours: { P_Jacket: [0.9, 0.85, 0.72], P_Kurta: [0.7, 0.82, 0.95], P_Pyjama: [0.7, 0.82, 0.95] } },
    { name: 'Midnight Blue', level: 50, colours: { P_Jacket: [0.08, 0.17, 0.55], P_JacketTrim: [0.82, 0.84, 0.88], P_KurtaTrim: [0.82, 0.84, 0.88], P_PocketSq: [0.82, 0.84, 0.88] } },
  ],
  devan: [
    { name: 'Classic', level: 1, colours: {} },
    { name: 'Varsity', level: 5, colours: { V_Jacket: [0.7, 0.07, 0.1], V_JacketTrim: [0.95, 0.95, 0.95], V_Tee: [0.95, 0.95, 0.95] } },
    { name: 'Olive', level: 15, colours: { V_Jacket: [0.3, 0.33, 0.14], V_JacketTrim: [0.2, 0.22, 0.09], V_Tee: [0.9, 0.86, 0.75], V_Jeans: [0.07, 0.07, 0.08] } },
    { name: 'Ice', level: 30, colours: { V_Jacket: [0.92, 0.93, 0.95], V_JacketTrim: [0.55, 0.75, 0.95], V_Jeans: [0.55, 0.7, 0.9] } },
    { name: 'Gold Rush', level: 50, colours: { V_Jacket: [0.88, 0.66, 0.15], V_JacketTrim: [0.07, 0.07, 0.08], V_Tee: [0.07, 0.07, 0.08], V_Jeans: [0.07, 0.07, 0.08] } },
  ],
};

export const HATS: Item[] = [
  { id: 'party', name: 'Party Hat', level: 10 },
  { id: 'beanie', name: 'Beanie', level: 20 },
  { id: 'shades', name: 'Sunglasses', level: 25 },
  { id: 'cap', name: 'Cap', level: 35 },
  { id: 'headphones', name: 'Headphones', level: 45 },
  { id: 'cowboy', name: 'Cowboy Hat', level: 60 },
  { id: 'halo', name: 'Halo', level: 75 },
  { id: 'crown', name: 'Crown', level: 100 },
];

export const FRAMES: Item[] = [
  { id: 'bronze', name: 'Bronze', level: 8 },
  { id: 'silver', name: 'Silver', level: 22 },
  { id: 'gold', name: 'Gold', level: 40 },
  { id: 'neon', name: 'Neon', level: 55 },
  { id: 'flames', name: 'Flames', level: 70 },
  { id: 'diamond', name: 'Diamond', level: 90 },
];

/** Titles any fighter can unlock. */
export const TITLES: Item[] = [
  { id: 'rookie', name: 'Rookie', level: 3 },
  { id: 'scrapper', name: 'Scrapper', level: 12 },
  { id: 'brawler', name: 'Brawler', level: 20 },
  { id: 'partystarter', name: 'Party Starter', level: 30 },
  { id: 'heavyhitter', name: 'Heavy Hitter', level: 40 },
  { id: 'veteran', name: 'Veteran', level: 50 },
  { id: 'champion', name: 'Champion', level: 65 },
  { id: 'untouchable', name: 'Untouchable', level: 80 },
  { id: 'legend', name: 'Legend', level: 90 },
];
/** A title of each fighter's own at level 25, and a main title at 100. */
export const FIGHTER_TITLES: Record<CharId, Item[]> = {
  sam: [{ id: 'sam25', name: 'Rage Quitter', level: 25 }, { id: 'sam100', name: 'Sam Main', level: 100 }],
  ben: [{ id: 'ben25', name: 'Mogger', level: 25 }, { id: 'ben100', name: 'Ben Main', level: 100 }],
  dixon: [{ id: 'dixon25', name: 'Speed Demon', level: 25 }, { id: 'dixon100', name: 'Dixon Main', level: 100 }],
  praneel: [{ id: 'praneel25', name: 'Master Thief', level: 25 }, { id: 'praneel100', name: 'Praneel Main', level: 100 }],
  devan: [{ id: 'devan25', name: 'Big Dog', level: 25 }, { id: 'devan100', name: 'Devan Main', level: 100 }],
};

/** What a player is wearing: a title, and an outfit, hat and frame for each fighter. */
export interface FighterLook { outfit: number; hat: string; frame: string }
export interface Cosmetics { title: string; fighters: Partial<Record<CharId, FighterLook>> }
export const NO_LOOK: FighterLook = { outfit: 0, hat: '', frame: '' };
export const emptyCosmetics = (): Cosmetics => ({ title: '', fighters: {} });
export const lookFor = (c: Cosmetics | undefined | null, char: CharId): FighterLook => ({ ...NO_LOOK, ...(c?.fighters?.[char] ?? {}) });

/** Every title, for looking one up by id. */
export const titleName = (id: string): string => {
  const all = [...TITLES, ...CHAR_IDS.flatMap(c => FIGHTER_TITLES[c])];
  return all.find(t => t.id === id)?.name ?? '';
};

/** Titles you have unlocked across all your fighters. */
export function unlockedTitles(xp: Record<string, number>): Item[] {
  const best = Math.max(1, ...CHAR_IDS.map(c => levelOf(xp[c] ?? 0).level));
  const out = TITLES.filter(t => best >= t.level);
  for (const c of CHAR_IDS) { const lv = levelOf(xp[c] ?? 0).level; out.push(...FIGHTER_TITLES[c].filter(t => lv >= t.level)); }
  return out;
}

/** Keep only things that exist, so a bad message can't break anyone's game. It doesn't check levels. */
export function cleanCosmetics(x: any): Cosmetics {
  const out = emptyCosmetics();
  if (!x || typeof x !== 'object') return out;
  if (typeof x.title === 'string' && titleName(x.title)) out.title = x.title;
  for (const c of CHAR_IDS) {
    const f = x.fighters?.[c]; if (!f || typeof f !== 'object') continue;
    const outfit = Number.isInteger(f.outfit) && f.outfit >= 0 && f.outfit < OUTFITS[c].length ? f.outfit : 0;
    const hat = HATS.some(h => h.id === f.hat) ? f.hat : '';
    const frame = FRAMES.some(fr => fr.id === f.frame) ? f.frame : '';
    out.fighters[c] = { outfit, hat, frame };
  }
  return out;
}
