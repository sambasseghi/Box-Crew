import { Snap, PSnap, F } from '../game/snapshot';
import { CHARS } from '../game/defs';

// Everyone sees every health bar and life count. Only you see your own ultimate meter and cooldowns.
export class Hud {
  el: HTMLElement;
  cards = new Map<number, HTMLElement>();
  timer: HTMLElement; banner: HTMLElement; mine: HTMLElement;
  lastBanner = '';

  constructor(parent: HTMLElement, private localId: number) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-top"><div class="hud-timer"></div><div class="hud-banner"></div></div>
      <div class="hud-mine"></div>
      <div class="hud-cards"></div>`;
    parent.appendChild(this.el);
    this.timer = this.el.querySelector('.hud-timer')!;
    this.banner = this.el.querySelector('.hud-banner')!;
    this.mine = this.el.querySelector('.hud-mine')!;
  }

  private card(p: PSnap, snap: Snap): HTMLElement {
    let c = this.cards.get(p.id);
    if (!c) {
      c = document.createElement('div');
      c.className = 'pcard';
      c.innerHTML = `<div class="pcard-face"></div><div class="pcard-body"><div class="pcard-name"></div>
        <div class="pcard-bar"><div class="pcard-fill"></div><span class="pcard-hp"></span></div><div class="pcard-lives"></div></div>`;
      this.el.querySelector('.hud-cards')!.appendChild(c);
      this.cards.set(p.id, c);
    }
    return c;
  }

  update(snap: Snap) {
    for (const p of snap.players) {
      const c = this.card(p, snap);
      const def = CHARS[p.eff];
      c.style.setProperty('--pc', def.colour);
      c.classList.toggle('out', p.out);
      c.classList.toggle('me', p.id === this.localId);
      (c.querySelector('.pcard-face') as HTMLElement).textContent = def.name[0];
      const name = p.name + (snap.teams ? ` · T${p.team + 1}` : '');
      const nameEl = c.querySelector('.pcard-name') as HTMLElement;
      if (nameEl.textContent !== name) nameEl.textContent = name;
      const fill = c.querySelector('.pcard-fill') as HTMLElement;
      fill.style.width = p.hp + '%';
      fill.classList.toggle('low', p.hp <= 30);
      (c.querySelector('.pcard-hp') as HTMLElement).textContent = p.out ? 'OUT' : String(p.hp);
      const lives = snap.practice ? '∞' : '●'.repeat(Math.max(0, p.lives));
      const lEl = c.querySelector('.pcard-lives') as HTMLElement;
      if (lEl.textContent !== lives) lEl.textContent = lives;
    }
    // timer
    if (snap.practice) this.timer.textContent = 'Practice';
    else if (snap.sudden) this.timer.textContent = 'Sudden death';
    else { const s = Math.ceil(snap.timer / 60); this.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
    const banner = snap.mode3d > 0 ? `3D for ${Math.ceil(snap.mode3d / 60)}s · W and S move in depth, Space jumps` : '';
    if (banner !== this.lastBanner) { this.banner.textContent = banner; this.banner.classList.toggle('show', !!banner); this.lastBanner = banner; }
    // your private meters
    const me = snap.players.find(p => p.id === this.localId);
    if (me) {
      const ready = me.meter >= 100;
      const extra = me.flags & F.MOG ? 'Mog: tap U to fire, hold U for a beam' : me.flags & F.RAGE ? 'Rage' : me.flags & F.THEFT ? `Disguised as ${CHARS[me.eff].name}` : '';
      const copy = me.char === 'praneel' && me.copy ? `Stolen: ${CHARS[me.copy].name}'s special` : '';
      this.mine.innerHTML = `
        <div class="ult ${ready ? 'ready' : ''}"><div class="ult-fill" style="height:${me.meter}%"></div><span>${ready ? 'U' : me.meter + '%'}</span></div>
        <div class="cds">
          <div class="cd ${me.sCd > 0 ? 'wait' : ''}">L special${me.sCd > 0 ? ' ' + Math.ceil(me.sCd / 60) + 's' : ''}</div>
          <div class="cd ${me.dCd > 0 ? 'wait' : ''}">Shift dodge${me.dCd > 0 ? ' ' + Math.ceil(me.dCd / 60) + 's' : ''}</div>
          ${extra ? `<div class="cd tag">${extra}</div>` : ''}${copy ? `<div class="cd tag">${copy}</div>` : ''}
        </div>`;
    }
  }

  destroy() { this.el.remove(); }
}
