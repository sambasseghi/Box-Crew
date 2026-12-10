import * as THREE from 'three';
import { Assets, cloneChar, loadArenaModel } from './assets';
import { setOpacity, makeToon, makeOutline } from './toon';
import { CharId, CHARS, statScale } from '../game/defs';
import { Snap, PSnap, F } from '../game/snapshot';
import { GameEvent } from '../game/sim';
import { STAGE } from '../game/stage';
import { engine } from '../audio/engine';
import { Effects, TEX } from './fx';
import { buildDodo } from './dodo';
import { ClubFloor } from './club';
import { SnowPark } from './snow';
import { LivingRoom } from './living';
import { dress, animateHat } from './dress';
import { Cosmetics, lookFor } from '../game/cosmetics';
import { ArenaId, danceTiming, windTiming, lightsTiming } from '../game/stage';
import { groundAt, roofAt, onStreet, streetGround } from '../game/stage';

const LOOPS = /(Idle|Run|Sprint|Fall|Tumble|Stunned|MogIdle|RageIdle|Swim|BeamHold|HaymakerCharge)$/;
const MOVE_ANIMS = /_(Idle|Run|Sprint|Fall|Jump|Land|RageIdle|MogIdle)$/;
const HIT_ANIMS = /_(Hit|Launch|Tumble|Stunned)$/;
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);

interface Model {
  root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>;
  action: THREE.AnimationAction | null; anim: string; stamp: number;
  bones: Map<string, THREE.Bone>; skinMats: any[]; toonMats: THREE.ShaderMaterial[]; yaw: number; lastD: number; vd: number;
  flash: number; sq: number; sqv: number; lean: number; spin: number;
  clipT: number; shadow: THREE.Mesh; cz: number;
}


interface Tramp { group: THREE.Group; mat: THREE.Mesh; dip: number; vel: number; x: number; top: number }

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 400);
  models = new Map<number, Map<CharId, Model>>();
  pos = new Map<number, THREE.Vector3>();
  fx: Effects;
  beams = new Map<number, THREE.Group>();
  clouds = new Map<number, THREE.Object3D>();
  tramps: Tramp[] = [];
  camPos = new THREE.Vector3(0, 4, 30);
  camLook = new THREE.Vector3(0, 2, 0);
  menuTime = 0;
  // screen shake: trauma builds from impacts and fades out; rumble holds it up for a while
  trauma = 0; rumble = 0; rumbleAmt = 0; fovKick = 0; shakeT = 0;
  flashEl: HTMLDivElement;
  private rockGeo = new THREE.DodecahedronGeometry(1, 0);
  private shadowMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
  private shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private beamTime = 0;
  private gardenGroup = new THREE.Group();
  private gardenSky = '';
  private club: ClubFloor | null = null;
  private snow: SnowPark | null = null;
  private living: LivingRoom | null = null;
  arena: ArenaId = 'garden';
  private maxRatio = 1; private ratio = 1;
  private perfT = 0; private perfFrames = 0; private perfGood = 0;

  constructor(public canvas: HTMLCanvasElement, public assets: Assets) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    // start a little below full sharpness on high resolution screens; quality() adjusts it as the game runs
    this.maxRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.ratio = this.maxRatio;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // each arena's scenery lives in its own group so switching arenas is just showing one
    this.gardenGroup.add(assets.arena);
    this.scene.add(this.gardenGroup);
    const s = assets.sky;
    const toCss = (c: number[]) => '#' + new THREE.Color().setRGB(c[0], c[1], c[2]).getHexString();
    this.gardenSky = `linear-gradient(to top, ${toCss(s.low)} 0%, ${toCss(s.low)} 35%, ${toCss(s.high)} 100%)`;
    canvas.style.background = this.gardenSky;
    this.fx = new Effects(this.scene, this.camera);
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'screen-flash';
    document.body.appendChild(this.flashEl);
    for (const t of STAGE.trampolines) this.buildTrampoline(t.x, t.d, t.r, t.top);
    // easter egg: a dodo skeleton in the clay under the decking, set into the soil face
    const dodo = buildDodo();
    dodo.position.set(10.2, -0.85, 3.03);
    dodo.scale.multiplyScalar(1.25);
    dodo.scale.z *= 0.5;
    this.gardenGroup.add(dodo);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * Keep the frame rate up on slower computers: if it drops below about 50 frames a second, draw at a
   * lower resolution; once it has been smooth for a while, step back up towards full sharpness.
   */
  private quality(dt: number) {
    if (dt <= 0) return;
    this.perfT += dt; this.perfFrames++;
    if (this.perfT < 1.5) return;
    const fps = this.perfFrames / this.perfT;
    this.perfT = 0; this.perfFrames = 0;
    let next = this.ratio;
    if (fps < 48 && this.ratio > 0.6) { next = Math.max(0.6, this.ratio - 0.2); this.perfGood = 0; }
    else if (fps > 57 && this.ratio < this.maxRatio) { if (++this.perfGood >= 3) { next = Math.min(this.maxRatio, this.ratio + 0.15); this.perfGood = 0; } }
    else this.perfGood = 0;
    if (next !== this.ratio) { this.ratio = next; this.renderer.setPixelRatio(next); this.resize(); }
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- trampoline
  private buildTrampoline(x: number, d: number, r: number, top: number) {
    const g = new THREE.Group();
    const toon = (name: string, c: [number, number, number]) => makeToon({ name, color: c, kind: 'toon', alpha: 1 });
    const outlined = (geo: THREE.BufferGeometry, mat: THREE.Material, th = 0.02) => {
      const m = new THREE.Mesh(geo, mat);
      const o = new THREE.Mesh(geo, makeOutline(th)); m.add(o);
      return m;
    };
    const padMat = toon('T_Pad', [0.13, 0.42, 0.9]);
    const legMat = toon('T_Leg', [0.62, 0.64, 0.68]);
    const matMat = toon('T_Mat', [0.07, 0.07, 0.09]);
    matMat.side = THREE.DoubleSide;
    const pad = outlined(new THREE.TorusGeometry(r * 0.94, 0.1, 10, 40), padMat);
    pad.rotation.x = Math.PI / 2; pad.position.y = top; g.add(pad);
    const mat = outlined(new THREE.CircleGeometry(r * 0.82, 40), matMat, 0.012);
    mat.rotation.x = -Math.PI / 2; mat.position.y = top - 0.04; g.add(mat);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const leg = outlined(new THREE.CylinderGeometry(0.045, 0.045, top, 8), legMat, 0.012);
      leg.position.set(Math.cos(a) * r * 0.9, top / 2, Math.sin(a) * r * 0.9);
      g.add(leg);
      const foot = outlined(new THREE.BoxGeometry(0.16, 0.04, 0.16), legMat, 0.01);
      foot.position.set(leg.position.x, 0.02, leg.position.z); g.add(foot);
    }
    // little springs round the edge
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, r * 0.13, 4), legMat);
      sp.position.set(Math.cos(a) * r * 0.87, top - 0.02, Math.sin(a) * r * 0.87);
      sp.rotation.z = Math.PI / 2; sp.rotation.y = -a;
      g.add(sp);
    }
    g.position.set(x, 0, -d);
    this.gardenGroup.add(g);
    this.tramps.push({ group: g, mat, dip: 0, vel: 0, x, top });
  }

  private stepTrampolines(dt: number) {
    for (const t of this.tramps) {
      // a damped spring so the mat wobbles after a bounce, in small steps so it stays stable
      for (let k = 0, n = Math.ceil(dt / (1 / 240)); k < n; k++) {
        const h = dt / n;
        t.vel += (-t.dip * 220 - t.vel * 11) * h;
        t.dip += t.vel * h;
      }
      t.dip = Math.max(-1.2, Math.min(1.2, t.dip));
      t.mat.position.y = t.top - 0.04 - t.dip * 0.32;
      t.mat.scale.setScalar(1 - Math.abs(t.dip) * 0.04);
    }
  }

  // ---------------------------------------------------------------- characters
  /** What each player is wearing. Models are made again so the new looks show. */
  private looks = new Map<number, Cosmetics>();
  setLooks(looks: Map<number, Cosmetics>) {
    this.looks = looks;
    for (const byChar of this.models.values()) for (const m of byChar.values()) { this.scene.remove(m.root); this.scene.remove(m.shadow); }
    this.models.clear();
  }

  private model(p: PSnap, c: CharId): Model {
    let byChar = this.models.get(p.id);
    if (!byChar) { byChar = new Map(); this.models.set(p.id, byChar); }
    let m = byChar.get(c);
    if (!m) {
      const t = this.assets.chars[c];
      const root = cloneChar(t);
      const bones = new Map<string, THREE.Bone>();
      const skinMats: any[] = [], toonMats: THREE.ShaderMaterial[] = [];
      root.traverse((n: any) => {
        if (n.isBone) bones.set(n.name, n);
        if (n.isMesh && !n.userData.outline) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const mt of mats) {
            if (/_Skin$/.test(mt.name)) skinMats.push(mt);
            if (mt.uniforms?.flash) toonMats.push(mt);
          }
        }
      });
      // their outfit and hat, on their own fighter only; a stolen fighter looks normal
      if (c === p.char) dress(root, bones, c, lookFor(this.looks.get(p.id), c));
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadow.renderOrder = 1;
      this.scene.add(shadow);
      m = { root, mixer: new THREE.AnimationMixer(root), clips: t.clips, action: null, anim: '', stamp: -1, bones, skinMats, toonMats,
        flash: 0, sq: 1, sqv: 0, lean: 0, spin: 0, clipT: 0, shadow, cz: 0, yaw: 0, lastD: p.d, vd: 0 };
      this.scene.add(root);
      byChar.set(c, m);
    }
    return m;
  }

  private play(m: Model, p: PSnap) {
    if (p.anim === m.anim && p.stamp === m.stamp) return;
    const clip = m.clips.get(p.anim);
    const prevAnim = m.anim;
    m.anim = p.anim; m.stamp = p.stamp; m.clipT = 0;
    if (!clip) return;
    const a = m.mixer.clipAction(clip);
    a.reset();
    const loop = LOOPS.test(p.anim);
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = p.dur > 0 ? clip.duration / (p.dur / 60) : 1;
    // softer blends between moving poses, snappy ones into attacks and reactions
    const fade = HIT_ANIMS.test(p.anim) ? 0.04 : MOVE_ANIMS.test(p.anim) && MOVE_ANIMS.test(prevAnim) ? 0.16 : MOVE_ANIMS.test(p.anim) ? 0.12 : 0.06;
    if (m.action && m.action !== a) a.crossFadeFrom(m.action, fade, false);
    a.play();
    m.action = a;
  }

  // the loader strips dots from bone names, so eye.L is stored as eyeL
  private bone(m: Model, name: string, s: number) {
    const b = m.bones.get(THREE.PropertyBinding.sanitizeNodeName(name));
    if (b) b.scale.setScalar(s);
  }

  /** Show one arena's scenery and sky. */
  setArena(id: ArenaId) {
    this.arena = id;
    this.gardenGroup.visible = id === 'garden';
    if (id === 'club' && !this.club) {
      const club = new ClubFloor(); this.club = club; this.scene.add(club.group);
      // the room model loads the first time the club is played; the blockout shows until then
      loadArenaModel('club').then(m => club.setModel(m)).catch(e => console.warn('club model', e));
    }
    if (id === 'snow' && !this.snow) {
      const snow = new SnowPark(); this.snow = snow; this.scene.add(snow.group);
      loadArenaModel('snow').then(m => snow.setModel(m)).catch(e => console.warn('snow model', e));
    }
    if (id === 'living' && !this.living) {
      const room = new LivingRoom(); this.living = room; this.scene.add(room.group);
      loadArenaModel('living').then(m => room.setModel(m)).catch(e => console.warn('living model', e));
    }
    if (this.club) this.club.group.visible = id === 'club';
    if (this.snow) this.snow.group.visible = id === 'snow';
    if (this.living) this.living.group.visible = id === 'living';
    this.canvas.style.background = id === 'club' ? ClubFloor.sky : id === 'snow' ? SnowPark.sky : id === 'living' ? LivingRoom.sky : this.gardenSky;
  }

  private in3d = false;
  update(snap: Snap | null, dt: number, localId: number) {
    this.quality(dt);
    this.in3d = !!snap && snap.mode3d > 0;
    if (this.club?.group.visible) this.club.update(dt, snap ? danceTiming(snap.frame) : null, snap?.events ?? [], snap?.npcs);
    if (this.snow?.group.visible) this.snow.update(dt, snap ? windTiming(snap.frame) : null, snap?.events ?? []);
    if (this.living?.group.visible) this.living.update(dt, snap ? lightsTiming(snap.frame) : null, snap?.events ?? []);
    if (!snap) {
      this.menuCamera(dt);
      this.stepTrampolines(dt);
      this.fx.update(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    for (const e of snap.events) this.event(e, snap);
    const alive: THREE.Vector3[] = [];
    const seen = new Set<string>();
    for (const p of snap.players) {
      const target = new THREE.Vector3(p.x, p.y, -p.d);
      let cur = this.pos.get(p.id);
      // positions arrive already smoothed (see net/interp), so draw them as they are
      if (!cur) { cur = target.clone(); this.pos.set(p.id, cur); } else cur.copy(target);
      const show = !p.out && p.st !== 'dead';
      const m = this.model(p, p.eff);
      animateHat(m.root, performance.now() / 1000);
      seen.add(p.id + ':' + p.eff);
      m.root.visible = show;
      m.shadow.visible = false;
      if (!show) continue;
      alive.push(cur);
      this.pose(m, p, cur, dt);
      this.characterBits(m, p, localId);
      // Praneel's Shadow: nearly invisible to everyone else, see-through to yourself
      const invis = (p.flags & F.INVIS) !== 0;
      setOpacity(m.root, invis ? (p.id === localId ? 0.35 : 0.0) : (p.flags & F.INV) && p.st === 'respawn' ? (Math.sin(performance.now() / 60) > 0 ? 1 : 0.4) : 1);
      this.beam(p, cur, dt, snap.mode3d > 0, m);
      this.respawnCloud(p, cur);
      this.trail(p, cur, dt);
      this.shadow(m, p, cur, snap.mode3d > 0);
    }
    for (const [id, byChar] of this.models) for (const [c, m] of byChar) if (!seen.has(id + ':' + c)) { m.root.visible = false; m.shadow.visible = false; }
    this.stepTrampolines(dt);
    this.fx.update(dt);
    this.gameCamera(alive, snap.mode3d > 0, dt);
    this.renderer.render(this.scene, this.camera);
  }

  // position, facing, squash and stretch, lean and the hit pause shake
  private pose(m: Model, p: PSnap, cur: THREE.Vector3, dt: number) {
    const frozen = (p.flags & F.FREEZE) !== 0;
    const reacting = p.st === 'hitstun' || p.st === 'launch';
    m.root.position.copy(cur);
    if (frozen && reacting) { m.root.position.x += (Math.random() - 0.5) * 0.14; m.root.position.y += (Math.random() - 0.5) * 0.06; }

    // squash and stretch spring
    for (let k = 0, n = Math.ceil(dt / (1 / 240)); k < n; k++) {
      const h = dt / n;
      m.sqv += ((1 - m.sq) * 260 - m.sqv * 16) * h;
      m.sq += m.sqv * h;
    }
    if (p.st === 'air' && !(p.flags & F.GROUND)) {
      const want = 1 + Math.max(-0.06, Math.min(0.08, p.vy * 0.006));
      m.sq += (want - m.sq) * Math.min(1, dt * 10);
    }
    const sq = Math.max(0.7, Math.min(1.3, m.sq));
    const big = p.eff === 'sam' && (p.flags & F.RAGE) && !/RageIdle/.test(p.anim);
    const sc = big ? 1.25 : 1;
    const side = sc / Math.sqrt(sq);
    // stances lean toward the camera, so facing left is a mirror image rather than a turn
    m.root.scale.set(side, sc * sq, p.f > 0 ? side : -side);

    // lean into runs and drift in the air, tilt along the flight path when launched
    const runBase = statScale.run(CHARS[p.eff].stats);
    let wantLean = 0;
    if (p.st === 'run') wantLean = Math.min(1, Math.abs(p.vx) / runBase) * 0.1;
    else if (p.st === 'air') wantLean = Math.max(-0.12, Math.min(0.12, p.vx * p.f * 0.012));
    else if (p.st === 'launch') wantLean = Math.max(-0.5, Math.min(0.5, -p.vy * 0.025));
    else if (p.st === 'cling') wantLean = 0.35;
    m.lean += (wantLean - m.lean) * Math.min(1, dt * 9);
    // in 3D, turn to face the way you're actually moving, into the arena or out of it too
    if (dt > 0) { m.vd += ((p.d - m.lastD) / dt - m.vd) * Math.min(1, dt * 12); m.lastD = p.d; }
    let wantYaw = 0;
    if (this.in3d && (p.st === 'run' || p.st === 'air') && Math.hypot(p.vx, m.vd) > 1) wantYaw = Math.atan2(p.f * m.vd, p.f * p.vx);
    m.yaw += (wantYaw - m.yaw) * Math.min(1, dt * 12);
    m.root.quaternion.setFromAxisAngle(Y_AXIS, Math.PI / 2);
    const tilt = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -m.lean * p.f);
    m.root.quaternion.premultiply(tilt);
    if (Math.abs(m.yaw) > 0.001) m.root.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, m.yaw));

    this.play(m, p);
    // run cycles keep pace with actual speed so feet don't slide
    if (m.action && /_(Run|Sprint)$/.test(p.anim)) m.action.timeScale = Math.max(0.6, Math.min(1.5, Math.abs(p.vx) / runBase));
    if (!frozen) m.clipT += dt;
    if (m.action && p.anim === 'Sam_Rage') {
      // Sam's Rage runs 3.5s: the gaming and the raging are drawn out, the throw stays snappy
      m.action.timeScale = 0;
      m.action.time = rageClipTime(m.clipT);
    }
    // hanging fighters are drawn at the front corner of the wall, or the soil block would hide them
    const wantZ = p.st === 'cling' && Math.abs(p.d) < 0.1 ? 3.05 : 0;
    m.cz += (wantZ - m.cz) * Math.min(1, dt * 14);
    m.root.position.z += m.cz;
    if (p.st === 'cling') m.root.position.x += (p.x > 0 ? 1 : -1) * 0.12;
    m.mixer.update(frozen ? 0 : dt);

    // hit flash
    if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 7);
    for (const mt of m.toonMats) mt.uniforms.flash.value = m.flash * 0.85;
  }

  private characterBits(m: Model, p: PSnap, localId: number) {
    if (p.eff === 'sam') {
      const inRageAnim = p.anim === 'Sam_Rage';
      const at = m.action ? m.action.time / (m.action.getClip().duration || 1) : 0;
      const rt = m.clipT; // real seconds into the Rage
      const angry = (p.flags & F.RAGE) !== 0 || inRageAnim || (p.anim === 'Sam_RageEnd' && at < 0.3);
      this.bone(m, 'face_angry', angry ? 1 : 0.0001);
      this.bone(m, 'face_normal', angry ? 0.0001 : 1);
      const steamOn = (p.flags & F.RAGE) !== 0 || (inRageAnim && rt > 1.88);
      this.bone(m, 'steam', steamOn ? 1 + 0.3 * Math.sin(performance.now() / 90) : 0.0001);
      this.bone(m, 'rageprops', inRageAnim && rt > 0.1 && rt < 2.34 ? 1 : 0.0001);
      this.bone(m, 'ctrlheld', inRageAnim && rt > 0.26 && rt < 1.74 ? 1 : 0.0001);
      this.bone(m, 'swimfx', p.anim === 'Sam_Swim' || p.anim === 'Sam_Dive' ? 1 : 0.0001);
      const red = (p.flags & F.RAGE) !== 0 || (inRageAnim && rt > 1.88);
      for (const mat of m.skinMats) mat.uniforms.color.value.setRGB(red ? 0.96 : 0.84, red ? 0.34 : 0.6, red ? 0.28 : 0.45);
    }
    if (p.eff === 'ben') {
      this.bone(m, 'laser.L', 0.0001); this.bone(m, 'laser.R', 0.0001);
      if (p.flags & F.LOVE) this.bone(m, 'hearts', 1 + 0.15 * Math.sin(performance.now() / 120));
    }
    void localId;
  }

  // ---------------------------------------------------------------- events: flashes, dust, shake
  private modelFor(snap: Snap, id?: number): { m: Model; p: PSnap } | null {
    if (id === undefined) return null;
    const p = snap.players.find(q => q.id === id); if (!p) return null;
    const m = this.models.get(id)?.get(p.eff); if (!m) return null;
    return { m, p };
  }

  private event(e: GameEvent, snap: Snap) {
    const who = this.modelFor(snap, e.who);
    const z = who ? -who.p.d : e.d !== undefined ? -e.d : 0;
    const col = who ? CHARS[who.p.eff].colour : '#ffffff';
    switch (e.k) {
      case 'hit': {
        const dmg = e.dmg ?? 6, heavy = dmg >= 10 || !!e.big;
        const ang = who && (who.p.vx || who.p.vy) ? Math.atan2(who.p.vy, who.p.vx) : 0;
        if (e.src === 'beam') {
          // Ben's beam: a small steady fizz where it touches, no big impact every tick
          if (who) who.m.flash = 0.45;
          this.fx.glow(e.x, e.y + 0.3, z + 0.6, { color: 0x5aff7a, size: 1.3, life: 0.14 });
          for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2; this.fx.fleck(e.x, e.y + 0.3, z + 0.6, new THREE.Vector3(Math.cos(a) * 4, Math.sin(a) * 4, 0), { color: 0xcfffd8, size: 0.1, life: 0.2 }); }
          this.shake(0.03);
          break;
        }
        if (who) { who.m.flash = 1; who.m.sq = 0.82; }
        if (e.src === 'rage') { this.rageImpact(e.x, e.y, z, ang, heavy || !!e.big); break; }
        this.impact(e.x, e.y, z, e.big ? 1.6 : heavy ? 1.2 : 0.8, ang);
        this.shake(e.big ? 0.42 : heavy ? 0.26 : 0.12);
        if (e.big) this.fovKick = Math.max(this.fovKick, 1.5);
        break;
      }
      case 'clank':
        if (who) who.m.flash = 0.5;
        this.fx.glow(e.x, e.y, z + 0.6, { color: 0x7fc8ff, size: 1.8, life: 0.18 });
        this.fx.star(e.x, e.y, z + 0.6, 0.9, 0.2, 0xcfe8ff);
        for (let i = 0; i < 6; i++) { const a = Math.random() * Math.PI * 2; this.fx.fleck(e.x, e.y, z + 0.6, new THREE.Vector3(Math.cos(a) * 7, Math.sin(a) * 7, 0), { color: 0xbfe0ff }); }
        this.shake(0.08);
        break;
      case 'ko': this.koBlast(e.x, e.y, col); break;
      case 'riff': {
        this.fx.shock(e.x, e.y + 0.6, z + 0.3, { color: 0xff8c1a, size: 12, life: 1.0, w: 0.05 });
        this.fx.shock(e.x, e.y + 0.6, z + 0.3, { color: 0xffd23f, size: 8, life: 0.7 });
        this.fx.glow(e.x, e.y + 1, z + 0.3, { color: 0xff8c1a, size: 5, life: 0.4 });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          this.fx.fleck(e.x, e.y + 1.2, z + 0.4, new THREE.Vector3(Math.cos(a) * 5, Math.sin(a) * 5 + 1, 0), { tex: TEX.note, color: 0xffffff, additive: false, size: 0.45, life: 1.1, grav: -1 });
        }
        this.shake(0.35);
        break;
      }
      case 'slam': this.slam(e.x, e.y, z); break;
      case 'heal': this.heal(e.x, e.y - 2, z); break;
      case 'respawn':
        this.fx.glow(e.x, e.y + 0.3, z, { color: 0xffffff, size: 3, life: 0.5 });
        this.fx.shock(e.x, e.y, z, { color: 0xffffff, size: 3.5, life: 0.5 });
        for (let i = 0; i < 8; i++) this.fx.puff(e.x + (Math.random() - 0.5) * 1.6, e.y, z, 0.55, 0.6, new THREE.Vector3((Math.random() - 0.5) * 2, 0.6, 0));
        break;
      case 'ult': {
        if (who) who.m.flash = 0.8;
        const y = e.y + 1;
        this.fx.glow(e.x, y, z + 0.4, { color: col, size: 6, to: 9, life: 0.55 });
        this.fx.glow(e.x, y, z + 0.4, { color: 0xffffff, size: 2.5, life: 0.3 });
        this.fx.shock(e.x, y, z + 0.4, { color: col, size: 7, life: 0.6 });
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2 + Math.random() * 0.2;
          this.fx.streak(e.x + Math.cos(a) * 0.6, y + Math.sin(a) * 0.6, z + 0.5, a, 3 + Math.random() * 2, 0.3, 0.45, i % 2 ? col : 0xffffff, 12);
        }
        if (who?.p.eff === 'devan') { this.rumble = 0.9; this.rumbleAmt = 0.22; }
        else this.shake(0.15);
        break;
      }
      case 'jump':
        if (who && e.n === 1) { who.m.sq = 1.18; this.dust(e.x, e.y, z, 2, 0.32, 1.8); }
        if (who && e.n === 2) {
          who.m.sq = 1.12;
          this.fx.shock(e.x, e.y + 0.05, z, { color: 0xffffff, size: 2, life: 0.3, flat: true });
          for (let i = 0; i < 2; i++) this.fx.puff(e.x + (i - 0.5) * 0.3, e.y - 0.1, z, 0.28, 0.35, new THREE.Vector3((i - 0.5) * 1.6, -1.2, 0));
        }
        if (who && e.n === 3) this.water(e.x, e.y + 0.5, z, who.p.f, 1);
        break;
      case 'land':
        if (who) who.m.sq = e.big ? 0.72 : 0.84;
        if (e.big) this.dust(e.x, e.y, z, 4, 0.45, 2.6); else this.dust(e.x, e.y, z, 2, 0.3, 1.6);
        if (e.big) { this.shake(0.1); this.fx.shock(e.x, e.y + 0.05, z, { color: 0xffffff, size: 2.6, life: 0.3, flat: true }); }
        break;
      case 'bounce': {
        if (who) who.m.sq = e.n === 0 ? 1.08 : 1.25;
        const t = this.tramps.find(tr => Math.abs(tr.x - e.x) < 0.1);
        if (t) t.vel -= e.n === 0 ? 3 : 9;
        if (e.n === 1) { this.fx.shock(e.x, e.y + 0.05, z, { color: 0x7fb8ff, size: 2.4, life: 0.35, flat: true }); for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + (Math.random() - 0.5); this.fx.streak(e.x + (Math.random() - 0.5), e.y + 0.4, z, a, 1.2, 0.12, 0.3, 0xffffff, 8); } }
        if (e.n === 2) { this.fx.shock(e.x, e.y, z + 0.3, { color: 0x2fbf71, size: 3, life: 0.35 }); this.fx.star(e.x, e.y, z + 0.5, 0.9, 0.25, 0xd8ffe4); }
        break;
      }
      case 'drop': this.shake(0.3); this.flash(0.12); break;
      case 'grab': {
        const out = e.x > 0 ? 1 : -1;
        for (let i = 0; i < 4; i++) this.fx.puff(e.x + out * 0.1, e.y - 0.2 + Math.random() * 0.4, z, 0.35, 0.45, new THREE.Vector3(out * (0.5 + Math.random()), (Math.random() - 0.3) * 1.5, 0), 0xe8dccb);
        break;
      }
    }
  }

  private impact(x: number, y: number, z: number, s: number, ang: number) {
    const zz = z + 0.6;
    this.fx.glow(x, y, zz, { color: 0xfff0b0, size: 2.4 * s, life: 0.18 });
    this.fx.glow(x, y, zz, { color: 0xffffff, size: 1.0 * s, life: 0.1 });
    this.fx.star(x, y, zz, 0.78 * s, 0.18 + s * 0.04);
    const n = Math.round(3 + s * 3);
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() - 0.5) * 1.1;
      this.fx.streak(x + Math.cos(a) * 0.3 * s, y + Math.sin(a) * 0.3 * s, zz, a, (1.3 + Math.random()) * s, 0.16 * s, 0.18 + Math.random() * 0.08, 0xffffff, 11 * s);
    }
    for (let i = 0; i < Math.round(5 * s); i++) {
      const a = ang + (Math.random() - 0.5) * 2.4, sp = (6 + Math.random() * 7) * s;
      this.fx.fleck(x, y, zz, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0), { color: 0xfff2a8, size: 0.14, life: 0.3 + Math.random() * 0.15 });
    }
    if (s > 1) this.fx.shock(x, y, zz, { color: 0xfff2a8, size: 3 * s, life: 0.32 });
  }

  /** Sam's punches while raging: heavier pause, bigger hit, red and orange, the camera punches in. */
  private rageImpact(x: number, y: number, z: number, ang: number, heavy: boolean) {
    const s = heavy ? 1.9 : 1.45, zz = z + 0.6;
    this.fx.glow(x, y, zz, { color: 0xff5a36, size: 3.2 * s, to: 4.2 * s, life: 0.28 });
    this.fx.glow(x, y, zz, { color: 0xffe0a0, size: 1.6 * s, life: 0.14 });
    this.fx.star(x, y, zz, 0.85 * s, 0.22, 0xffc2a0);
    this.fx.shock(x, y, zz, { color: 0xff7a3d, size: 3.4 * s, life: 0.38 });
    this.fx.shock(x, y, zz, { color: 0xffd23f, size: 2.2 * s, life: 0.26 });
    for (let i = 0; i < 9; i++) {
      const a = ang + (Math.random() - 0.5) * 1.2;
      this.fx.streak(x + Math.cos(a) * 0.4, y + Math.sin(a) * 0.4, zz, a, (1.6 + Math.random() * 1.4) * s, 0.2 * s, 0.24, i % 3 ? 0xffffff : 0xff8a5a, 14 * s);
    }
    for (let i = 0; i < 12; i++) {
      const a = ang + (Math.random() - 0.5) * 2.6, sp = (7 + Math.random() * 9) * s;
      this.fx.fleck(x, y, zz, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0), { color: i % 2 ? 0xff7a3d : 0xffe0a0, size: 0.16, life: 0.4, grav: 6 });
    }
    this.shake(heavy ? 0.6 : 0.42);
    this.fovKick = Math.max(this.fovKick, heavy ? 3 : 2);
    this.flash(heavy ? 0.16 : 0.08);
  }

  /** A KO: a blast of light in the fighter's colour where they left the screen. */
  private koBlast(x0: number, y0: number, col: string) {
    // pin the blast to the edge of what the camera can see, like Smash
    const dist = Math.abs(this.camera.position.z);
    const hh = Math.tan((this.camera.fov * Math.PI / 180) / 2) * dist, hw = hh * this.camera.aspect;
    const cx = this.camera.position.x, cyy = this.camLook.y;
    const x = Math.max(cx - hw * 0.94, Math.min(cx + hw * 0.94, x0)), y = Math.max(cyy - hh * 0.9, Math.min(cyy + hh * 0.9, y0));
    this.shake(0.6); this.flash(0.3);
    const toCentre = Math.atan2(3 - y, -x);
    this.fx.streak(x, y, 0.5, toCentre, 30, 3.4, 0.75, col, 0);
    this.fx.streak(x, y, 0.55, toCentre, 26, 1.2, 0.55, 0xffffff, 0);
    this.fx.glow(x, y, 0.5, { color: col, size: 9, to: 13, life: 0.7 });
    this.fx.glow(x, y, 0.55, { color: 0xffffff, size: 4.5, life: 0.35 });
    this.fx.shock(x, y, 0.5, { color: 0xffffff, size: 9, life: 0.5 });
    this.fx.shock(x, y, 0.5, { color: col, size: 14, life: 0.75, w: 0.05 });
    this.fx.star(x, y, 0.6, 3.2, 0.35);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this.fx.streak(x, y, 0.55, a, 5 + Math.random() * 4, 0.45, 0.5, i % 2 ? col : 0xffffff, 18);
    }
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 10;
      this.fx.fleck(x, y, 0.6, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0), { color: [col, '#ffffff', '#ffd23f'][i % 3], size: 0.18, life: 1 + Math.random() * 0.5, grav: 9 });
    }
  }

  private heal(x: number, y: number, z: number) {
    const g = 0x5cff7a;
    this.fx.glow(x, y + 1.2, z + 0.3, { color: g, size: 3, to: 4, life: 0.9, opacity: 0.7 });
    this.fx.streak(x, y + 1.2, z + 0.3, Math.PI / 2, 4.2, 1.4, 0.9, g, 2);
    this.fx.shock(x, y + 0.05, z, { color: g, size: 3.4, life: 0.8, flat: true });
    for (let i = 0; i < 9; i++) {
      this.fx.fleck(x + (Math.random() - 0.5) * 1.4, y + 0.3 + Math.random() * 1.2, z + 0.4,
        new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.6, 0),
        { tex: TEX.plus, color: 0xffffff, additive: false, size: 0.38 + Math.random() * 0.2, life: 1 + Math.random() * 0.5, grav: -0.5 });
    }
    for (let i = 0; i < 16; i++) {
      this.fx.fleck(x + (Math.random() - 0.5) * 1.6, y + Math.random() * 2, z + 0.4,
        new THREE.Vector3((Math.random() - 0.5) * 0.6, 1 + Math.random() * 2.5, 0), { color: i % 2 ? g : 0xeaffef, size: 0.12, life: 0.9, grav: -0.3 });
    }
    this.fx.text(x, y + 2.7, z + 0.5, '+15', '#5cff7a', 1.2, 1.2);
  }

  /** Splashes for Sam's dive and swim. */
  private water(x: number, y: number, z: number, f: number, amount: number) {
    for (let i = 0; i < Math.round(16 * amount); i++) {
      const v = new THREE.Vector3(f * (1 + Math.random() * 5) + (Math.random() - 0.5) * 3, 3 + Math.random() * 5, (Math.random() - 0.5) * 2);
      this.fx.fleck(x, y, z + 0.3, v, { tex: TEX.drop, color: 0xffffff, additive: false, onTop: false, size: 0.15 + Math.random() * 0.12, life: 0.9, grav: 22 });
    }
    for (let i = 0; i < Math.round(4 * amount); i++) this.fx.puff(x + (Math.random() - 0.5), y - 0.2, z, 0.5, 0.5, new THREE.Vector3(f * Math.random() * 2, 0.8, 0), 0xbfe8ff);
    this.fx.glow(x, y, z + 0.3, { color: 0x5cc8ff, size: 2.4, life: 0.3, onTop: false, opacity: 0.8 });
  }

  /** Devan's Earthquake Slam: the biggest moment in the game. */
  private slam(x: number, y: number, z: number) {
    this.trauma = 1;
    this.rumble = 2.6; this.rumbleAmt = 0.75;
    this.fovKick = 5;
    this.flash(0.55);
    this.fx.glow(x, y + 0.5, z, { color: 0xfff0c0, size: 10, to: 16, life: 0.5 });
    this.fx.shock(x, y + 0.08, z, { color: 0xfff0c0, size: 20, life: 0.9, flat: true });
    this.fx.shock(x, y + 0.1, z, { color: 0xffffff, size: 11, life: 0.6, flat: true });
    this.fx.shock(x, y + 0.12, z, { color: 0xd8a868, size: 30, life: 1.4, flat: true, w: 0.04 });
    this.fx.shock(x, y + 1, z + 0.5, { color: 0xffffff, size: 9, life: 0.45 });
    this.dust(x, y, z, 28, 1.3, 9);
    for (let i = 0; i < 12; i++) { const a = i % 2 ? Math.PI : 0; this.fx.streak(x, y + 0.2 + Math.random() * 0.4, z + 0.5, a + (Math.random() - 0.5) * 0.3, 3 + Math.random() * 3, 0.3, 0.45, 0xffffff, 16); }
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(this.rockGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0x7a5a3c : 0x5b8f3a, transparent: true }));
      mesh.scale.setScalar(0.08 + Math.random() * 0.16);
      mesh.position.set(x + (Math.random() - 0.5) * 1.5, y + 0.1, z + (Math.random() - 0.5) * 1.5);
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 6;
      this.scene.add(mesh);
      this.fx.mesh(mesh, 1.4 + Math.random() * 0.5, new THREE.Vector3(Math.cos(a) * sp, 7 + Math.random() * 8, Math.sin(a) * sp * 0.6), 26, (Math.random() - 0.5) * 20);
    }
  }

  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }

  private flash(strength: number) {
    const el = this.flashEl;
    el.style.transition = 'none'; el.style.opacity = String(strength);
    void el.offsetWidth;
    el.style.transition = 'opacity .45s ease-out'; el.style.opacity = '0';
  }

  private dust(x: number, y: number, z: number, n: number, size: number, speed = 2.2) {
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1, a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(dir * (0.5 + Math.random()) * speed, 0.3 + Math.random() * 0.8, Math.sin(a) * speed * 0.3);
      this.fx.puff(x + dir * 0.15, y + 0.15, z, size * (0.6 + Math.random() * 0.6), 0.4 + Math.random() * 0.3, v);
    }
  }

  // speed streaks behind launched players, dust behind sprints, splashes behind Sam's dive
  private trailT = new Map<number, number>();
  private animSeen = new Map<number, string>();
  private trail(p: PSnap, cur: THREE.Vector3, dt: number) {
    const started = this.animSeen.get(p.id) !== p.anim + p.stamp;
    if (started) {
      this.animSeen.set(p.id, p.anim + p.stamp);
      if (p.anim === 'Sam_Dive') this.water(cur.x, cur.y + 0.4, cur.z, p.f, 1);
      if (p.anim === 'Praneel_Vanish') for (let i = 0; i < 6; i++) this.fx.puff(cur.x, cur.y + 0.3 + Math.random(), cur.z, 0.6, 0.5, new THREE.Vector3((Math.random() - 0.5) * 2, 0.4, 0), 0x6a4a8a);
      if (p.anim === 'Dixon_Cloud') for (let i = 0; i < 8; i++) this.fx.puff(cur.x + (Math.random() - 0.5), cur.y + 0.4 + Math.random(), cur.z, 0.8, 0.9, new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.3, 0), 0xe8f0f4);
    }
    const t = (this.trailT.get(p.id) ?? 0) + dt;
    const speed = Math.hypot(p.vx, p.vy);
    const fast = p.st === 'launch' && speed > 9;
    const sprint = p.anim === 'Dixon_Sprint';
    if (p.st === 'cling' && t > 0.09) {
      this.trailT.set(p.id, 0);
      const out = p.x > 0 ? 1 : -1;
      this.fx.puff(cur.x - out * 0.02, cur.y + 1.3, cur.z + 0.2, 0.28, 0.5, new THREE.Vector3(out * 0.6, 0.4, 0), 0xe8dccb);
      return;
    }
    const dive = p.anim === 'Sam_Dive';
    if ((fast && t > 0.025) || (sprint && t > 0.16) || (dive && t > 0.05)) {
      this.trailT.set(p.id, 0);
      if (fast) {
        const a = Math.atan2(p.vy, p.vx);
        this.fx.streak(cur.x - Math.cos(a) * 0.5, cur.y + 0.7 - Math.sin(a) * 0.5, cur.z, a, 1.6, 0.22, 0.25, 0xffffff, 0);
        if (Math.random() < 0.3) this.fx.puff(cur.x, cur.y + 0.6, cur.z, 0.35, 0.35, new THREE.Vector3(-p.vx * 0.05, -p.vy * 0.05, 0));
      } else if (dive) this.water(cur.x, cur.y + 0.3, cur.z, -p.f, 0.25);
      else this.fx.puff(cur.x - p.f * 0.3, cur.y + 0.08, cur.z, 0.24, 0.3, new THREE.Vector3(-p.f * 1, 0.4, 0));
    } else this.trailT.set(p.id, t);
  }

  // ---------------------------------------------------------------- shadows
  private shadow(m: Model, p: PSnap, cur: THREE.Vector3, in3d: boolean) {
    const d = -cur.z;
    let sy = -Infinity;
    const out = in3d && onStreet(d);
    const gy = out ? streetGround(d) : groundAt(cur.x);
    if (gy !== null && cur.y >= gy - 0.3 && (out || !in3d || (d >= STAGE.depth.front && d <= STAGE.depth.back + 0.5))) sy = gy;
    for (const pl of STAGE.platforms) if (!(pl.only3d && !in3d) && cur.x >= pl.x0 && cur.x <= pl.x1 && cur.y >= pl.y - 0.05 && pl.y > sy && (!in3d || (d >= pl.d0 && d <= pl.d1))) sy = pl.y;
    if (in3d) { const ry = roofAt(cur.x, d); if (ry !== null && cur.y >= ry - 0.1 && ry > sy) sy = ry; }
    for (const t of STAGE.trampolines) if (Math.abs(cur.x - t.x) < t.r * 0.85 && cur.y >= t.top - 0.1 && t.top > sy) sy = t.top - 0.06;
    if (sy === -Infinity || p.st === 'cling') { m.shadow.visible = false; return; }
    const k = Math.max(0, 1 - (cur.y - sy) / 7);
    m.shadow.visible = k > 0.05;
    m.shadow.position.set(cur.x, sy + 0.03, cur.z);
    const w = CHARS[p.eff].width * 1.8 * (0.45 + 0.55 * k);
    m.shadow.scale.set(w, 1, w * 0.6);
  }

  // ---------------------------------------------------------------- Ben's beam: one neon green beam out of the console he pulls off his back
  private muzzleAt = new THREE.Vector3();
  private beam(p: PSnap, cur: THREE.Vector3, dt: number, in3d = false, m?: Model) {
    let b = this.beams.get(p.id);
    const on = (p.flags & (F.LASER | F.BEAM)) !== 0 && p.eff === 'ben' && !p.out && p.st !== 'dead';
    if (!b) {
      b = new THREE.Group();
      const mat = new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, glow: { value: new THREE.Color(0x22ff5a) }, alpha: { value: 1 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float time; uniform vec3 glow; uniform float alpha; varying vec2 vUv;
          void main() {
            float v = abs(vUv.y - 0.5) * 2.0;
            float core = exp(-v * v * 70.0);
            float inner = exp(-v * v * 12.0);
            float outer = exp(-v * v * 3.0);
            float flow = 0.92 + 0.08 * sin(vUv.x * 60.0 - time * 18.0);
            float ends = smoothstep(0.0, 0.015, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
            vec3 col = glow * (outer * 0.5 + inner * 0.95) * flow + vec3(1.0) * core * 1.3 + vec3(0.7, 1.0, 0.75) * inner * 0.25;
            float a = clamp(outer * 0.75 + core, 0.0, 1.0) * alpha * ends;
            gl_FragColor = vec4(col, a);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
      const a = new THREE.Mesh(geo, mat), c = new THREE.Mesh(geo, mat);
      c.rotation.x = Math.PI / 2;
      b.add(a, c);
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xa8ffb8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.scene.add(flare, core);
      b.userData = { mat, flare, core, sparkT: 0, flat: c };
      this.beams.set(p.id, b); this.scene.add(b);
    }
    const u = b.userData as { mat: THREE.ShaderMaterial; flare: THREE.Sprite; core: THREE.Sprite; sparkT: number; flat: THREE.Mesh };
    b.visible = on; u.flare.visible = on; u.core.visible = on;
    if (!on) return;
    // the second, flat sheet is only for the 3D camera; seen edge on in 2D it shimmers
    u.flat.visible = in3d;
    this.beamTime += dt;
    u.mat.uniforms.time.value = this.beamTime;
    const strong = (p.flags & F.BEAM) !== 0;
    const w = (strong ? 0.85 : 0.6) * (1 + 0.025 * Math.sin(this.beamTime * 9));
    // the beam leaves the front of the console in his hands
    let ox = cur.x + p.f * 0.45, oy = cur.y + 1.0, oz = cur.z + 0.05;
    const muzzle = m?.bones.get('muzzle');
    if (muzzle) { muzzle.updateWorldMatrix(true, false); muzzle.getWorldPosition(this.muzzleAt); ox = this.muzzleAt.x; oy = this.muzzleAt.y; oz = this.muzzleAt.z + 0.05; }
    b.position.set(ox, oy, oz);
    b.scale.set(18 * p.f, w, w);
    const fs = (strong ? 1.6 : 1.2) * (1 + 0.04 * Math.sin(this.beamTime * 7));
    u.flare.position.set(ox, oy, oz + 0.05); u.flare.scale.setScalar(fs);
    u.core.position.set(ox, oy, oz + 0.07); u.core.scale.setScalar(fs * 0.45);
    u.sparkT += dt;
    if (u.sparkT > 0.03) {
      u.sparkT = 0;
      const along = 1 + Math.random() * 14;
      this.fx.fleck(ox + p.f * along, oy + (Math.random() - 0.5) * 0.2, oz + 0.05, new THREE.Vector3(p.f * 2, (Math.random() - 0.5) * 3, 0), { color: Math.random() < 0.5 ? 0xc8ffd2 : 0x22ff5a, size: 0.12, life: 0.25 });
    }
  }

  private respawnCloud(p: PSnap, cur: THREE.Vector3) {
    let c = this.clouds.get(p.id);
    if (!c) {
      c = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.puff, transparent: true, depthWrite: false }));
        s.position.set((i - 2.5) * 0.32, (i % 2) * 0.1, (i % 3) * 0.02);
        s.scale.setScalar(0.55 + (i % 2) * 0.15);
        c.add(s);
      }
      this.clouds.set(p.id, c); this.scene.add(c);
    }
    c.visible = p.st === 'respawn';
    c.position.set(cur.x, cur.y - 0.1 + Math.sin(performance.now() / 300) * 0.05, cur.z);
  }

  // ---------------------------------------------------------------- cameras
  private gameCamera(pts: THREE.Vector3[], in3d: boolean, dt: number) {
    let minX = -6, maxX = 6, minY = 0, maxY = 3, cz = 0;
    if (pts.length) {
      minX = Math.min(...pts.map(p => p.x)); maxX = Math.max(...pts.map(p => p.x));
      minY = Math.min(...pts.map(p => p.y)); maxY = Math.max(...pts.map(p => p.y));
      cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    }
    const cx = Math.max(-11, Math.min(11, (minX + maxX) / 2));
    // follow fighters down the side of the garden now the fall zone is lower
    const cy = Math.max(minY < -0.5 ? Math.max(-4, minY + 2) : 1.2, Math.min(8, (minY + maxY) / 2 + 1));
    const width = Math.max(15, maxX - minX + 9);
    const height = Math.max(8, maxY - minY + 6);
    const vfov = 32 * Math.PI / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    let dist = Math.max((width / 2) / Math.tan(hfov / 2), (height / 2) / Math.tan(vfov / 2));
    dist = Math.max(16, Math.min(46, dist));
    const look = new THREE.Vector3(cx, cy, in3d ? cz : 0);
    const pos = in3d
      ? look.clone().add(new THREE.Vector3(dist * 0.45, dist * 0.55, dist * 0.7))
      : new THREE.Vector3(cx, cy + 1.2, dist);
    const k = 1 - Math.pow(in3d ? 0.15 : 0.02, dt);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
    this.applyShake(dt);
  }

  private applyShake(dt: number) {
    const amt = engine.settings.shake;
    if (this.rumble > 0) { this.rumble -= dt; this.trauma = Math.max(this.trauma, this.rumbleAmt * Math.min(1, this.rumble / 0.8)); }
    this.trauma = Math.max(0, this.trauma - dt * 1.1);
    this.fovKick = Math.max(0, this.fovKick - dt * 9);
    const fov = 32 - this.fovKick * amt;
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    const s = this.trauma * this.trauma * amt;
    if (s <= 0.0001) return;
    this.shakeT += dt * 38;
    const n = (o: number) => Math.sin(this.shakeT * 1.0 + o) * 0.6 + Math.sin(this.shakeT * 2.3 + o * 1.7) * 0.4;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.camera.position.addScaledVector(right, n(1) * 1.3 * s).addScaledVector(up, n(4) * 1.0 * s);
    this.camera.rotateZ(n(7) * 0.06 * s);
  }

  private menuCamera(dt: number) {
    this.menuTime += dt;
    const a = Math.sin(this.menuTime * 0.12) * 0.35;
    this.camera.position.set(Math.sin(a) * 30, 6 + Math.sin(this.menuTime * 0.2), Math.cos(a) * 30);
    this.camera.lookAt(0, 2.5, 2);
    if (this.camera.fov !== 32) { this.camera.fov = 32; this.camera.updateProjectionMatrix(); }
    this.trauma = 0; this.rumble = 0;
    for (const byChar of this.models.values()) for (const m of byChar.values()) { m.root.visible = false; m.shadow.visible = false; }
    for (const b of this.beams.values()) { b.visible = false; b.userData.flare.visible = false; b.userData.core.visible = false; }
    for (const c of this.clouds.values()) c.visible = false;
  }

  clearPlayers() {
    for (const byChar of this.models.values()) for (const m of byChar.values()) { this.scene.remove(m.root); this.scene.remove(m.shadow); m.mixer.stopAllAction(); }
    for (const b of this.beams.values()) { b.visible = false; b.userData.flare.visible = false; b.userData.core.visible = false; }
    this.models.clear(); this.pos.clear();
  }
}

export const charColour = (c: CharId) => CHARS[c].colour;

// Sam's Rage clip is 2s; it plays over 3.5s. Each row maps real seconds onto a stretch of the clip.
const RAGE_SEGMENTS: [number, number, number][] = [
  [0.0, 0.8, 1.3],    // playing the game, drawn out
  [0.8, 0.96, 0.3],   // realising he has lost
  [0.96, 1.62, 0.66], // the throw, at full speed
  [1.62, 2.0, 0.38],  // raging, shaken three times over
  [1.62, 2.0, 0.38],
  [1.62, 2.0, 0.48],
];
function rageClipTime(real: number): number {
  let t = real;
  for (const [a, b, len] of RAGE_SEGMENTS) {
    if (t <= len) return a + (b - a) * (t / len);
    t -= len;
  }
  return 2.0;
}
