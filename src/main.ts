import './style.css';
import { loadAssets } from './render/assets';
import { Showcase } from './render/showcase';
import { View } from './render/view';
import { input } from './input';
import { Hud } from './ui/hud';
import { CHARS, CHAR_IDS, CharId } from './game/defs';
import { Game, createGame, step, botInput, Settings, GameEvent, B } from './game/sim';
import { snapshot, Snap } from './game/snapshot';
import { HostNet, ClientNet, makeCode, LobbyState, ToClient, ToHost, InStep, NetStat, NET_VERSION, viaRelay } from './net/net';
import { Predictor } from './net/predict';
import { engine } from './audio/engine';
import { music } from './audio/music';
import { sfx } from './audio/sfx';
import { SoundDirector } from './audio/director';
import { SnapBuffer, blendFrames } from './net/interp';
import { STAGES, ArenaId, readyArenas, pickArena, setStage } from './game/stage';
import { settingsHtml, bindSettings } from './ui/settings';
import { accountsEnabled, currentProfile, restore, signIn, signOut, signUp, recordMatch, refreshProfile, Profile, fighterXp, allXp, addGuestXp, myCosmetics, saveCosmetics, debugSetProfile } from './net/account';
import { levelOf, matchXp, progress, MAX_LEVEL } from './game/levels';
import { Cosmetics, cleanCosmetics, lookFor, titleName, OUTFITS, HATS, FRAMES, TITLES, FIGHTER_TITLES, unlockedTitles, FighterLook } from './game/cosmetics';

const director = new SoundDirector();

const ui = document.getElementById('ui')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
let view: View;

type Mode = 'menu' | 'host' | 'client' | 'practice';
const S = {
  mode: 'menu' as Mode,
  name: localStorage.getItem('bc-name') || 'Guest' + Math.floor(1000 + Math.random() * 9000),
  host: null as HostNet | null,
  client: null as ClientNet | null,
  lobby: null as LobbyState | null,
  game: null as Game | null,
  snap: null as Snap | null,
  prevSnap: null as Snap | null,
  buf: new SnapBuffer(),
  pendingEvents: [] as GameEvent[],
  pendingEventsNet: [] as GameEvent[],
  // host: each friend's keys waiting to be used, one step per frame, and the last step used
  inQ: {} as Record<number, InStep[]>,
  inTop: {} as Record<number, number>,
  inHeld: {} as Record<number, number>,
  ack: {} as Record<number, number>,
  // friend: the last few steps of keys sent, and your own fighter run on your computer
  sentSteps: [] as InStep[],
  pred: new Predictor(),
  // how everyone's game is running, for the readout
  stats: {} as Record<number, NetStat>,
  my: { ping: 0, fps: 60, relay: false } as NetStat,
  pingAt: new Map<number, number>(),
  pingN: 0,
  localId: 0,
  hud: null as Hud | null,
  inMatch: false,
  outSeq: 0,
  paused: false,
  lobbyCount: 0,
};

const h = (html: string) => { ui.innerHTML = html; };
const $ = <T extends HTMLElement>(sel: string) => ui.querySelector(sel) as T;

// ------------------------------------------------------------ screens

function title() {
  S.mode = 'menu'; S.inMatch = false; input.enable(false);
  music.play('lobby');
  h(`<div class="screen title">
      <h1 class="logo">BOX<br>CREW</h1>
      <button class="btn big" id="play">Play</button>
      <div class="row gap title-row">
        ${currentProfile() ? '<button class="btn ghost" id="profile">Profile</button>' : ''}
        <button class="btn ghost" id="settings">Settings</button></div>
    </div>`);
  $('#play').onclick = () => account();
  $('#settings').onclick = () => settingsScreen(title);
  $('#profile')?.addEventListener('click', () => profileScreen(title));
}

function settingsScreen(back: () => void) {
  h(`<div class="screen"><div class="panel narrow">
      <h2>Settings</h2>${settingsHtml()}
      <button class="btn" id="done">Done</button></div></div>`);
  bindSettings(ui);
  $('#done').onclick = back;
}

function account(tab: 'in' | 'new' | 'guest' = 'guest', note = '') {
  const signedIn = currentProfile();
  if (signedIn) { S.name = signedIn.username; modes(); return; }
  const enabled = accountsEnabled();
  const tabs = `<div class="tabs">
      <button class="${tab === 'in' ? 'on' : ''}" data-tab="in">Sign in</button>
      <button class="${tab === 'new' ? 'on' : ''}" data-tab="new">Create account</button>
      <button class="${tab === 'guest' ? 'on' : ''}" data-tab="guest">Guest</button></div>`;
  const body = tab === 'guest' ? `
      <label class="field">Guest name<input id="name" maxlength="14" value="${esc(S.name)}"></label>
      <button class="btn" id="guest">Play as guest</button>
      <p class="note">Guests can do everything. An account saves your name and your stats.</p>`
    : !enabled ? `<p class="note">Accounts aren't switched on yet. You can still play as a guest.</p>`
    : tab === 'in' ? `
      <form id="f" class="form">
        <label class="field">Email<input id="email" type="email" autocomplete="email" required></label>
        <label class="field">Password<span class="pwrap"><input id="pw" type="password" autocomplete="current-password" required><button type="button" class="eye" id="eye" aria-label="Show password" aria-pressed="false">Show</button></span></label>
        <button class="btn" type="submit">Sign in</button></form>`
    : `
      <form id="f" class="form">
        <label class="field">Username<input id="user" maxlength="14" autocomplete="username" required></label>
        <label class="field">Email<input id="email" type="email" autocomplete="email" required></label>
        <label class="field">Password<span class="pwrap"><input id="pw" type="password" minlength="6" autocomplete="new-password" required><button type="button" class="eye" id="eye" aria-label="Show password" aria-pressed="false">Show</button></span></label>
        <button class="btn" type="submit">Create account</button></form>`;
  h(`<div class="screen"><div class="panel narrow">
      <h2>Who's playing?</h2>${tabs}${body}
      <p class="note msg" id="msg">${esc(note)}</p>
      <button class="link" id="back">Back</button></div></div>`);
  ui.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.onclick = () => account(b.dataset.tab as any));
  $('#back').onclick = title;
  if (tab === 'guest') {
    $('#guest').onclick = () => {
      const v = ($('#name') as HTMLInputElement).value.trim();
      if (v) { S.name = v; localStorage.setItem('bc-name', v); }
      modes();
    };
    return;
  }
  const f = $('#f') as HTMLFormElement | null;
  if (!f) return;
  // show or hide what you typed in the password box
  const eyeBtn = $('#eye'), pwBox = $('#pw') as HTMLInputElement;
  eyeBtn.onclick = () => {
    const show = pwBox.type === 'password';
    pwBox.type = show ? 'text' : 'password';
    eyeBtn.textContent = show ? 'Hide' : 'Show';
    eyeBtn.setAttribute('aria-pressed', String(show));
    eyeBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    pwBox.focus();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('button') as HTMLButtonElement;
    btn.disabled = true; $('#msg').textContent = tab === 'in' ? 'Signing in…' : 'Creating your account…';
    const email = ($('#email') as HTMLInputElement).value.trim(), pw = ($('#pw') as HTMLInputElement).value;
    let r: { ok: boolean; msg: string };
    try { r = tab === 'in' ? await signIn(email, pw) : await signUp(($('#user') as HTMLInputElement).value, email, pw); }
    catch { r = { ok: false, msg: "Couldn't reach the account server. Check your internet and try again." }; }
    btn.disabled = false;
    if (r.ok && currentProfile()) { sfx('join'); account(); return; }
    $('#msg').textContent = r.msg;
    $('#msg').classList.toggle('error', !r.ok);
    if (r.ok && tab === 'new') account('in', r.msg);
  };
}

// your stats, kept on your account
function profileHtml(p: Profile): string {
  const losses = p.matches - p.wins;
  const rate = p.matches ? Math.round((p.wins / p.matches) * 100) + '%' : '–';
  const kpm = p.matches ? (p.kos / p.matches).toFixed(1) : '–';
  const fav = Object.entries(p.fighters || {}).sort((a, b) => b[1] - a[1])[0];
  const favDef = fav ? CHARS[fav[0] as CharId] : null;
  const since = new Date(p.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const bars = CHAR_IDS.map(c => {
    const n = p.fighters?.[c] ?? 0, max = Math.max(1, ...Object.values(p.fighters || {}));
    return `<div class="fbar" style="--pc:${CHARS[c].colour}"><span>${CHARS[c].name}</span><i style="width:${(n / max) * 100}%"></i><b>${n}</b></div>`;
  }).join('');
  return `<div class="stats">
      <div><b>${p.matches}</b><span>Matches</span></div><div><b>${p.wins}</b><span>Wins</span></div><div><b>${losses}</b><span>Losses</span></div>
      <div><b>${rate}</b><span>Win rate</span></div><div><b>${p.kos}</b><span>KOs</span></div><div><b>${kpm}</b><span>KOs a match</span></div></div>
    <h3>Favourite fighter</h3>
    ${favDef ? `<div class="fav" style="--pc:${favDef.colour}"><span class="lp-dot">${favDef.name[0]}</span><b>${favDef.name}</b><span>${fav![1]} matches</span></div>` : '<p class="note">Play an online match to find out.</p>'}
    <div class="fbars">${bars}</div>
    <h3>Fighter levels</h3>
    <div class="levels">${CHAR_IDS.map(c => {
      const l = levelOf(p.xp?.[c] ?? 0);
      return `<div class="lvrow" style="--pc:${CHARS[c].colour}">${face(c, 'lp-dot')}<b>${CHARS[c].name}</b><span class="lv-n">Lv ${l.level}${l.max ? ' MAX' : ''}</span>
        <i class="lv-bar"><i style="width:${Math.round(progress(l) * 100)}%"></i></i><span class="lv-xp">${l.max ? 'Max level' : `${l.into} / ${l.need} XP`}</span></div>`;
    }).join('')}</div>
    <p class="note">Playing since ${since}. Online matches count, practice doesn't.</p>`;
}

// ------------------------------------------------------------ the locker: pick what each fighter wears

function lockerScreen(back: () => void, start?: CharId) {
  const p = currentProfile(); if (!p) return back();
  let cos = myCosmetics();
  const fav = Object.entries(p.fighters || {}).sort((a, b) => b[1] - a[1])[0]?.[0] as CharId | undefined;
  let char: CharId = start ?? fav ?? 'sam';
  let saving = 0;
  // trying on something you haven't unlocked yet: shown in the preview, never saved
  // one try on per kind, so a locked outfit, hat, frame and title can be seen together
  let peek: Record<string, string> = {};
  const lvOf = (c: CharId) => levelOf(currentProfile()?.xp?.[c] ?? 0).level;
  const item = (key: string, val: string, label: string, need: number, on: boolean, extra = '') => {
    const locked = lvOf(char) < need;
    const peeking = peek[key] === val;
    return `<button class="lk-item ${on ? 'on' : ''} ${locked ? 'locked' : ''} ${peeking ? 'peek' : ''}" data-k="${key}" data-v="${val}" data-need="${locked ? need : 0}">${extra}<b>${label}</b>${locked ? `<span>Lv ${need}</span>` : ''}</button>`;
  };
  const withPeek = (c: Cosmetics): Cosmetics => {
    const out: Cosmetics = { title: peek.title ?? c.title, fighters: { ...c.fighters } };
    const l = { ...lookFor(c, char) };
    if (peek.outfit !== undefined) l.outfit = Number(peek.outfit);
    if (peek.hat !== undefined) l.hat = peek.hat;
    if (peek.frame !== undefined) l.frame = peek.frame;
    out.fighters[char] = l;
    return out;
  };
  const draw = (msg = '') => {
    const shown = withPeek(cos);
    const look = lookFor(shown, char);
    const myTitles = new Set(unlockedTitles(currentProfile()?.xp ?? {}).map(t => t.id));
    const allTitles = [...TITLES, ...FIGHTER_TITLES[char]];
    h(`<div class="screen"><div class="panel wide locker">
        <h2>Locker</h2>
        <div class="lk-tabs">${CHAR_IDS.map(c => `<button class="lk-tab ${c === char ? 'on' : ''}" data-c="${c}" style="--pc:${CHARS[c].colour}">${face(c, 'lp-dot', lookFor(cos, c).frame)}<b>${CHARS[c].name}</b><span>Lv ${lvOf(c)}</span></button>`).join('')}</div>
        <div class="lk-body">
          <div class="lk-preview">${showcaseSlot(char)}<div class="lk-who">${face(char, 'lp-dot big', look.frame)}<div><b>${esc(p.username)}</b>${titleTag(shown)}</div></div></div>
          <div class="lk-pick">
            <h3>Outfit</h3><div class="lk-row">${OUTFITS[char].map((o, i) => {
              const cols = Object.values(o.colours).slice(0, 2).map(c => `rgb(${c.map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})`);
              const sw = `<i class="lk-swatch" style="background:${cols.length ? `linear-gradient(135deg, ${cols[0]} 50%, ${cols[1] ?? cols[0]} 50%)` : CHARS[char].colour}"></i>`;
              return item('outfit', String(i), o.name, o.level, look.outfit === i, sw);
            }).join('')}</div>
            <h3>Hat</h3><div class="lk-row">${item('hat', '', 'None', 1, !look.hat)}${HATS.map(x => item('hat', x.id, x.name, x.level, look.hat === x.id)).join('')}</div>
            <h3>Frame</h3><div class="lk-row">${item('frame', '', 'None', 1, !look.frame, face(char, 'lp-dot small'))}${FRAMES.map(x => item('frame', x.id, x.name, x.level, look.frame === x.id, face(char, 'lp-dot small', x.id))).join('')}</div>
            <h3>Title</h3><p class="note">Titles are yours, not one fighter's. Level any fighter to unlock them.</p>
            <div class="lk-row">${[`<button class="lk-item ${!cos.title ? 'on' : ''}" data-k="title" data-v=""><b>None</b></button>`,
              ...allTitles.map(t => { const got = myTitles.has(t.id); return `<button class="lk-item ${cos.title === t.id ? 'on' : ''} ${got ? '' : 'locked'} ${peek.title === t.id ? 'peek' : ''}" data-k="title" data-v="${t.id}" data-need="${got ? 0 : t.level}"><b>${t.name}</b>${got ? '' : `<span>Lv ${t.level}${FIGHTER_TITLES[char].includes(t) ? ' ' + CHARS[char].name : ''}</span>`}</button>`; })].join('')}</div>
          </div>
        </div>
        <p class="note" id="msg">${esc(msg)}</p>
        <button class="link" id="back">Back</button>
      </div></div>`);
    mountShowcase(char, look);
    ui.querySelectorAll<HTMLElement>('.lk-tab').forEach(b => b.onclick = () => { char = b.dataset.c as CharId; peek = {}; replayShowcase = true; draw(); });
    // locked things can be tried on in the preview
    ui.querySelectorAll<HTMLElement>('.lk-item.locked').forEach(b => b.onclick = () => {
      const k = b.dataset.k!, v = b.dataset.v ?? '';
      if (peek[k] === v) delete peek[k]; else peek[k] = v;
      draw(peek[k] === v ? `Just a preview. This unlocks at Lv ${b.dataset.need}${k === 'title' ? '' : ' with ' + CHARS[char].name}.` : '');
    });
    ui.querySelectorAll<HTMLElement>('.lk-item:not(.locked)').forEach(b => b.onclick = async () => {
      const k = b.dataset.k!, v = b.dataset.v ?? '';
      delete peek[k];
      const before = cos;
      const next: Cosmetics = { title: cos.title, fighters: { ...cos.fighters } };
      if (k === 'title') next.title = v;
      else {
        const l = { ...lookFor(cos, char) };
        if (k === 'outfit') l.outfit = Number(v); else if (k === 'hat') l.hat = v; else l.frame = v;
        next.fighters[char] = l;
      }
      cos = next; draw('Saving…');
      const mine = ++saving;
      const r = await saveCosmetics(next);
      if (mine !== saving || !$('.locker')) return;
      if (!r.ok) cos = before;
      draw(r.msg);
    });
    $('#back').onclick = back;
  };
  draw();
}

async function profileScreen(back: () => void, withPlay = false) {
  const draw = (p: Profile) => {
    h(`<div class="screen"><div class="panel narrow profile">
        <h2>${esc(p.username)}</h2>${profileHtml(p)}
        <div class="row gap">${withPlay ? '<button class="btn" id="go">Play</button>' : ''}<button class="btn ghost" id="locker">Locker</button></div>
        <div class="row between"><button class="link" id="back">Back</button><button class="link" id="out">Sign out</button></div>
      </div></div>`);
    $('#go')?.addEventListener('click', () => { S.name = p.username; modes(); });
    $('#locker').onclick = () => lockerScreen(() => profileScreen(back, withPlay));
    $('#out').onclick = async () => { await signOut(); title(); };
    $('#back').onclick = back;
  };
  const cur = currentProfile(); if (!cur) return back();
  draw(cur);
  const fresh = await refreshProfile();
  if (fresh && $('.profile')) draw(fresh);
}

function modes(err = '') {
  music.play('lobby');
  h(`<div class="screen">
      <div class="panel">
        <h2>Hi ${esc(S.name)}</h2>
        <div class="cards3">
          <button class="mode" id="host"><b>Host a room</b><span>Get a code to share with your friends</span></button>
          <div class="mode"><b>Join a room</b><span>Type the code your friend gave you</span>
            <div class="row"><input id="code" maxlength="4" placeholder="CODE"><button class="btn small" id="join">Join</button></div></div>
          <button class="mode" id="practice"><b>Practice</b><span>Try your moves against a bot</span></button>
        </div>
        ${err ? `<p class="error">${esc(err)}</p>` : ''}
        ${currentProfile() ? '<button class="btn ghost small" id="locker">Locker</button>' : '<p class="note">Make an account to unlock outfits, hats, frames and titles as your fighters level up.</p>'}
        <button class="link" id="back">Back</button>
      </div></div>`);
  $('#locker')?.addEventListener('click', () => lockerScreen(() => modes()));
  $('#host').onclick = hostRoom;
  $('#join').onclick = () => joinRoom(($('#code') as HTMLInputElement).value.trim().toUpperCase());
  ($('#code') as HTMLInputElement).onkeydown = e => { if (e.key === 'Enter') $('#join').click(); };
  $('#practice').onclick = practicePick;
  $('#back').onclick = () => (currentProfile() ? title() : account());
}

// ------------------------------------------------------------ hosting

const defaultSettings = (): Settings => ({ lives: 3, minutes: 10, friendlyFire: false, teams: false, practice: false, arena: 'random' });

async function hostRoom() {
  h(`<div class="screen"><div class="panel narrow"><h2>Opening a room…</h2></div></div>`);
  const net = new HostNet();
  const code = makeCode();
  try { await net.open(code); } catch (e: any) { net.close(); return modes('Could not open a room. Check your internet and try again.'); }
  S.host = net; S.mode = 'host'; S.localId = 0;
  S.lobby = { code, hostId: 0, settings: defaultSettings(), players: [{ id: 0, name: S.name, char: 'sam', team: 0, ready: true, xp: allXp(), cos: myCosmetics() }] };
  net.onHello = (id, name, xp, cos, v) => {
    // everyone needs the same version of the game, or matches go wrong in odd ways
    if ((v ?? 1) !== NET_VERSION) { net.send(id, { t: 'version', host: NET_VERSION }); return; }
    if (!S.lobby || S.lobby.players.length >= 5 || S.inMatch) { net.send(id, { t: 'full' }); return; }
    const used = new Set(S.lobby.players.map(p => p.char));
    const char = CHAR_IDS.find(c => !used.has(c)) ?? 'sam';
    S.lobby.players.push({ id, name: name.slice(0, 14), char, team: S.lobby.players.length % 2, ready: true, xp: cleanXp(xp), cos: cleanCosmetics(cos) });
    pushLobby();
  };
  net.onLeave = id => {
    if (!S.lobby) return;
    S.lobby.players = S.lobby.players.filter(p => p.id !== id);
    if (S.game) { const p = S.game.players.find(q => q.id === id); if (p && !p.out) { p.out = true; p.lives = 0; } }
    pushLobby();
  };
  net.onMsg = (id, m: ToHost) => {
    if (m.t === 'in' && Array.isArray(m.e)) {
      // each message repeats the last few steps: queue any we haven't had yet, in order
      const q = (S.inQ[id] ??= []);
      for (const e of [...m.e].sort((a, b) => a[0] - b[0])) if (e[0] > (S.inTop[id] ?? -1)) { q.push(e); S.inTop[id] = e[0]; }
    }
    else if (m.t === 'ping') { if (m.st) S.stats[id] = m.st; net.sendQuick(id, { t: 'pong', n: m.n }); }
    else if (m.t === 'pick' && S.lobby) { const p = S.lobby.players.find(q => q.id === id); if (p) p.char = m.char; pushLobby(); }
    else if (m.t === 'team' && S.lobby) { const p = S.lobby.players.find(q => q.id === id); if (p) p.team = m.team; pushLobby(); }
    else if (m.t === 'xp' && S.lobby) { const p = S.lobby.players.find(q => q.id === id); if (p) { p.xp = cleanXp(m.xp); if (m.cos) p.cos = cleanCosmetics(m.cos); } pushLobby(); }
  };
  lobbyScreen();
}

function pushLobby() {
  if (!S.host || !S.lobby) return;
  S.host.broadcast({ t: 'lobby', lobby: S.lobby });
  if (!S.inMatch) lobbyScreen();
}

// ------------------------------------------------------------ joining

async function joinRoom(code: string) {
  if (code.length !== 4) return modes('Codes are 4 letters long.');
  h(`<div class="screen"><div class="panel narrow"><h2>Joining ${esc(code)}…</h2></div></div>`);
  const net = new ClientNet();
  net.onMsg = (m: ToClient) => {
    if (m.t === 'welcome') S.localId = m.you;
    else if (m.t === 'lobby') { S.lobby = m.lobby; if (!S.inMatch) lobbyScreen(); }
    else if (m.t === 'start') {
      setStage(m.arena);
      const me = S.lobby?.players.find(p => p.id === S.localId);
      if (me && S.lobby) S.pred.start(S.localId, { name: me.name, char: me.char, team: me.team }, S.lobby.settings, m.arena);
      S.sentSteps = []; S.outSeq = 0;
      startMatchView(m.arena);
    }
    else if (m.t === 'snap') {
      // updates can arrive out of order now; events always play, but an older update never replaces a newer one
      if (!S.snap || m.s.frame > S.snap.frame) S.snap = m.s;
      S.buf.push(m.s); S.pendingEvents.push(...m.s.events);
      if (m.me && m.ack !== undefined && S.inMatch) S.pred.reconcile(m.s, m.me, m.ack);
    }
    else if (m.t === 'pong') { const at = S.pingAt.get(m.n); if (at !== undefined) { S.pingAt.delete(m.n); const r = performance.now() - at; S.my.ping = S.my.ping ? S.my.ping * 0.7 + r * 0.3 : r; } }
    else if (m.t === 'version') { net.close(); modes(m.host > NET_VERSION ? 'Your copy of the game is out of date. Refresh the page and join again.' : 'The host has an older copy of the game. Ask them to refresh the page and open a new room.'); }
    // back in the lobby: tell the room your new levels (an account's XP may take a moment to come back)
    else if (m.t === 'back') { endMatchView(); lobbyScreen(); setTimeout(() => S.client?.send({ t: 'xp', xp: allXp(), cos: myCosmetics() }), 1200); }
    else if (m.t === 'full') { net.close(); modes('That room is full or already playing.'); }
  };
  net.onClose = () => { if (S.mode === 'client') { endMatchView(); S.client = null; modes('The host left the room.'); } };
  try { await net.join(code, S.name, allXp(), myCosmetics()); } catch (e: any) { net.close(); return modes('Could not find that room. Check the code and try again.'); }
  S.client = net; S.mode = 'client';
}

// ------------------------------------------------------------ lobby

function lobbyScreen() {
  const L = S.lobby; if (!L) return;
  music.play('lobby');
  if (S.lobbyCount && L.players.length > S.lobbyCount) sfx('join');
  else if (S.lobbyCount && L.players.length < S.lobbyCount) sfx('leave');
  S.lobbyCount = L.players.length;
  const me = L.players.find(p => p.id === S.localId);
  const isHost = S.mode === 'host';
  const s = L.settings;
  h(`<div class="screen">
      <div class="panel wide">
        <div class="lobby-head">
          <div><h2>Room</h2><div class="code">${L.code}</div><p class="note">Share this code with your friends</p></div>
          <div class="players">${L.players.map(p => `
            <div class="lp" style="--pc:${CHARS[p.char].colour}">${face(p.char, 'lp-dot', lookOf(p.cos, p.char).frame)}
              <b>${esc(p.name)}</b>${titleTag(p.cos)}<span>${CHARS[p.char].name} · Lv ${levelOf(p.xp?.[p.char] ?? 0).level}${s.teams ? ' · Team ' + (p.team + 1) : ''}${p.id === L.hostId ? ' · host' : ''}</span></div>`).join('')}
          </div>
        </div>
        <h3>Arena</h3>
        <div class="arenas ${isHost ? '' : 'readonly'}">${arenaCards(s.arena ?? 'random', 'set')}</div>
        <h3>Pick your fighter</h3>
        ${me ? showcaseSlot(me.char) : ''}
        <div class="chars">${CHAR_IDS.map(c => charCard(c, me?.char === c)).join('')}</div>
        ${s.teams ? `<div class="row gap teams"><button class="btn small ${me?.team === 0 ? '' : 'ghost'}" data-team="0">Team 1</button><button class="btn small ${me?.team === 1 ? '' : 'ghost'}" data-team="1">Team 2</button></div>` : ''}
        <div class="settings ${isHost ? '' : 'readonly'}">
          ${setting('Lives', 'lives', [1, 2, 3, 4, 5], s.lives)}
          ${setting('Timer', 'minutes', [3, 5, 10, 15], s.minutes, ' min')}
          ${toggle('Teams', 'teams', s.teams)}
          ${toggle('Friendly fire', 'friendlyFire', s.friendlyFire)}
        </div>
        <div class="row between">
          <button class="link" id="leave">Leave</button>
          ${isHost ? `<button class="btn" id="start" ${L.players.length < 2 ? 'disabled' : ''}>${L.players.length < 2 ? 'Waiting for players' : 'Start match'}</button>` : `<span class="note">Waiting for the host to start</span>`}
        </div>
      </div></div>`);
  if (me) mountShowcase(me.char);
  ui.querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => { replayShowcase = true; pick(b.dataset.char as CharId); });
  ui.querySelectorAll<HTMLElement>('[data-team]').forEach(b => b.onclick = () => setTeam(Number(b.dataset.team)));
  if (isHost) {
    ui.querySelectorAll<HTMLElement>('[data-set]').forEach(b => b.onclick = () => {
      const k = b.dataset.set as keyof Settings; const v = b.dataset.val!;
      (L.settings as any)[k] = v === 'toggle' ? !(L.settings as any)[k] : k === 'arena' ? v : Number(v);
      pushLobby();
    });
    $('#start').onclick = hostStart;
  }
  $('#leave').onclick = leaveRoom;
}

// arena picker cards; only arenas whose look is finished are offered
const arenaCards = (cur: string, attr: 'set' | 'pick') => [...readyArenas(), 'random'].map(id => {
  const st = id === 'random' ? null : STAGES[id as ArenaId];
  const data = attr === 'set' ? `data-set="arena" data-val="${id}"` : `data-arena="${id}"`;
  return `<button class="arena ${cur === id ? 'on' : ''}" ${data} style="--ac:${st ? st.colour : '#ffd23f'}">
    <span class="arena-swatch">${st ? '' : '?'}</span><b>${st ? st.name : 'Random'}</b></button>`;
}).join('');

const charCard = (c: CharId, on: boolean) => {
  const d = CHARS[c];
  const st = d.stats;
  const bar = (n: string, v: number) => `<div class="stat"><span>${n}</span><i style="width:${v * 10}%"></i></div>`;
  return `<button class="char ${on ? 'on' : ''}" data-char="${c}" style="--pc:${d.colour}">
    ${face(c, 'char-face', lookFor(myCosmetics(), c).frame)}<b>${d.name}</b>${levelTag(c)}
    ${bar('Weight', st.weight)}${bar('Speed', st.speed)}${bar('Air', st.air)}${bar('Power', st.power)}${bar('Range', st.range)}</button>`;
};
// your level with a fighter, with a thin bar of how far through it you are
const levelTag = (c: CharId) => {
  const l = levelOf(fighterXp(c));
  return `<span class="lv"><span class="lv-n">Lv ${l.level}${l.max ? ' MAX' : ''}</span><i class="lv-bar"><i style="width:${Math.round(progress(l) * 100)}%"></i></i></span>`;
};
// XP someone else sent: only whole numbers for real fighters, within sensible bounds
const cleanXp = (xp?: Record<string, number>) => {
  const out: Record<string, number> = {};
  for (const c of CHAR_IDS) { const v = Number(xp?.[c]); if (Number.isFinite(v)) out[c] = Math.max(0, Math.min(1e6, Math.floor(v))); }
  return out;
};
// each fighter's profile picture, drawn from their model when the game starts
const face = (c: CharId, cls: string, frame = '') => {
  const icon = showcase?.icons.get(c);
  return `<span class="${cls}${frame ? ' fr fr-' + frame : ''}" style="--pc:${CHARS[c].colour}">${icon ? `<img src="${icon}" alt="">` : CHARS[c].name[0]}</span>`;
};
// someone's look for a fighter and their title, from what the room sent
const lookOf = (cos: unknown, c: CharId): FighterLook => lookFor(cleanCosmetics(cos), c);
const roomCos = (id: number): unknown => (S.mode === 'practice' ? (id === S.localId ? myCosmetics() : null) : S.lobby?.players.find(q => q.id === id)?.cos);
const titleTag = (cos: unknown) => { const t = titleName(cleanCosmetics(cos).title); return t ? `<i class="ptitle">${esc(t)}</i>` : ''; };
// the picked fighter doing their signature move above the character cards
let showcase: Showcase | null = null, shownChar: CharId | null = null, replayShowcase = false;
const showcaseSlot = (c: CharId) => `<div class="showcase" id="showcase" style="--pc:${CHARS[c].colour}"><span class="sc-name">${CHARS[c].name}</span></div>`;
function mountShowcase(c: CharId, look = lookFor(myCosmetics(), c)) {
  const slot = document.getElementById('showcase');
  if (!slot || !showcase) return;
  slot.prepend(showcase.canvas);
  // a new fighter or a fresh pick replays the move; a change of outfit or hat just redresses them
  showcase.show(c, CHARS[c].colour, look, c !== shownChar || replayShowcase);
  shownChar = c;
  replayShowcase = false;
}
const setting = (label: string, key: string, opts: number[], cur: number, suf = '') =>
  `<div class="set"><span>${label}</span><div class="seg">${opts.map(o => `<button class="${o === cur ? 'on' : ''}" data-set="${key}" data-val="${o}">${o}${suf}</button>`).join('')}</div></div>`;
const toggle = (label: string, key: string, on: boolean) =>
  `<div class="set"><span>${label}</span><div class="seg"><button class="${on ? 'on' : ''}" data-set="${key}" data-val="toggle">${on ? 'On' : 'Off'}</button></div></div>`;

function pick(c: CharId) {
  if (S.mode === 'host' && S.lobby) { S.lobby.players[0].char = c; pushLobby(); }
  else if (S.client) { S.client.send({ t: 'pick', char: c }); }
}
function setTeam(t: number) {
  if (S.mode === 'host' && S.lobby) { S.lobby.players[0].team = t; pushLobby(); }
  else S.client?.send({ t: 'team', team: t });
}

function leaveRoom() {
  S.host?.close(); S.client?.close(); S.host = null; S.client = null; S.lobby = null; S.game = null;
  endMatchView(); modes();
}

function hostStart() {
  const L = S.lobby!;
  const arena = pickArena(L.settings.arena ?? 'random');
  S.game = createGame(L.players.map(p => ({ id: p.id, name: p.name, char: p.char, team: p.team })), { ...L.settings, arena });
  S.inQ = {}; S.inTop = {}; S.inHeld = {}; S.ack = {}; S.stats = {};
  S.host!.broadcast({ t: 'start', arena });
  startMatchView(arena);
}

// ------------------------------------------------------------ practice

function practicePick() {
  let mine: CharId = 'sam', bot: CharId = 'devan', arenaChoice = 'random';
  const draw = () => h(`<div class="screen"><div class="panel wide">
      <h2>Practice</h2><h3>Your fighter</h3>
      ${showcaseSlot(mine)}
      <div class="chars" id="mine">${CHAR_IDS.map(c => charCard(c, c === mine)).join('')}</div>
      <h3>Bot fighter</h3>
      <div class="chars small" id="bot">${CHAR_IDS.map(c => charCard(c, c === bot)).join('')}</div>
      <h3>Arena</h3><div class="arenas" id="arenas">${arenaCards(arenaChoice, 'pick')}</div>
      <div class="row between"><button class="link" id="back">Back</button><button class="btn" id="go">Start practice</button></div>
    </div></div>`);
  const bind = () => {
    mountShowcase(mine);
    $('#mine').querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => { mine = b.dataset.char as CharId; replayShowcase = true; draw(); bind(); });
    $('#bot').querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => { bot = b.dataset.char as CharId; draw(); bind(); });
    $('#arenas').querySelectorAll<HTMLElement>('[data-arena]').forEach(b => b.onclick = () => { arenaChoice = b.dataset.arena!; draw(); bind(); });
    $('#back').onclick = () => modes();
    $('#go').onclick = () => {
      S.mode = 'practice'; S.localId = 0;
      const arena = pickArena(arenaChoice);
      S.game = createGame([{ id: 0, name: S.name, char: mine, team: 0 }, { id: 1, name: 'Bot', char: bot, team: 1, bot: true }],
        { lives: 3, minutes: 10, friendlyFire: false, teams: false, practice: true, arena });
      startMatchView(arena);
    };
  };
  draw(); bind();
}

// ------------------------------------------------------------ match view

function startMatchView(arena: ArenaId = 'garden') {
  S.inMatch = true; S.snap = null; S.prevSnap = null; S.buf.clear(); S.pendingEvents = []; S.paused = false;
  view.clearPlayers();
  // everyone's outfits and hats: the room's looks online, just yours in practice
  const looks = new Map<number, Cosmetics>();
  if (S.mode !== 'practice' && S.lobby) for (const p of S.lobby.players) looks.set(p.id, cleanCosmetics(p.cos));
  else looks.set(S.localId, myCosmetics());
  view.setLooks(looks);
  view.setArena(arena);
  director.reset();
  music.play(arena === 'club' ? 'club' : arena === 'snow' ? 'snow' : arena === 'living' ? 'living' : 'match');
  sfx('start');
  h(`<div class="match"><div class="esc-hint">Tab for menu</div><div class="netstat" id="netstat"></div></div>`);
  S.hud = new Hud($('.match'), S.localId, (id, c) => face(c, 'pcard-pic', lookFor(looks.get(id), c).frame));
  input.enable(true);
}

function endMatchView() {
  // the menus always sit over the garden
  setStage('garden'); view?.setArena('garden');
  S.inMatch = false; S.paused = false; input.enable(false);
  S.hud?.destroy(); S.hud = null; S.snap = null; S.game = null; S.pred.stop();
  director.reset();
  view?.clearPlayers();
}

function showResults(snap: Snap) {
  if ($('.results')) return;
  const me = snap.players.find(p => p.id === S.localId);
  let xpBox = '';
  let levelled = false;
  if (me && !snap.practice) {
    const won = snap.teams ? snap.winner === `Team ${me.team + 1}` : snap.winner === me.name;
    const before = fighterXp(me.char), gain = matchXp(won, me.kos);
    if (currentProfile()) recordMatch(won, me.kos, me.char); else addGuestXp(me.char, gain);
    const a = levelOf(before), b = levelOf(before + gain);
    levelled = b.level > a.level;
    const parts = [`+60 played`, won ? '+40 win' : '', me.kos ? `+${Math.min(5, me.kos) * 10} KOs` : ''].filter(Boolean).join(' · ');
    xpBox = `<div class="xpbox" style="--pc:${CHARS[me.char].colour}">
      ${face(me.char, 'lp-dot', lookFor(myCosmetics(), me.char).frame)}
      <div class="xp-main"><div class="xp-top"><b>${CHARS[me.char].name}</b><span class="xp-lv">Lv ${b.level}${b.max ? ' MAX' : ''}</span>
        ${levelled ? `<span class="xp-up">Level up!</span>` : ''}<span class="xp-gain">+${gain} XP</span></div>
        <i class="xp-bar"><i id="xpfill" style="width:${levelled ? 0 : Math.round(progress(a) * 100)}%" data-to="${Math.round(progress(b) * 100)}"></i></i>
        <div class="xp-note">${parts}${b.max ? '' : ` · ${b.need - b.into} XP to Lv ${Math.min(MAX_LEVEL, b.level + 1)}`}</div></div></div>`;
  }
  const rows = [...snap.players].sort((a, b) => b.lives - a.lives || b.kos - a.kos)
    .map(p => `<tr><td>${face(p.char, 'lp-dot', lookOf(roomCos(p.id), p.char).frame)} ${esc(p.name)}${titleTag(roomCos(p.id))}</td><td>${p.kos}</td><td>${p.lives}</td></tr>`).join('');
  const el = document.createElement('div');
  el.className = 'results';
  el.innerHTML = `<div class="panel narrow"><h2>${esc(snap.winner)} wins!</h2>
    ${xpBox}
    <table><tr><th>Player</th><th>KOs</th><th>Lives left</th></tr>${rows}</table>
    ${S.mode === 'host' ? '<button class="btn" id="again">Back to lobby</button>' : '<p class="note">Waiting for the host</p>'}</div>`;
  $('.match').appendChild(el);
  // fill the XP bar up to where you are now
  const fill = el.querySelector<HTMLElement>('#xpfill');
  if (fill) setTimeout(() => { fill.style.width = fill.dataset.to + '%'; if (levelled) sfx('levelUp'); }, 450);
  const again = el.querySelector('#again') as HTMLElement | null;
  if (again) again.onclick = () => { if (S.lobby) { S.lobby.players[0].xp = allXp(); S.lobby.players[0].cos = myCosmetics(); } S.host!.broadcast({ t: 'back' }); endMatchView(); lobbyScreen(); pushLobby(); };
}

// Tab (or Esc) opens the match menu. Practice pauses; online matches keep going for everyone else.
function toggleMenu() {
  if (!S.inMatch || $('.results')) return;
  const ex = $('.pause');
  if (ex) { ex.remove(); input.enable(true); S.paused = false; sfx('back'); return; }
  input.enable(false);
  S.paused = S.mode === 'practice';
  sfx('click');
  const el = document.createElement('div');
  el.className = 'pause';
  const main = () => {
    el.innerHTML = `<div class="panel narrow menu">
      <h2>${S.paused ? 'Paused' : 'Menu'}</h2>
      <button class="btn" id="resume">Resume</button>
      <button class="btn ghost" id="opts">Settings</button>
      <button class="btn ghost danger" id="quit">Leave match</button>
      <p class="note">${S.paused ? 'Practice is paused while this is open.' : 'The match keeps going while this is open.'}</p></div>`;
    (el.querySelector('#resume') as HTMLElement).onclick = toggleMenu;
    (el.querySelector('#opts') as HTMLElement).onclick = opts;
    (el.querySelector('#quit') as HTMLElement).onclick = () => {
      sfx('leave');
      if (S.mode === 'practice') { endMatchView(); modes(); } else leaveRoom();
    };
    (el.querySelector('#resume') as HTMLElement).focus();
  };
  const opts = () => {
    el.innerHTML = `<div class="panel narrow"><h2>Settings</h2>${settingsHtml()}<button class="btn" id="back">Back</button></div>`;
    bindSettings(el);
    (el.querySelector('#back') as HTMLElement).onclick = main;
  };
  main();
  $('.match').appendChild(el);
}
window.addEventListener('keydown', e => {
  if (e.key === 'Tab' || e.key === 'Escape') {
    if (S.inMatch) { e.preventDefault(); if (!e.repeat) toggleMenu(); }
  }
});

// sounds for every button and the first click that allows audio at all
let lastHover: Element | null = null;
ui.addEventListener('pointerover', e => {
  const b = (e.target as HTMLElement).closest('button, .char, summary');
  if (b && b !== lastHover && !(b as HTMLButtonElement).disabled) sfx('hover');
  lastHover = b;
});
ui.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button, summary') as HTMLElement | null;
  if (!b || (b as HTMLButtonElement).disabled) return;
  if (b.closest('.pause')) return; // the menu plays its own sounds
  if (b.classList.contains('char')) sfx('pick', { p: 0.9 + CHAR_IDS.indexOf(b.dataset.char as CharId) * 0.06 });
  else if (b.classList.contains('link')) sfx('back');
  else sfx('click');
});
const unlock = () => engine.unlock();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

// ------------------------------------------------------------ loop

let last = performance.now(), simLast = performance.now(), acc = 0, cacc = 0, hudTick = 0, sinceSnap = 0, lastPing = 0, lastRelay = 0;
const STEP = 1 / 60;
// movement keys are never merged into another step; jumps and attacks are, so they are never lost
const TAPS = ~(B.LEFT | B.RIGHT);

/** Host: the next step of a friend's keys. One step per frame, in order; if a few have bunched up the
 *  oldest are folded into the next (keeping their presses), and if none has come the held keys carry on. */
function nextKeys(id: number): number {
  const q = S.inQ[id];
  if (!q || !q.length) return S.inHeld[id] ?? 0;
  while (q.length > 2) { const old = q.shift()!; q[0] = [q[0][0], q[0][1] | (old[1] & TAPS), q[0][2]]; }
  const e = q.shift()!;
  S.inHeld[id] = e[2]; S.ack[id] = e[0];
  return e[1];
}

// Runs the match and sends input. Called from the draw loop and from a worker
// timer, so the host keeps the match going for everyone even when its tab is hidden.
function simulate(now: number) {
  const dt = Math.min(0.1, (now - simLast) / 1000); simLast = now;
  const drawing = !document.hidden;
  if (S.inMatch && S.game && (S.mode === 'host' || S.mode === 'practice') && !S.paused) {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const inputs: Record<number, number> = { [S.localId]: input.get() };
      if (S.mode === 'host') for (const p of S.game.players) if (p.id !== S.localId) inputs[p.id] = nextKeys(p.id);
      if (S.mode === 'practice') for (const p of S.game.players) if (p.bot) inputs[p.id] = botInput(S.game, p);
      S.prevSnap = S.snap;
      step(S.game, inputs);
      input.consume();
      S.snap = snapshot(S.game, []);
      if (drawing) S.pendingEvents.push(...S.game.events);
      if (S.mode === 'host') {
        S.pendingEventsNet.push(...S.game.events);
        if (++sinceSnap >= 2) {
          sinceSnap = 0;
          const evs = S.pendingEventsNet; S.pendingEventsNet = [];
          const g = S.game;
          S.host!.broadcastSnap(snapshot(g, evs), id => ({ me: g.players.find(p => p.id === id), ack: S.ack[id] }));
        }
      }
    }
    if (!S.snap) S.snap = snapshot(S.game, []);
  } else acc = 0;
  if (S.inMatch && S.mode === 'client' && S.client) {
    // friends: 60 steps a second, each one sent with the three before it and run on your own fighter straight away
    cacc = Math.min(cacc + dt, 0.1);
    while (cacc >= STEP) {
      cacc -= STEP;
      const e: InStep = [++S.outSeq, input.get(), input.held()];
      input.consume();
      S.sentSteps.push(e); if (S.sentSteps.length > 4) S.sentSteps.shift();
      S.client.sendFast({ t: 'in', e: S.sentSteps });
      S.pred.record(e[0], e[1]);
    }
    if (now - lastPing > 1000) {
      lastPing = now; S.pingAt.set(++S.pingN, now);
      if (S.pingAt.size > 10) S.pingAt.delete(S.pingAt.keys().next().value!);
      S.client.sendFast({ t: 'ping', n: S.pingN, st: { ping: Math.round(S.my.ping), fps: Math.round(S.my.fps), relay: S.my.relay } });
    }
    if (now - lastRelay > 5000) { lastRelay = now; viaRelay(S.client.fast).then(r => { S.my.relay = r; }); }
  } else cacc = 0;
  if (!drawing) S.pendingEvents = [];
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (dt > 0) S.my.fps += (1 / dt - S.my.fps) * 0.05;
  simulate(now);
  if (S.inMatch && S.snap) {
    for (const e of S.pendingEvents) if (e.k === 'ult' && S.hud) {
      const p = S.snap.players.find(q => q.id === e.who);
      if (p) S.hud.cutIn(p.eff, p.name);
    }
    const smooth = S.mode === 'client' ? (S.buf.sample(dt, S.localId, S.pred.view(S.paused ? 0 : dt)) ?? S.snap) : blendFrames(S.prevSnap, S.snap, acc / STEP);
    const snap = { ...smooth, events: S.pendingEvents };
    director.update(S.snap, S.pendingEvents, S.localId, S.paused ? 0 : dt);
    view.update(snap, S.paused ? 0 : dt, S.localId);
    S.pendingEvents = [];
    if (S.hud && ++hudTick % 3 === 0) S.hud.update(S.snap);
    if (hudTick % 30 === 0) netReadout();
    if (S.snap.over) showResults(S.snap);
  } else view.update(null, dt, S.localId);
  requestAnimationFrame(frame);
}

// A small readout in the corner of online matches: your ping and frame rate, and on the host everyone's.
// "Relay" means the link goes through a relay server instead of straight between the two computers.
function netReadout() {
  const el = document.getElementById('netstat'); if (!el) return;
  const fmt = (st: NetStat) => `<b class="${st.ping > 120 ? 'bad' : ''}">${st.ping ? Math.round(st.ping) + 'ms' : '…'}</b> <b class="${st.fps < 45 ? 'bad' : ''}">${Math.round(st.fps)} fps</b>${st.relay ? ' <i>relay</i>' : ''}`;
  if (S.mode === 'client') el.innerHTML = fmt(S.my);
  else if (S.mode === 'host' && S.lobby) el.innerHTML = `<div>You <b class="${S.my.fps < 45 ? 'bad' : ''}">${Math.round(S.my.fps)} fps</b></div>` +
    S.lobby.players.filter(p => p.id !== S.localId).map(p => `<div>${esc(p.name)} ${S.stats[p.id] ? fmt(S.stats[p.id]) : '…'}</div>`).join('');
  else el.innerHTML = '';
}

// Worker timers keep ticking in a background tab, unlike requestAnimationFrame.
function startTicker() {
  try {
    const src = 'setInterval(() => postMessage(0), 16);';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = () => { if (document.hidden) simulate(performance.now()); };
  } catch { /* no workers, the draw loop still runs the match while visible */ }
}


const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);

// ------------------------------------------------------------ boot

async function boot() {
  if (new URLSearchParams(location.search).has('debug')) (window as any).__bc = S;
  h(`<div class="screen title"><h1 class="logo">BOX<br>CREW</h1><div class="loading"><i id="bar"></i></div><p class="tag">Loading the garden…</p></div>`);
  const assets = await loadAssets(f => { const b = document.getElementById('bar'); if (b) b.style.width = Math.round(f * 100) + '%'; });
  view = new View(canvas, assets);
  showcase = new Showcase(assets);
  const prof = await restore();
  if (prof) S.name = prof.username;
  if ((window as any).__bc) { Object.assign(window as any, { __view: view, __audio: engine, __music: music, __fakeProfile: (p: Profile) => { debugSetProfile(p); S.name = p.username; }, __locker: (c?: CharId) => lockerScreen(title, c), __modes: () => modes() }); }
  requestAnimationFrame(frame);
  startTicker();
  title();
}
boot().catch(e => { h(`<div class="screen"><div class="panel narrow"><h2>Something went wrong</h2><p class="note">${esc(String(e))}</p></div></div>`); console.error(e); });
