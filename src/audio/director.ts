import { Snap, PSnap, F } from '../game/snapshot';
import { GameEvent } from '../game/sim';
import { sfx, beamLoop } from './sfx';
import { music } from './music';
import { engine } from './engine';
import { STAGE } from '../game/stage';

// Watches what happens in the match and plays the matching sounds.
// Works the same for the host and for players who only receive snapshots.

const ANIM_SFX: Record<string, string> = {
  // light attacks
  Sam_Jab: 'swingLight', Sam_Cross: 'swingLight', Ben_Poke: 'swingLight', Ben_Slap: 'swingLight',
  Dixon_Kick: 'swingLight', Dixon_Knee: 'swingLight', Praneel_Swipe: 'swingLight', Praneel_Shove: 'swingLight',
  Devan_Slap: 'swingLight', Devan_BellyBump: 'swingHeavy',
  // heavies
  Sam_Uppercut: 'swingHeavy', Ben_BatSwing: 'swingHeavy', Dixon_GuitarSwing: 'guitarSwing',
  Praneel_ThousandCuts: 'thousandCuts', Devan_RollingThunder: 'rollingThunder',
  // specials
  Sam_HaymakerCharge: 'haymakerCharge', Sam_HaymakerRelease: 'haymakerRelease', Ben_NoodleArms: 'noodle',
  Dixon_BikeCharge: 'bike', Praneel_Copy: 'copy', Devan_BurgerBreak: 'burger',
  // dodges
  Sam_Dive: 'dive', Ben_PaperThin: 'paper', Dixon_Cloud: 'vape', Praneel_Vanish: 'vanish', Devan_BellyBounce: 'hup',
  // ultimates and their endings
  Sam_Rage: 'rage', Sam_RageEnd: 'rageEnd', Ben_MogStart: 'mog', Ben_MogEnd: 'mogEnd',
  Praneel_IdentityTheft: 'theft', Devan_EarthquakeSlam: 'slamRise',
};

interface Prev { anim: string; stamp: number; flags: number; meter: number }

export class SoundDirector {
  private prev = new Map<number, Prev>();
  private stepT = new Map<number, number>();
  private beamGone = new Map<number, number>();
  private lastSec = -1; private sudden = false; private over = false; private mode3d = 0;

  reset() {
    this.prev.clear(); this.stepT.clear(); this.beamGone.clear();
    this.lastSec = -1; this.sudden = false; this.over = false; this.mode3d = 0;
    engine.stopAllLoops();
    music.intensity = 0;
  }

  update(snap: Snap, events: GameEvent[], localId: number, dt: number) {
    for (const e of events) this.event(e, snap, localId);
    for (const p of snap.players) this.player(p, localId, dt);

    // the match clock
    if (!snap.practice && !snap.sudden && !snap.over) {
      const sec = Math.ceil(snap.timer / 60);
      if (sec !== this.lastSec && sec <= 10 && sec > 0) sfx('tick', { p: sec <= 3 ? 1.3 : 1 });
      this.lastSec = sec;
    }
    if (snap.sudden && !this.sudden) sfx('gong');
    this.sudden = snap.sudden;
    if (snap.mode3d <= 0 && this.mode3d > 0) sfx('flat');
    this.mode3d = snap.mode3d;
    music.intensity = snap.mode3d > 0 || snap.sudden ? 1 : 0;
    if (snap.over && !this.over) { engine.stopAllLoops(); music.play(null); sfx('win'); }
    this.over = snap.over;
  }

  private event(e: GameEvent, snap: Snap, localId: number) {
    const x = e.x;
    switch (e.k) {
      case 'hit': {
        const dmg = e.dmg ?? 6;
        // someone in the crowd says ow; the DJ has a deeper voice than the dancers
        if (e.npc !== undefined && (e.src !== 'beam' || Math.random() < 0.3)) sfx('npcOw', { x, p: e.npc === 0 ? 0.95 : 1.75, delay: 0.03 });
        if (e.src === 'beam') { sfx('sizzle', { x }); break; }
        if (e.src === 'rage') { sfx(dmg >= 10 || e.big ? 'rageHitHeavy' : 'rageHit', { x }); break; }
        if (e.big) sfx('launch', { x, v: 1 });
        else if (dmg >= 10) sfx('hitHeavy', { x, p: 1.1 - Math.min(0.3, dmg / 60) });
        else sfx('hit', { x, p: 1.15 - dmg / 40, v: 0.7 + dmg / 25 });
        break;
      }
      case 'clank': sfx('clank', { x }); break;
      case 'ko': sfx('ko', { x }); break;
      case 'riff': sfx('riff', { x }); break;
      case 'slam': sfx('slam', { x }); break;
      case 'heal': sfx('heal', { x }); break;
      case 'respawn': sfx('respawn', { x }); break;
      case 'ult': sfx('ultStart', { x }); break;
      case 'jump': sfx(e.n === 3 ? 'swim' : e.n === 2 ? 'jump2' : 'jump', { x, v: e.who === localId ? 1 : 0.7 }); break;
      case 'land': sfx(e.big ? 'landBig' : 'land', { x, v: e.who === localId ? 1 : 0.7 }); break;
      case 'grab': sfx('grab', { x }); sfx('slide', { x, delay: 0.05 }); break;
      case 'buildup': sfx('riser'); music.build(3); break;
      case 'drop': sfx('drop'); music.drop(); break;
      case 'gustwarn': sfx('gustWarn'); break;
      case 'lightswarn': sfx('mumShout'); break;
      case 'lightsout': sfx('switchClick'); music.muffle(true); break;
      case 'lightson': sfx('switchClick'); music.muffle(false); break;
      case 'gust': sfx('gust', { x: -(e.n ?? 1) * 6 }); break;
      case 'bounce': if (e.n === 3) { sfx('floorLaunch', { x, v: 0.8 }); break; }
        sfx(e.n === 0 ? 'bounceSoft' : e.n === 2 ? 'bellyBoing' : 'bounce', { x }); break;
    }
    void snap;
  }

  private player(p: PSnap, localId: number, dt: number) {
    const was = this.prev.get(p.id);
    const now: Prev = { anim: p.anim, stamp: p.stamp, flags: p.flags, meter: p.meter };
    this.prev.set(p.id, now);
    if (!was) return;
    const x = p.x;
    if (p.stamp !== was.stamp || p.anim !== was.anim) {
      const name = ANIM_SFX[p.anim];
      if (name) sfx(name, { x });
      if (p.anim.endsWith('_Stunned')) sfx('dizzy', { x });
    }
    const rose = (f: number) => (p.flags & f) !== 0 && (was.flags & f) === 0;
    const fell = (f: number) => (p.flags & f) === 0 && (was.flags & f) !== 0;
    if (rose(F.LASER)) sfx('laser', { x });
    // the beam hum only stops after the beam has really ended, so a flicker never cuts it
    const beamOn = (p.flags & F.BEAM) !== 0 && !p.out;
    const gone = this.beamGone.get(p.id) ?? 1;
    if (beamOn) { if (gone > 0.15) sfx('beamOn', { x }); this.beamGone.set(p.id, 0); beamLoop(true, p.id, x); }
    else {
      const g2 = gone + dt; this.beamGone.set(p.id, g2);
      if (gone <= 0.15 && g2 > 0.15) { beamLoop(false, p.id, x); sfx('beamOff', { x }); }
    }
    if (rose(F.LOVE)) sfx('love', { x });
    // Praneel going invisible is only heard by Praneel himself
    if (p.id === localId && rose(F.INVIS)) sfx('invis', { x });
    if (p.id === localId && fell(F.INVIS)) sfx('reveal', { x });
    if (p.id === localId && p.meter >= 100 && was.meter < 100) sfx('ready');

    // footsteps, quieter for Praneel who has silent feet
    if (p.st === 'run' && (p.flags & F.GROUND)) {
      const speed = Math.abs(p.vx);
      const gap = Math.max(0.17, Math.min(0.38, 1.9 / Math.max(1, speed)));
      const t = (this.stepT.get(p.id) ?? gap) + dt;
      if (t >= gap) {
        const kind = STAGE.surface(x, p.y);
        const surface = 'step' + kind[0].toUpperCase() + kind.slice(1);
        const quiet = p.eff === 'praneel' ? 0.15 : p.eff === 'devan' ? 1.4 : 1;
        sfx(surface, { x, v: quiet * (p.id === localId ? 1 : 0.6), p: p.eff === 'devan' ? 0.7 : p.eff === 'dixon' ? 1.2 : 1 });
        this.stepT.set(p.id, 0);
      } else this.stepT.set(p.id, t);
    } else this.stepT.set(p.id, 0.12);
  }
}
