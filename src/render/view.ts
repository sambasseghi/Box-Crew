import * as THREE from 'three';
import { Assets, cloneChar } from './assets';
import { setOpacity, makeToon, makeOutline } from './toon';
import { CharId, CHARS, statScale } from '../game/defs';
import { Snap, PSnap, F } from '../game/snapshot';
import { GameEvent } from '../game/sim';
import { STAGE } from '../game/stage';
import { engine } from '../audio/engine';

const LOOPS = /(Idle|Run|Sprint|Fall|Tumble|Stunned|MogIdle|RageIdle|Swim|BeamHold|HaymakerCharge)$/;
const MOVE_ANIMS = /_(Idle|Run|Sprint|Fall|Jump|Land|RageIdle|MogIdle)$/;
const HIT_ANIMS = /_(Hit|Launch|Tumble|Stunned)$/;
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1);

interface Model {
  root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>;
  action: THREE.AnimationAction | null; anim: string; stamp: number;
  bones: Map<string, THREE.Bone>; skinMats: any[]; toonMats: THREE.ShaderMaterial[];
  flash: number; sq: number; sqv: number; lean: number; spin: number;
}

interface Fx { obj: THREE.Object3D; life: number; max: number; kind: string; vel?: THREE.Vector3; spin?: number; grow?: number }

interface Tramp { group: THREE.Group; mat: THREE.Mesh; dip: number; vel: number; x: number }

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 400);
  models = new Map<number, Map<CharId, Model>>();
  pos = new Map<number, THREE.Vector3>();
  fx: Fx[] = [];
  beams = new Map<number, THREE.Mesh>();
  clouds = new Map<number, THREE.Object3D>();
  tramps: Tramp[] = [];
  camPos = new THREE.Vector3(0, 4, 30);
  camLook = new THREE.Vector3(0, 2, 0);
  menuTime = 0;
  // screen shake: trauma builds from impacts and fades out; rumble holds it up for a while
  trauma = 0; rumble = 0; rumbleAmt = 0; fovKick = 0; shakeT = 0;
  flashEl: HTMLDivElement;
  private puffGeo = new THREE.SphereGeometry(1, 8, 6);
  private rockGeo = new THREE.DodecahedronGeometry(1, 0);

  constructor(public canvas: HTMLCanvasElement, public assets: Assets) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(assets.arena);
    const s = assets.sky;
    const toCss = (c: number[]) => '#' + new THREE.Color().setRGB(c[0], c[1], c[2]).getHexString();
    canvas.style.background = `linear-gradient(to top, ${toCss(s.low)} 0%, ${toCss(s.low)} 35%, ${toCss(s.high)} 100%)`;
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'screen-flash';
    document.body.appendChild(this.flashEl);
    for (const t of STAGE.trampolines) this.buildTrampoline(t.x, t.d, t.r, t.top);
    this.resize();
    window.addEventListener('resize', () => this.resize());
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
    this.scene.add(g);
    this.tramps.push({ group: g, mat, dip: 0, vel: 0, x });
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
      t.mat.position.y = STAGE.trampolines[0].top - 0.04 - t.dip * 0.32;
      t.mat.scale.setScalar(1 - Math.abs(t.dip) * 0.04);
    }
  }

  // ---------------------------------------------------------------- characters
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
      m = { root, mixer: new THREE.AnimationMixer(root), clips: t.clips, action: null, anim: '', stamp: -1, bones, skinMats, toonMats,
        flash: 0, sq: 1, sqv: 0, lean: 0, spin: 0 };
      this.scene.add(root);
      byChar.set(c, m);
    }
    return m;
  }

  private play(m: Model, p: PSnap) {
    if (p.anim === m.anim && p.stamp === m.stamp) return;
    const clip = m.clips.get(p.anim);
    const prevAnim = m.anim;
    m.anim = p.anim; m.stamp = p.stamp;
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

  private bone(m: Model, name: string, s: number) {
    const b = m.bones.get(name);
    if (b) b.scale.setScalar(s);
  }

  update(snap: Snap | null, dt: number, localId: number) {
    if (!snap) {
      this.menuCamera(dt);
      this.stepTrampolines(dt);
      this.stepFx(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    for (const e of snap.events) this.event(e, snap);
    const alive: THREE.Vector3[] = [];
    const seen = new Set<string>();
    for (const p of snap.players) {
      const target = new THREE.Vector3(p.x, p.y, -p.d);
      let cur = this.pos.get(p.id);
      if (!cur || target.distanceTo(cur) > 3) { cur = target.clone(); this.pos.set(p.id, cur); }
      cur.lerp(target, 1 - Math.pow(0.0001, dt));
      const show = !p.out && p.st !== 'dead';
      const m = this.model(p, p.eff);
      seen.add(p.id + ':' + p.eff);
      m.root.visible = show;
      if (!show) continue;
      alive.push(cur);
      this.pose(m, p, cur, dt);
      this.characterBits(m, p, localId);
      // Praneel's Shadow: nearly invisible to everyone else, see-through to yourself
      const invis = (p.flags & F.INVIS) !== 0;
      setOpacity(m.root, invis ? (p.id === localId ? 0.35 : 0.0) : (p.flags & F.INV) && p.st === 'respawn' ? (Math.sin(performance.now() / 60) > 0 ? 1 : 0.4) : 1);
      this.beam(p, cur);
      this.respawnCloud(p, cur);
      this.trail(p, cur, dt);
    }
    for (const [id, byChar] of this.models) for (const [c, m] of byChar) if (!seen.has(id + ':' + c)) m.root.visible = false;
    this.stepTrampolines(dt);
    this.stepFx(dt);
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
    m.lean += (wantLean - m.lean) * Math.min(1, dt * 9);
    m.root.quaternion.setFromAxisAngle(Y_AXIS, Math.PI / 2);
    const tilt = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -m.lean * p.f);
    m.root.quaternion.premultiply(tilt);

    this.play(m, p);
    // run cycles keep pace with actual speed so feet don't slide
    if (m.action && /_(Run|Sprint)$/.test(p.anim)) m.action.timeScale = Math.max(0.6, Math.min(1.5, Math.abs(p.vx) / runBase));
    m.mixer.update(frozen ? 0 : dt);

    // hit flash
    if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 7);
    for (const mt of m.toonMats) mt.uniforms.flash.value = m.flash * 0.85;
  }

  private characterBits(m: Model, p: PSnap, localId: number) {
    if (p.eff === 'sam') {
      const at = m.action ? m.action.time / (m.action.getClip().duration || 1) : 0;
      const inRageAnim = p.anim === 'Sam_Rage';
      const angry = (p.flags & F.RAGE) !== 0 || inRageAnim || (p.anim === 'Sam_RageEnd' && at < 0.3);
      this.bone(m, 'face_angry', angry ? 1 : 0.0001);
      this.bone(m, 'face_normal', angry ? 0.0001 : 1);
      const steamOn = (p.flags & F.RAGE) !== 0 || (inRageAnim && at > 0.62);
      this.bone(m, 'steam', steamOn ? 1 + 0.3 * Math.sin(performance.now() / 90) : 0.0001);
      this.bone(m, 'rageprops', inRageAnim && at > 0.03 && at < 0.85 ? 1 : 0.0001);
      this.bone(m, 'ctrlheld', inRageAnim && at > 0.08 && at < 0.55 ? 1 : 0.0001);
      this.bone(m, 'swimfx', p.anim === 'Sam_Swim' ? 1 : 0.0001);
      const red = (p.flags & F.RAGE) !== 0 || (inRageAnim && at > 0.62);
      for (const mat of m.skinMats) mat.uniforms.color.value.setRGB(red ? 0.96 : 0.84, red ? 0.34 : 0.6, red ? 0.28 : 0.45);
    }
    if (p.eff === 'ben') {
      const mog = (p.flags & F.MOG) !== 0;
      if (mog && !/Mog/.test(p.anim)) { this.bone(m, 'eye.L', 1.55); this.bone(m, 'eye.R', 1.55); }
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
    const z = who ? -who.p.d : 0;
    switch (e.k) {
      case 'hit': {
        const dmg = e.dmg ?? 6;
        if (who) { who.m.flash = 1; who.m.sq = 0.82; }
        this.spark(e.x, e.y, z, e.big ? 1.6 : dmg >= 10 ? 1.2 : 0.8);
        this.shake(e.big ? 0.42 : dmg >= 10 ? 0.26 : 0.12);
        if (e.big) this.fovKick = Math.max(this.fovKick, 1.5);
        break;
      }
      case 'clank': if (who) who.m.flash = 0.5; this.spark(e.x, e.y, z, 0.6, 0xbfe0ff); this.shake(0.08); break;
      case 'ko': this.ring(e.x, e.y, 0, 0xffffff, 2.5, 0.45, 9, true); this.shake(0.6); this.flash(0.25); break;
      case 'riff': this.ring(e.x, e.y + 0.6, z + 0.3, 0xff8c1a, 1, 1.2, 14); this.ring(e.x, e.y + 0.6, z + 0.3, 0xffd23f, 0.7, 1.0, 10); this.shake(0.35); break;
      case 'slam': this.slam(e.x, e.y, z); break;
      case 'heal': this.ring(e.x, e.y, z + 0.4, 0x5cff7a, 0.7, 0.7, 2); break;
      case 'respawn': for (let i = 0; i < 8; i++) this.puff(e.x + (Math.random() - 0.5) * 1.5, e.y, z, 0.25, 0.6); break;
      case 'ult':
        if (who) who.m.flash = 0.7;
        this.ring(e.x, e.y + 1, z + 0.3, 0xffffff, 0.6, 0.4, 6);
        if (who?.p.eff === 'devan') { this.rumble = 0.9; this.rumbleAmt = 0.22; }
        else this.shake(0.15);
        break;
      case 'jump':
        if (who && e.n === 1) { who.m.sq = 1.18; this.dust(e.x, e.y, z, 5, 0.18); }
        if (who && e.n === 2) { who.m.sq = 1.12; this.ring(e.x, e.y + 0.1, z, 0xffffff, 0.35, 0.25, 3, false, true); }
        break;
      case 'land':
        if (who) who.m.sq = e.big ? 0.72 : 0.84;
        this.dust(e.x, e.y, z, e.big ? 10 : 5, e.big ? 0.3 : 0.2);
        if (e.big) this.shake(0.1);
        break;
      case 'bounce': {
        if (who) who.m.sq = e.n === 0 ? 1.08 : 1.25;
        const t = this.tramps.find(tr => Math.abs(tr.x - e.x) < 0.1);
        if (t) t.vel -= e.n === 0 ? 3 : 9;
        if (e.n === 2) this.ring(e.x, e.y, z + 0.3, 0x2fbf71, 0.6, 0.35, 4);
        break;
      }
    }
  }

  /** Devan's Earthquake Slam: the biggest moment in the game. */
  private slam(x: number, y: number, z: number) {
    this.trauma = 1;
    this.rumble = 2.6; this.rumbleAmt = 0.75;
    this.fovKick = 5;
    this.flash(0.55);
    this.ring(x, y + 0.05, z, 0xfff0c0, 0.9, 0.9, 16, false, false, true);
    this.ring(x, y + 0.05, z, 0xffffff, 0.6, 0.6, 9, false, false, true);
    this.ring(x, y + 0.08, z, 0xc8a070, 1.2, 1.4, 26, false, false, true);
    this.dust(x, y, z, 26, 0.55, 9);
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(this.rockGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0x7a5a3c : 0x5b8f3a, transparent: true }));
      const s = 0.08 + Math.random() * 0.16;
      mesh.scale.setScalar(s);
      mesh.position.set(x + (Math.random() - 0.5) * 1.5, y + 0.1, z + (Math.random() - 0.5) * 1.5);
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 6;
      this.scene.add(mesh);
      this.fx.push({ obj: mesh, life: 0, max: 1.4 + Math.random() * 0.5, kind: 'rock', vel: new THREE.Vector3(Math.cos(a) * sp, 7 + Math.random() * 8, Math.sin(a) * sp * 0.6), spin: (Math.random() - 0.5) * 20 });
    }
  }

  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }

  private flash(strength: number) {
    const el = this.flashEl;
    el.style.transition = 'none'; el.style.opacity = String(strength);
    void el.offsetWidth;
    el.style.transition = 'opacity .45s ease-out'; el.style.opacity = '0';
  }

  // ---------------------------------------------------------------- effect builders
  private spark(x: number, y: number, z: number, size: number, color = 0xfff2a8) {
    const g = new THREE.CircleGeometry(0.45 * size, 10);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 1; i < pos.count; i++) if (i % 2 === 0) pos.setXYZ(i, pos.getX(i) * 0.3, pos.getY(i) * 0.3, 0);
    const star = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthTest: false }));
    star.position.set(x, y, z + 0.6); star.rotation.z = Math.random() * Math.PI;
    star.renderOrder = 10;
    this.scene.add(star);
    this.fx.push({ obj: star, life: 0, max: 0.16 + size * 0.06, kind: 'spark', grow: 1.6 });
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.18 * size, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, depthTest: false }));
    core.position.set(x, y, z + 0.65); core.renderOrder = 11;
    this.scene.add(core);
    this.fx.push({ obj: core, life: 0, max: 0.1 + size * 0.04, kind: 'spark', grow: 2.2 });
    // flecks flying out
    for (let i = 0; i < Math.round(4 + size * 4); i++) {
      const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, depthTest: false }));
      m.scale.setScalar(0.035 + Math.random() * 0.03); m.renderOrder = 10;
      m.position.set(x, y, z + 0.6);
      const a = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 5) * size;
      this.scene.add(m);
      this.fx.push({ obj: m, life: 0, max: 0.25 + Math.random() * 0.15, kind: 'fleck', vel: new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0) });
    }
  }

  private ring(x: number, y: number, z: number, color: number, r: number, max: number, grow: number, faceCam = false, small = false, flat = false) {
    const g = new THREE.RingGeometry(r * (small ? 0.75 : 0.82), r, 48);
    const obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
    if (flat || small) obj.rotation.x = -Math.PI / 2;
    obj.position.set(Math.max(-19, Math.min(19, x)), Math.max(-5, Math.min(15, y)), z);
    this.scene.add(obj);
    this.fx.push({ obj, life: 0, max, kind: faceCam ? 'ringCam' : 'ring', grow });
  }

  private puff(x: number, y: number, z: number, size: number, max: number, vel?: THREE.Vector3) {
    const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color: 0xf4efe6, transparent: true, opacity: 0.9, depthWrite: false }));
    m.position.set(x, y + size * 0.6, z);
    m.scale.setScalar(size);
    this.scene.add(m);
    this.fx.push({ obj: m, life: 0, max, kind: 'puff', vel: vel ?? new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.5, 0), grow: 1.6 });
  }

  private dust(x: number, y: number, z: number, n: number, size: number, speed = 2.2) {
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1, a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(dir * (0.5 + Math.random()) * speed, 0.3 + Math.random() * 0.8, Math.sin(a) * speed * 0.4);
      this.puff(x + dir * 0.15, y, z, size * (0.6 + Math.random() * 0.6), 0.35 + Math.random() * 0.3, v);
    }
  }

  // speed lines behind launched players, dust behind Dixon's sprint
  private trailT = new Map<number, number>();
  private trail(p: PSnap, cur: THREE.Vector3, dt: number) {
    const t = (this.trailT.get(p.id) ?? 0) + dt;
    const fast = p.st === 'launch' && Math.hypot(p.vx, p.vy) > 9;
    const sprint = p.anim === 'Dixon_Sprint' || (p.st === 'dodge' && p.eff === 'sam');
    if ((fast && t > 0.03) || (sprint && t > 0.07)) {
      this.trailT.set(p.id, 0);
      if (fast) this.puff(cur.x, cur.y + 0.6, cur.z, 0.16, 0.3, new THREE.Vector3(-p.vx * 0.05, -p.vy * 0.05, 0));
      else this.puff(cur.x - p.f * 0.3, cur.y, cur.z, 0.14, 0.35, new THREE.Vector3(-p.f * 1.2, 0.6, 0));
    } else this.trailT.set(p.id, t);
  }

  private stepFx(dt: number) {
    this.fx = this.fx.filter(f => {
      f.life += dt;
      const t = Math.min(1, f.life / f.max);
      const mesh = f.obj as THREE.Mesh;
      const m = mesh.material as THREE.MeshBasicMaterial;
      switch (f.kind) {
        case 'spark': m.opacity = 1 - t; f.obj.scale.setScalar(1 + t * (f.grow ?? 1.5)); f.obj.lookAt(this.camera.position); break;
        case 'fleck': f.obj.position.addScaledVector(f.vel!, dt); f.vel!.multiplyScalar(1 - dt * 6); m.opacity = 1 - t; break;
        case 'ring': case 'ringCam': {
          m.opacity = 1 - t * t;
          const s = 1 + (1 - Math.pow(1 - t, 2.5)) * (f.grow ?? 3);
          f.obj.scale.setScalar(s);
          if (f.kind === 'ringCam') f.obj.lookAt(this.camera.position);
          break;
        }
        case 'puff': {
          f.obj.position.addScaledVector(f.vel!, dt); f.vel!.multiplyScalar(1 - dt * 3);
          const base = f.obj.userData.base ?? (f.obj.userData.base = f.obj.scale.x);
          f.obj.scale.setScalar(base * (1 + t * (f.grow ?? 1)));
          m.opacity = 0.9 * (1 - t);
          break;
        }
        case 'rock': {
          f.vel!.y -= 26 * dt;
          f.obj.position.addScaledVector(f.vel!, dt);
          f.obj.rotation.x += f.spin! * dt; f.obj.rotation.y += f.spin! * dt * 0.7;
          if (f.obj.position.y < 0.05 && f.vel!.y < 0) { f.obj.position.y = 0.05; f.vel!.y *= -0.35; f.vel!.x *= 0.6; f.vel!.z *= 0.6; }
          m.opacity = t > 0.7 ? (1 - t) / 0.3 : 1;
          break;
        }
      }
      if (f.life >= f.max) {
        this.scene.remove(f.obj);
        if (mesh.geometry !== this.puffGeo && mesh.geometry !== this.rockGeo) mesh.geometry.dispose();
        m.dispose();
        return false;
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- beams and clouds
  private beam(p: PSnap, cur: THREE.Vector3) {
    let b = this.beams.get(p.id);
    const on = (p.flags & (F.LASER | F.BEAM)) !== 0 && p.eff === 'ben';
    if (!b) {
      const g = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
      g.rotateZ(Math.PI / 2); g.translate(0.5, 0, 0);
      const outer = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x1f6bff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      const core = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xbfe6ff, toneMapped: false }));
      core.scale.set(1, 0.4, 0.4); outer.add(core);
      b = outer; this.beams.set(p.id, b); this.scene.add(b);
    }
    b.visible = on;
    if (!on) return;
    const w = 0.07 + 0.015 * Math.sin(performance.now() / 30);
    b.position.set(cur.x + p.f * 0.35, cur.y + 1.55, cur.z);
    b.scale.set(18 * p.f, w * 2, w * 2);
  }

  private respawnCloud(p: PSnap, cur: THREE.Vector3) {
    let c = this.clouds.get(p.id);
    if (!c) {
      c = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.35 + (i % 2) * 0.1, 12, 8), mat);
        s.position.set((i - 2) * 0.35, 0, 0); s.scale.y = 0.6; c.add(s);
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
    const cy = Math.max(1.2, Math.min(8, (minY + maxY) / 2 + 1));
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
    for (const byChar of this.models.values()) for (const m of byChar.values()) m.root.visible = false;
    for (const b of this.beams.values()) b.visible = false;
    for (const c of this.clouds.values()) c.visible = false;
  }

  clearPlayers() {
    for (const byChar of this.models.values()) for (const m of byChar.values()) { this.scene.remove(m.root); m.mixer.stopAllAction(); }
    this.models.clear(); this.pos.clear();
  }
}

export const charColour = (c: CharId) => CHARS[c].colour;
