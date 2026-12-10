import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Cosmetics, cleanCosmetics, emptyCosmetics } from '../game/cosmetics';

// Optional accounts. Guests can do everything; an account keeps your name and your stats.
// The URL and publishable key are public by design; the database rules decide what anyone can do.

// The Box Crew Supabase project. The publishable key is meant to ship in the page.
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? 'https://xgiufcislrozarkaszdm.supabase.co';
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? 'sb_publishable_qcEcvkzvlz-QW4ern5nW9A_DQEJ5dzp';

export interface Profile { id: string; username: string; matches: number; wins: number; kos: number; fighters: Record<string, number>; xp: Record<string, number>; cosmetics: Cosmetics; created_at: string }

let client: SupabaseClient | null = null;
export const accountsEnabled = () => !!(URL && KEY);
function sb(): SupabaseClient {
  if (!client) client = createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

let profile: Profile | null = null;
export const currentProfile = () => profile;

const friendly = (msg: string) => {
  if (/invalid login/i.test(msg)) return 'That email or password is wrong.';
  if (/email not confirmed/i.test(msg)) return 'Check your inbox and confirm your email first.';
  if (/already registered|already exists/i.test(msg)) return 'There is already an account with that email.';
  if (/duplicate key|bc_profiles_username/i.test(msg)) return 'That username is taken.';
  if (/password/i.test(msg) && /6/.test(msg)) return 'Passwords need at least 6 characters.';
  return msg;
};

async function loadProfile(): Promise<Profile | null> {
  const { data: { user } } = await sb().auth.getUser();
  if (!user) { profile = null; return null; }
  const { data } = await sb().from('bc_profiles').select('id, username, matches, wins, kos, fighters, xp, cosmetics, created_at').eq('id', user.id).maybeSingle();
  profile = (data as Profile) ?? null;
  return profile;
}

/** Restore a saved sign in when the game opens. */
export async function restore(): Promise<Profile | null> {
  if (!accountsEnabled()) return null;
  try { return await loadProfile(); } catch { return null; }
}

export async function signUp(username: string, email: string, password: string): Promise<{ ok: boolean; msg: string }> {
  username = username.trim();
  if (!/^[A-Za-z0-9_]{3,14}$/.test(username)) return { ok: false, msg: 'Usernames are 3 to 14 letters, numbers or underscores.' };
  const { data: taken } = await sb().from('bc_profiles').select('id').ilike('username', username).maybeSingle();
  if (taken) return { ok: false, msg: 'That username is taken.' };
  const { data, error } = await sb().auth.signUp({ email, password, options: { data: { bc_username: username }, emailRedirectTo: location.origin } });
  if (error) return { ok: false, msg: friendly(error.message) };
  if (!data.session) return { ok: true, msg: 'Nearly done. Check your email and click the link to confirm, then sign in.' };
  await loadProfile();
  return { ok: true, msg: '' };
}

export async function signIn(email: string, password: string): Promise<{ ok: boolean; msg: string }> {
  const { error } = await sb().auth.signInWithPassword({ email, password });
  if (error) return { ok: false, msg: friendly(error.message) };
  await loadProfile();
  if (!profile) return { ok: false, msg: 'Signed in, but no Box Crew profile was found for this account.' };
  return { ok: true, msg: '' };
}

export async function signOut() {
  await sb().auth.signOut();
  profile = null;
}

/** Add one finished match to your stats. The database caps the numbers so nobody can pad them. */
export async function recordMatch(won: boolean, kos: number, char: string) {
  if (!profile) return;
  const { data } = await sb().rpc('bc_record_match', { p_won: won, p_kos: kos, p_char: char });
  if (data) profile = { ...profile, ...(data as Partial<Profile>) };
}

// ---- fighter XP: on your account when signed in, otherwise kept in this browser
const GUEST_XP = 'bc_guest_xp';
function guestXp(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(GUEST_XP) || '{}'); } catch { return {}; }
}
/** Total XP you have with a fighter. */
export function fighterXp(char: string): number {
  return (profile ? profile.xp?.[char] : guestXp()[char]) ?? 0;
}
/** All your fighters' XP, for showing levels to the room. */
export function allXp(): Record<string, number> { return profile ? { ...(profile.xp ?? {}) } : guestXp(); }
/** Guests keep their XP in this browser; accounts get theirs from the database in recordMatch. */
export function addGuestXp(char: string, gain: number) {
  if (profile) return;
  const x = guestXp(); x[char] = (x[char] ?? 0) + gain;
  try { localStorage.setItem(GUEST_XP, JSON.stringify(x)); } catch { /* storage full or blocked */ }
}

// ---- cosmetics: accounts only. Guests wear the normal look.
/** What you're wearing. */
export function myCosmetics(): Cosmetics { return profile ? cleanCosmetics(profile.cosmetics) : emptyCosmetics(); }
/** Save what you're wearing. The database checks your fighters have unlocked it. */
export async function saveCosmetics(c: Cosmetics): Promise<{ ok: boolean; msg: string }> {
  if (!profile) return { ok: false, msg: 'Make an account to unlock cosmetics.' };
  // the debug test profile saves only in this page
  if (profile.id.startsWith('debug-')) { profile = { ...profile, cosmetics: cleanCosmetics(c) }; return { ok: true, msg: 'Saved' }; }
  const { data, error } = await sb().rpc('bc_set_cosmetics', { p: c });
  if (error) return { ok: false, msg: /locked/.test(error.message) ? 'That one is still locked.' : 'Could not save that. Try again.' };
  if (data) profile = { ...profile, ...(data as Partial<Profile>) };
  return { ok: true, msg: 'Saved' };
}

/** For testing with ?debug only: pretend to be signed in as a made up profile. */
export function debugSetProfile(p: Profile) { if (p.id.startsWith('debug-')) profile = p; }

/** Fetch the latest numbers, for the profile page. */
export async function refreshProfile(): Promise<Profile | null> {
  if (!accountsEnabled()) return null;
  try { return await loadProfile(); } catch { return profile; }
}
