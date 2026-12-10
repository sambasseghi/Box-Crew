import { Snap, PSnap, F } from '../game/snapshot';
import { CHARS, CharId } from '../game/defs';

const ULT_NAMES: Record<CharId, string> = { sam: 'Rage', ben: 'Mog', dixon: 'Rock Riff', praneel: 'Identity Theft', devan: 'Earthquake Slam' };

// Everyone sees every health bar and life count. Only you see your own ultimate meter and cooldowns.
export class Hud {
  el: HTMLElement;
  cards = new Map<number, HTMLElement>();
  timer: HTMLElement; banner: HTMLElement; mine: HTMLElement;
  lastBanner = '';
  private ult!: HTMLElement; private pct!: HTMLElement; private sCd!: HTMLElement; private dCd!: HTMLElement; private tags!: HTMLElement;
  private wasReady = false;

  constructor(parent: HTMLElement, private localId: number, private faceHtml?: (id: number, c: CharId) => string) {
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
    // built once so the animations keep running smoothly
    this.mine.innerHTML = `
      <div class="ult"><div class="ult-ring"></div><div class="ult-core"><div class="ult-fill"></div>
        <span class="ult-pct">0%</span><span class="ult-key">U</span></div>
        <i class="spark"></i><i class="spark"></i><i class="spark"></i><i class="spark"></i>
        <span class="ult-ready">READY</span></div>
      <div class="cds"><div class="cd" data-cd="s"></div><div class="cd" data-cd="d"></div><div class="tags"></div></div>`;
    this.ult = this.mine.querySelector('.ult')!;
    this.pct = this.mine.querySelector('.ult-pct')!;
    this.sCd = this.mine.querySelector('[data-cd=s]')!;
    this.dCd = this.mine.querySelector('[data-cd=d]')!;
    this.tags = this.mine.querySelector('.tags')!;
  }

  /** A banner that sweeps across the screen when anyone fires an ultimate. */
  cutIn(c: CharId, player: string) {
    const d = CHARS[c];
    const el = document.createElement('div');
    el.className = 'cutin';
    el.style.setProperty('--pc', d.colour);
    el.innerHTML = `<div class="cutin-band"><div class="cutin-face">${d.name[0]}</div>
      <div class="cutin-text"><b>${ULT_NAMES[c]}</b><span>${player.replace(/[<>&]/g, '')} · ${d.name}</span></div></div>`;
    this.el.appendChild(el);
    setTimeout(() => el.remove(), 1500);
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
      // their profile picture and frame, redrawn only when the fighter they look like changes
      const faceEl = c.querySelector('.pcard-face') as HTMLElement;
      if (faceEl.dataset.eff !== p.eff) { faceEl.dataset.eff = p.eff; if (this.faceHtml) faceEl.innerHTML = this.faceHtml(p.id, p.eff); else faceEl.textContent = def.name[0]; }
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
    this.timer.classList.toggle('warn', !snap.practice && !snap.sudden && snap.timer > 0 && snap.timer <= 600);
    // your private meters
    const me = snap.players.find(p => p.id === this.localId);
    if (me) {
      const ready = me.meter >= 100;
      this.ult.style.setProperty('--p', String(me.meter));
      this.ult.style.setProperty('--pc', CHARS[me.eff].colour);
      this.ult.classList.toggle('ready', ready);
      if (ready && !this.wasReady) { this.ult.classList.remove('burst'); void this.ult.offsetWidth; this.ult.classList.add('burst'); }
      this.wasReady = ready;
      const pct = me.meter + '%';
      if (this.pct.textContent !== pct) this.pct.textContent = pct;
      const cd = (el: HTMLElement, label: string, f: number) => {
        const txt = label + (f > 0 ? ' ' + Math.ceil(f / 60) + 's' : '');
        if (el.textContent !== txt) el.textContent = txt;
        el.classList.toggle('wait', f > 0);
      };
      cd(this.sCd, 'L special', me.sCd);
      cd(this.dCd, 'Shift dodge', me.dCd);
      const extra = me.flags & F.MOG ? 'Mog: tap U to fire, hold U for a beam' : me.flags & F.RAGE ? 'Rage' : me.flags & F.THEFT ? `Disguised as ${CHARS[me.eff].name}` : '';
      const copy = me.char === 'praneel' && me.copy ? `Stolen: ${CHARS[me.copy].name}'s special` : '';
      const tags = (extra ? `<div class="cd tag">${extra}</div>` : '') + (copy ? `<div class="cd tag">${copy}</div>` : '');
      if (this.tags.innerHTML !== tags) this.tags.innerHTML = tags;
    }
  }

  destroy() { this.el.remove(); }
}
