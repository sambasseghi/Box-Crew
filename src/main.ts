import './style.css';
import { loadAssets } from './render/assets';
import { View } from './render/view';
import { input } from './input';
import { Hud } from './ui/hud';
import { CHARS, CHAR_IDS, CharId } from './game/defs';
import { Game, createGame, step, botInput, Settings, GameEvent } from './game/sim';
import { snapshot, Snap } from './game/snapshot';
import { HostNet, ClientNet, makeCode, LobbyState, LobbyPlayer, ToClient, ToHost } from './net/net';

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
  pendingEvents: [] as GameEvent[],
  pendingEventsNet: [] as GameEvent[],
  remoteInputs: {} as Record<number, number>,
  localId: 0,
  hud: null as Hud | null,
  inMatch: false,
  lastSent: -1,
  sendTick: 0,
};

const h = (html: string) => { ui.innerHTML = html; };
const $ = <T extends HTMLElement>(sel: string) => ui.querySelector(sel) as T;

// ------------------------------------------------------------ screens

function title() {
  S.mode = 'menu'; S.inMatch = false; input.enable(false);
  h(`<div class="screen title">
      <h1 class="logo">BOX<br>CREW</h1>
      <p class="tag">A back garden brawl for up to five friends</p>
      <button class="btn big" id="play">Play</button>
    </div>`);
  $('#play').onclick = account;
}

function account() {
  h(`<div class="screen">
      <div class="panel narrow">
        <h2>Who's playing?</h2>
        <div class="row gap">
          <button class="btn ghost" id="signin">Sign in</button>
          <button class="btn ghost" id="create">Create account</button>
        </div>
        <p class="note" id="acct-note">Accounts save your stats, levels and cosmetics. They're coming soon.</p>
        <div class="divider"><span>or</span></div>
        <label class="field">Guest name<input id="name" maxlength="14" value="${S.name}"></label>
        <button class="btn" id="guest">Play as guest</button>
        <button class="link" id="back">Back</button>
      </div></div>`);
  const soon = () => { $('#acct-note').classList.add('flash'); setTimeout(() => $('#acct-note')?.classList.remove('flash'), 600); };
  $('#signin').onclick = soon; $('#create').onclick = soon;
  $('#guest').onclick = () => {
    const v = ($('#name') as HTMLInputElement).value.trim();
    if (v) { S.name = v; localStorage.setItem('bc-name', v); }
    modes();
  };
  $('#back').onclick = title;
}

function modes(err = '') {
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
        <button class="link" id="back">Back</button>
      </div></div>`);
  $('#host').onclick = hostRoom;
  $('#join').onclick = () => joinRoom(($('#code') as HTMLInputElement).value.trim().toUpperCase());
  ($('#code') as HTMLInputElement).onkeydown = e => { if (e.key === 'Enter') $('#join').click(); };
  $('#practice').onclick = practicePick;
  $('#back').onclick = account;
}

// ------------------------------------------------------------ hosting

const defaultSettings = (): Settings => ({ lives: 3, minutes: 10, friendlyFire: false, teams: false, practice: false });

async function hostRoom() {
  h(`<div class="screen"><div class="panel narrow"><h2>Opening a room…</h2></div></div>`);
  const net = new HostNet();
  const code = makeCode();
  try { await net.open(code); } catch (e: any) { net.close(); return modes('Could not open a room. Check your internet and try again.'); }
  S.host = net; S.mode = 'host'; S.localId = 0;
  S.lobby = { code, hostId: 0, settings: defaultSettings(), players: [{ id: 0, name: S.name, char: 'sam', team: 0, ready: true }] };
  net.onHello = (id, name) => {
    if (!S.lobby || S.lobby.players.length >= 5 || S.inMatch) { net.send(id, { t: 'full' }); return; }
    const used = new Set(S.lobby.players.map(p => p.char));
    const char = CHAR_IDS.find(c => !used.has(c)) ?? 'sam';
    S.lobby.players.push({ id, name: name.slice(0, 14), char, team: S.lobby.players.length % 2, ready: true });
    pushLobby();
  };
  net.onLeave = id => {
    if (!S.lobby) return;
    S.lobby.players = S.lobby.players.filter(p => p.id !== id);
    if (S.game) { const p = S.game.players.find(q => q.id === id); if (p && !p.out) { p.out = true; p.lives = 0; } }
    pushLobby();
  };
  net.onMsg = (id, m: ToHost) => {
    if (m.t === 'in') S.remoteInputs[id] = m.i;
    else if (m.t === 'pick' && S.lobby) { const p = S.lobby.players.find(q => q.id === id); if (p) p.char = m.char; pushLobby(); }
    else if (m.t === 'team' && S.lobby) { const p = S.lobby.players.find(q => q.id === id); if (p) p.team = m.team; pushLobby(); }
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
    else if (m.t === 'start') startMatchView();
    else if (m.t === 'snap') { S.snap = m.s; S.pendingEvents.push(...m.s.events); }
    else if (m.t === 'back') { endMatchView(); lobbyScreen(); }
    else if (m.t === 'full') { net.close(); modes('That room is full or already playing.'); }
  };
  net.onClose = () => { if (S.mode === 'client') { endMatchView(); S.client = null; modes('The host left the room.'); } };
  try { await net.join(code, S.name); } catch (e: any) { net.close(); return modes('Could not find that room. Check the code and try again.'); }
  S.client = net; S.mode = 'client';
}

// ------------------------------------------------------------ lobby

function lobbyScreen() {
  const L = S.lobby; if (!L) return;
  const me = L.players.find(p => p.id === S.localId);
  const isHost = S.mode === 'host';
  const s = L.settings;
  h(`<div class="screen">
      <div class="panel wide">
        <div class="lobby-head">
          <div><h2>Room</h2><div class="code">${L.code}</div><p class="note">Share this code with your friends</p></div>
          <div class="players">${L.players.map(p => `
            <div class="lp" style="--pc:${CHARS[p.char].colour}"><span class="lp-dot">${CHARS[p.char].name[0]}</span>
              <b>${esc(p.name)}</b><span>${CHARS[p.char].name}${s.teams ? ' · Team ' + (p.team + 1) : ''}${p.id === L.hostId ? ' · host' : ''}</span></div>`).join('')}
          </div>
        </div>
        <h3>Pick your fighter</h3>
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
  ui.querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => pick(b.dataset.char as CharId));
  ui.querySelectorAll<HTMLElement>('[data-team]').forEach(b => b.onclick = () => setTeam(Number(b.dataset.team)));
  if (isHost) {
    ui.querySelectorAll<HTMLElement>('[data-set]').forEach(b => b.onclick = () => {
      const k = b.dataset.set as keyof Settings; const v = b.dataset.val!;
      (L.settings as any)[k] = v === 'toggle' ? !(L.settings as any)[k] : Number(v);
      pushLobby();
    });
    $('#start').onclick = hostStart;
  }
  $('#leave').onclick = leaveRoom;
}

const charCard = (c: CharId, on: boolean) => {
  const d = CHARS[c];
  const st = d.stats;
  const bar = (n: string, v: number) => `<div class="stat"><span>${n}</span><i style="width:${v * 10}%"></i></div>`;
  return `<button class="char ${on ? 'on' : ''}" data-char="${c}" style="--pc:${d.colour}">
    <div class="char-face">${d.name[0]}</div><b>${d.name}</b>
    ${bar('Weight', st.weight)}${bar('Speed', st.speed)}${bar('Air', st.air)}${bar('Power', st.power)}${bar('Range', st.range)}</button>`;
};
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
  S.game = createGame(L.players.map(p => ({ id: p.id, name: p.name, char: p.char, team: p.team })), { ...L.settings });
  S.remoteInputs = {};
  S.host!.broadcast({ t: 'start' });
  startMatchView();
}

// ------------------------------------------------------------ practice

function practicePick() {
  let mine: CharId = 'sam', bot: CharId = 'devan';
  const draw = () => h(`<div class="screen"><div class="panel wide">
      <h2>Practice</h2><h3>Your fighter</h3>
      <div class="chars" id="mine">${CHAR_IDS.map(c => charCard(c, c === mine)).join('')}</div>
      <h3>Bot fighter</h3>
      <div class="chars small" id="bot">${CHAR_IDS.map(c => charCard(c, c === bot)).join('')}</div>
      <div class="row between"><button class="link" id="back">Back</button><button class="btn" id="go">Start practice</button></div>
    </div></div>`);
  const bind = () => {
    $('#mine').querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => { mine = b.dataset.char as CharId; draw(); bind(); });
    $('#bot').querySelectorAll<HTMLElement>('[data-char]').forEach(b => b.onclick = () => { bot = b.dataset.char as CharId; draw(); bind(); });
    $('#back').onclick = () => modes();
    $('#go').onclick = () => {
      S.mode = 'practice'; S.localId = 0;
      S.game = createGame([{ id: 0, name: S.name, char: mine, team: 0 }, { id: 1, name: 'Bot', char: bot, team: 1, bot: true }],
        { lives: 3, minutes: 10, friendlyFire: false, teams: false, practice: true });
      startMatchView();
    };
  };
  draw(); bind();
}

// ------------------------------------------------------------ match view

function startMatchView() {
  S.inMatch = true; S.snap = null; S.pendingEvents = [];
  view.clearPlayers();
  h(`<div class="match"><div class="esc-hint">Esc for controls</div></div>`);
  S.hud = new Hud($('.match'), S.localId);
  input.enable(true);
}

function endMatchView() {
  S.inMatch = false; input.enable(false);
  S.hud?.destroy(); S.hud = null; S.snap = null; S.game = null;
  view?.clearPlayers();
}

function showResults(snap: Snap) {
  if ($('.results')) return;
  const rows = [...snap.players].sort((a, b) => b.lives - a.lives || b.kos - a.kos)
    .map(p => `<tr><td><span class="lp-dot" style="--pc:${CHARS[p.char].colour}">${CHARS[p.char].name[0]}</span> ${esc(p.name)}</td><td>${p.kos}</td><td>${p.lives}</td></tr>`).join('');
  const el = document.createElement('div');
  el.className = 'results';
  el.innerHTML = `<div class="panel narrow"><h2>${esc(snap.winner)} wins!</h2>
    <table><tr><th>Player</th><th>KOs</th><th>Lives left</th></tr>${rows}</table>
    ${S.mode === 'host' ? '<button class="btn" id="again">Back to lobby</button>' : '<p class="note">Waiting for the host</p>'}</div>`;
  $('.match').appendChild(el);
  const again = el.querySelector('#again') as HTMLElement | null;
  if (again) again.onclick = () => { S.host!.broadcast({ t: 'back' }); endMatchView(); lobbyScreen(); };
}

function togglePause() {
  if (!S.inMatch) return;
  const ex = $('.pause');
  if (ex) { ex.remove(); input.enable(true); return; }
  input.enable(false);
  const el = document.createElement('div');
  el.className = 'pause';
  el.innerHTML = `<div class="panel narrow"><h2>Controls</h2>
    <table class="keys">
      <tr><td>Move</td><td>A D or arrows</td></tr><tr><td>Jump</td><td>W, Up or Space</td></tr>
      <tr><td>Drop through / fast fall</td><td>S or Down</td></tr><tr><td>Light attack</td><td>J</td></tr>
      <tr><td>Heavy attack</td><td>K</td></tr><tr><td>Special</td><td>L</td></tr>
      <tr><td>Ultimate</td><td>U</td></tr><tr><td>Dodge</td><td>Shift</td></tr></table>
    <p class="note">The match keeps going while this is open.</p>
    <div class="row between"><button class="link" id="quit">Leave match</button><button class="btn" id="resume">Resume</button></div></div>`;
  $('.match').appendChild(el);
  (el.querySelector('#resume') as HTMLElement).onclick = togglePause;
  (el.querySelector('#quit') as HTMLElement).onclick = () => { if (S.mode === 'practice') { endMatchView(); modes(); } else leaveRoom(); };
}
window.addEventListener('keydown', e => { if (e.key === 'Escape') togglePause(); });

// ------------------------------------------------------------ loop

let last = performance.now(), simLast = performance.now(), acc = 0, hudTick = 0, sinceSnap = 0;
const STEP = 1 / 60;

// Runs the match and sends input. Called from the draw loop and from a worker
// timer, so the host keeps the match going for everyone even when its tab is hidden.
function simulate(now: number) {
  const dt = Math.min(0.1, (now - simLast) / 1000); simLast = now;
  const drawing = !document.hidden;
  if (S.inMatch && S.game && (S.mode === 'host' || S.mode === 'practice')) {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const inputs: Record<number, number> = { ...S.remoteInputs, [S.localId]: input.get() };
      if (S.mode === 'practice') for (const p of S.game.players) if (p.bot) inputs[p.id] = botInput(S.game, p);
      step(S.game, inputs);
      if (drawing) S.pendingEvents.push(...S.game.events);
      if (S.mode === 'host') {
        S.pendingEventsNet.push(...S.game.events);
        if (++sinceSnap >= 2) {
          sinceSnap = 0;
          const evs = S.pendingEventsNet; S.pendingEventsNet = [];
          S.host!.broadcast({ t: 'snap', s: snapshot(S.game, evs) });
        }
      }
    }
    S.snap = snapshot(S.game, []);
  } else acc = 0;
  if (S.inMatch && S.mode === 'client' && S.client) {
    const i = input.get();
    if (i !== S.lastSent || ++S.sendTick >= 6) { S.client.send({ t: 'in', i }); S.lastSent = i; S.sendTick = 0; }
  }
  if (!drawing) S.pendingEvents = [];
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  simulate(now);
  if (S.inMatch && S.snap) {
    const snap = { ...S.snap, events: S.pendingEvents };
    view.update(snap, dt, S.localId);
    S.pendingEvents = [];
    if (S.hud && ++hudTick % 3 === 0) S.hud.update(S.snap);
    if (S.snap.over) showResults(S.snap);
  } else view.update(null, dt, S.localId);
  requestAnimationFrame(frame);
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
  if ((window as any).__bc) (window as any).__view = view;
  requestAnimationFrame(frame);
  startTicker();
  title();
}
boot().catch(e => { h(`<div class="screen"><div class="panel narrow"><h2>Something went wrong</h2><p class="note">${esc(String(e))}</p></div></div>`); console.error(e); });
