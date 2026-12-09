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

export interface LobbyPlayer { id: number; name: string; char: CharId; team: number; ready: boolean }
export interface LobbyState { code: string; players: LobbyPlayer[]; settings: Settings; hostId: number }

export type ToHost =
  | { t: 'hello'; name: string }
  | { t: 'pick'; char: CharId }
  | { t: 'team'; team: number }
  | { t: 'in'; i: number };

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

export class HostNet {
  peer!: Peer;
  conns = new Map<number, DataConnection>();
  nextId = 1;
  onHello: (id: number, name: string) => void = () => {};
  onLeave: (id: number) => void = () => {};
  onMsg: (id: number, m: ToHost) => void = () => {};

  open(code: string): Promise<void> {
    return new Promise((res, rej) => {
      this.peer = new Peer(PREFIX + code, peerOpts());
      this.peer.on('open', () => res());
      this.peer.on('error', e => rej(e));
      this.peer.on('connection', conn => {
        const id = this.nextId++;
        conn.on('open', () => { this.conns.set(id, conn); conn.send({ t: 'welcome', you: id } as ToClient); });
        conn.on('data', d => {
          const m = d as ToHost;
          if (m.t === 'hello') this.onHello(id, m.name);
          else this.onMsg(id, m);
        });
        conn.on('close', () => { this.conns.delete(id); this.onLeave(id); });
      });
    });
  }
  send(id: number, m: ToClient) { const c = this.conns.get(id); if (c && c.open) c.send(m); }
  broadcast(m: ToClient) { for (const c of this.conns.values()) if (c.open) c.send(m); }
  close() { this.peer?.destroy(); }
}

export class ClientNet {
  peer!: Peer;
  conn!: DataConnection;
  you = -1;
  onMsg: (m: ToClient) => void = () => {};
  onClose: () => void = () => {};

  join(code: string, name: string): Promise<void> {
    return new Promise((res, rej) => {
      this.peer = new Peer(peerOpts());
      const timer = setTimeout(() => rej(new Error('Could not find that room')), 12000);
      this.peer.on('error', e => { clearTimeout(timer); rej(e); });
      this.peer.on('open', () => {
        this.conn = this.peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
        this.conn.on('open', () => { clearTimeout(timer); this.conn.send({ t: 'hello', name } as ToHost); res(); });
        this.conn.on('data', d => { const m = d as ToClient; if (m.t === 'welcome') this.you = m.you; this.onMsg(m); });
        this.conn.on('close', () => this.onClose());
      });
    });
  }
  send(m: ToHost) { if (this.conn?.open) this.conn.send(m); }
  close() { this.peer?.destroy(); }
}
