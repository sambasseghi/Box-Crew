import Peer, { DataConnection, PeerOptions } from 'peerjs';

import { ArenaId } from '../game/stage';
import { CharId } from '../game/defs';
import { Settings } from '../game/sim';
import { Snap } from '../game/snapshot';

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

export type ToHost =
  | { t: 'hello'; name: string; xp?: Record<string, number>; cos?: unknown }
  | { t: 'pick'; char: CharId }
  | { t: 'team'; team: number }
  | { t: 'xp'; xp: Record<string, number>; cos?: unknown }
  | { t: 'in'; i: number; q?: number };

export type ToClient =
  | { t: 'welcome'; you: number }
  | { t: 'lobby'; lobby: LobbyState }
  | { t: 'start'; arena: ArenaId }
  | { t: 'snap'; s: Snap }
  | { t: 'back' }
  | { t: 'full' };

const PREFIX = 'boxcrew-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// Two channels per friend. The control channel is reliable and in order, for the lobby and match start.
// The fast channel carries match updates and inputs out of order: a slow packet never holds up the
// ones behind it, which is what made matches stutter on wifi. Messages on it are plain JSON text.

export class HostNet {
  peer!: Peer;
  conns = new Map<number, DataConnection>();
  fast = new Map<number, DataConnection>();
  nextId = 1;
  onHello: (id: number, name: string, xp?: Record<string, number>, cos?: unknown) => void = () => {};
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
          conn.on('open', () => this.fast.set(id, conn));
          conn.on('data', d => { try { this.onMsg(id, JSON.parse(d as string) as ToHost); } catch { /* ignore bad data */ } });
          conn.on('close', () => { if (this.fast.get(id) === conn) this.fast.delete(id); });
          return;
        }
        const id = this.nextId++;
        conn.on('open', () => { this.conns.set(id, conn); conn.send({ t: 'welcome', you: id } as ToClient); });
        conn.on('data', d => {
          const m = d as ToHost;
          if (m.t === 'hello') this.onHello(id, m.name, m.xp, m.cos);
          else this.onMsg(id, m);
        });
        conn.on('close', () => { this.conns.delete(id); this.fast.get(id)?.close(); this.fast.delete(id); this.onLeave(id); });
      });
    });
  }
  send(id: number, m: ToClient) { const c = this.conns.get(id); if (c && c.open) c.send(m); }
  broadcast(m: ToClient) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  /** Match updates: turned into text once, then sent down each friend's fast channel. */
  broadcastFast(m: ToClient) {
    let text: string | null = null;
    for (const [id, c] of this.conns) {
      const f = this.fast.get(id);
      if (f && f.open) f.send(text ??= JSON.stringify(m));
      else if (c.open) c.send(m);
    }
  }
  close() { this.peer?.destroy(); }
}

export class ClientNet {
  peer!: Peer;
  conn!: DataConnection;
  fast: DataConnection | null = null;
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
        this.conn.on('open', () => { clearTimeout(timer); this.conn.send({ t: 'hello', name, xp, cos } as ToHost); res(); });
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
    f.on('open', () => { this.fast = f; });
    f.on('data', d => { try { this.onMsg(JSON.parse(d as string) as ToClient); } catch { /* ignore bad data */ } });
    f.on('close', () => { if (this.fast === f) this.fast = null; });
  }
  send(m: ToHost) { if (this.conn?.open) this.conn.send(m); }
  /** Inputs go down the fast channel when it is up. */
  sendFast(m: ToHost) { if (this.fast?.open) this.fast.send(JSON.stringify(m)); else this.send(m); }
  close() { this.peer?.destroy(); }
}
