import Peer, { DataConnection, PeerOptions } from 'peerjs';

import { ArenaId } from '../game/stage';
import { CharId } from '../game/defs';
import { Settings } from '../game/sim';
import { Snap } from '../game/snapshot';
import type { Player } from '../game/sim';

/** Goes up whenever the messages below change, so a friend on an old copy of the game is told to refresh. */
export const NET_VERSION = 2;

// The free PeerJS cloud server is used by default. For local testing a private
// server can be set with ?peer=host:port in the page address.
function peerOpts(): PeerOptions {
  const custom = new URLSearchParams(location.search).get('peer');
  if (!custom) return { debug: 0 };
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: false, debug: 0 };
}

// Peer to peer: the host's browser runs the match, everyone else sends inputs and draws what the host sends back.

export interface LobbyPlayer { id: number; name: string; char: CharId; team: number; ready: boolean; xp?: Record<string, number>; cos?: unknown }
export interface LobbyState { code: string; players: LobbyPlayer[]; settings: Settings; hostId: number }

/** One step of a friend's keys: [step number, keys including quick taps, keys held down]. */
export type InStep = [number, number, number];
/** How a friend's game is running, for the readout: ping in ms, frames a second, through a relay server. */
export interface NetStat { ping: number; fps: number; relay: boolean }

export type ToHost =
  | { t: 'hello'; name: string; xp?: Record<string, number>; cos?: unknown; v?: number }
  | { t: 'pick'; char: CharId }
  | { t: 'team'; team: number }
  | { t: 'xp'; xp: Record<string, number>; cos?: unknown }
  // the last few steps of keys every time, so a lost packet costs nothing
  | { t: 'in'; e: InStep[] }
  | { t: 'ping'; n: number; st?: NetStat };

export type ToClient =
  | { t: 'welcome'; you: number }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'start'; arena: ArenaId }
  // me: your own fighter in full and ack: the last step of your keys the host has used, so your game can run ahead
  | { t: 'snap'; s: Snap; me?: Player; ack?: number }
  | { t: 'pong'; n: number; stats?: Record<number, NetStat> }
  | { t: 'back' }
  | { t: 'full' }
  | { t: 'version'; host: number };

const PREFIX = 'boxcrew-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// Two connections per friend. The control one is reliable and in order, for the lobby and match start.
// The fast one carries match updates and keys. PeerJS's own "unreliable" setting still resends lost
// packets, and on a busy connection those resends pile up until everything arrives seconds late.
// So on top of it both sides open a channel of their own that never resends: a lost update is
// simply replaced by the next one. Messages on it are plain JSON text.

const QUICK_ID = 50;
/** The never-resend channel, opened on the same link as the fast connection, by both sides at once. */
function openQuick(conn: DataConnection): RTCDataChannel | null {
  try {
    const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
    if (!pc) return null;
    return pc.createDataChannel('quick', { negotiated: true, id: QUICK_ID, ordered: false, maxRetransmits: 0 });
  } catch { return null; }
}
// past this much waiting to go out, a match update is skipped rather than queued behind the others
const BACKED_UP = 24 * 1024;

/** Whether the link runs through a relay server rather than straight between the two computers. */
export async function viaRelay(conn: DataConnection | null): Promise<boolean> {
  const pc = (conn as unknown as { peerConnection?: RTCPeerConnection } | null)?.peerConnection;
  if (!pc) return false;
  try {
    const stats = await pc.getStats();
    let pair: any = null;
    stats.forEach((r: any) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
    if (!pair) stats.forEach((r: any) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (!pair) return false;
    const l = stats.get(pair.localCandidateId), rm = stats.get(pair.remoteCandidateId);
    return l?.candidateType === 'relay' || rm?.candidateType === 'relay';
  } catch { return false; }
}

// ?lag=120&loss=10 on a friend's page holds back their fast messages and drops some, for testing at home
const q0 = new URLSearchParams(location.search);
const LAG = Number(q0.get('lag')) || 0, LOSS = (Number(q0.get('loss')) || 0) / 100;
function laggy(fn: () => void) {
  if (LOSS && Math.random() < LOSS) return;
  if (LAG) setTimeout(fn, LAG / 2 * (0.8 + Math.random() * 0.4)); else fn();
}

export class HostNet {
  peer!: Peer;
  conns = new Map<number, DataConnection>();
  fast = new Map<number, DataConnection>();
  quick = new Map<number, RTCDataChannel>();
  nextId = 1;
  onHello: (id: number, name: string, xp?: Record<string, number>, cos?: unknown, v?: number) => void = () => {};
  onLeave: (id: number) => void = () => {};
  onMsg: (id: number, m: ToHost) => void = () => {};

  open(code: string): Promise<void> {
    return new Promise((res, rej) => {
      this.peer = new Peer(PREFIX + code, peerOpts());
      this.peer.on('open', () => res());
      this.peer.on('error', e => rej(e));
      this.peer.on('connection', conn => {
        const meta = conn.metadata as { fast?: boolean; id?: number } | undefined;
        if (meta?.fast) {
          // only accept a fast channel from the same friend that owns that player id
          const id = meta.id ?? -1, owner = this.conns.get(id);
          if (!owner || owner.peer !== conn.peer) { conn.close(); return; }
          const read = (d: unknown) => { try { this.onMsg(id, JSON.parse(d as string) as ToHost); } catch { /* ignore bad data */ } };
          conn.on('open', () => {
            this.fast.set(id, conn);
            const qc = openQuick(conn);
            if (qc) { qc.onmessage = e => read(e.data); qc.onopen = () => this.quick.set(id, qc); qc.onclose = () => { if (this.quick.get(id) === qc) this.quick.delete(id); }; }
          });
          conn.on('data', read);
          conn.on('close', () => { if (this.fast.get(id) === conn) { this.fast.delete(id); this.quick.get(id)?.close(); this.quick.delete(id); } });
          return;
        }
        const id = this.nextId++;
        conn.on('open', () => { this.conns.set(id, conn); conn.send({ t: 'welcome', you: id } as ToClient); });
        conn.on('data', d => {
          const m = d as ToHost;
          if (m.t === 'hello') this.onHello(id, m.name, m.xp, m.cos, m.v);
          else this.onMsg(id, m);
        });
        conn.on('close', () => { this.conns.delete(id); this.fast.get(id)?.close(); this.fast.delete(id); this.quick.get(id)?.close(); this.quick.delete(id); this.onLeave(id); });
      });
    });
  }
  send(id: number, m: ToClient) { const c = this.conns.get(id); if (c && c.open) c.send(m); }
  broadcast(m: ToClient) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  /** A small message down one friend's quickest channel. */
  sendQuick(id: number, m: ToClient) {
    const qc = this.quick.get(id), f = this.fast.get(id);
    if (qc && qc.readyState === 'open') { try { qc.send(JSON.stringify(m)); } catch { /* closing */ } }
    else if (f && f.open) f.send(JSON.stringify(m));
    else this.send(id, m);
  }
  /** Match updates: the shared part is turned into text once, then each friend gets their own fighter and
   *  last used keys added on. A friend whose link is backed up skips this one rather than falling behind. */
  broadcastSnap(s: Snap, own: (id: number) => { me?: Player; ack?: number }) {
    const shared = JSON.stringify(s);
    for (const [id, c] of this.conns) {
      const o = own(id);
      const text = `{"t":"snap","s":${shared}${o.me ? `,"me":${JSON.stringify(o.me)}` : ''}${o.ack !== undefined ? `,"ack":${o.ack}` : ''}}`;
      const qc = this.quick.get(id), f = this.fast.get(id);
      if (qc && qc.readyState === 'open') { if (qc.bufferedAmount < BACKED_UP) { try { qc.send(text); } catch { /* closing */ } } }
      else if (f && f.open) { const dc = (f as unknown as { dataChannel?: RTCDataChannel }).dataChannel; if (!dc || dc.bufferedAmount < BACKED_UP) f.send(text); }
      else if (c.open) c.send(JSON.parse(text));
    }
  }
  close() { this.peer?.destroy(); }
}

export class ClientNet {
  peer!: Peer;
  conn!: DataConnection;
  fast: DataConnection | null = null;
  quick: RTCDataChannel | null = null;
  you = -1;
  onMsg: (m: ToClient) => void = () => {};
  onClose: () => void = () => {};

  join(code: string, name: string, xp?: Record<string, number>, cos?: unknown): Promise<void> {
    const room = PREFIX + code.toUpperCase();
    return new Promise((res, rej) => {
      this.peer = new Peer(peerOpts());
      const timer = setTimeout(() => rej(new Error('Could not find that room')), 12000);
      this.peer.on('error', e => { clearTimeout(timer); rej(e); });
      this.peer.on('open', () => {
        this.conn = this.peer.connect(room, { reliable: true });
        this.conn.on('open', () => { clearTimeout(timer); this.conn.send({ t: 'hello', name, xp, cos, v: NET_VERSION } as ToHost); res(); });
        this.conn.on('data', d => {
          const m = d as ToClient;
          if (m.t === 'welcome') { this.you = m.you; this.openFast(room); }
          this.onMsg(m);
        });
        this.conn.on('close', () => this.onClose());
      });
    });
  }
  private openFast(room: string) {
    const f = this.peer.connect(room, { reliable: false, serialization: 'raw', metadata: { fast: true, id: this.you } });
    const read = (d: unknown) => laggy(() => { try { this.onMsg(JSON.parse(d as string) as ToClient); } catch { /* ignore bad data */ } });
    f.on('open', () => {
      this.fast = f;
      const qc = openQuick(f);
      if (qc) { qc.onmessage = e => read(e.data); qc.onopen = () => { this.quick = qc; }; qc.onclose = () => { if (this.quick === qc) this.quick = null; }; }
    });
    f.on('data', read);
    f.on('close', () => { if (this.fast === f) { this.fast = null; this.quick = null; } });
  }
  send(m: ToHost) { if (this.conn?.open) this.conn.send(m); }
  /** Keys and pings go down the quickest channel that is up. */
  sendFast(m: ToHost) {
    const text = JSON.stringify(m);
    laggy(() => {
      if (this.quick && this.quick.readyState === 'open') { try { this.quick.send(text); } catch { /* closing */ } }
      else if (this.fast?.open) this.fast.send(text);
      else this.send(JSON.parse(text));
    });
  }
  close() { this.peer?.destroy(); }
}
