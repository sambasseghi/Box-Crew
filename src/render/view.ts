import * as THREE from 'three';
import { Assets, cloneChar } from './assets';
import { setOpacity } from './toon';
import { CharId, CHARS } from '../game/defs';
import { Snap, PSnap, F } from '../game/snapshot';

const LOOPS = /(Idle|Run|Sprint|Fall|Tumble|Stunned|MogIdle|RageIdle|Swim|BeamHold|HaymakerCharge)$/;

interface Model {
  root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>;
  action: THREE.AnimationAction | null; anim: string; stamp: number;
  bones: Map<string, THREE.Bone>; skinMats: any[];
}

interface Fx { obj: THREE.Object3D; life: number; max: number; kind: string }

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 400);
  models = new Map<number, Map<CharId, Model>>();
  pos = new Map<number, THREE.Vector3>();
  fx: Fx[] = [];
  beams = new Map<number, THREE.Mesh>();
  clouds = new Map<number, THREE.Object3D>();
  camPos = new THREE.Vector3(0, 4, 30);
  camLook = new THREE.Vector3(0, 2, 0);
  menuTime = 0;

  constructor(public canvas: HTMLCanvasElement, public assets: Assets) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(assets.arena);
    const s = assets.sky;
    const toCss = (c: number[]) => '#' + new THREE.Color().setRGB(c[0], c[1], c[2]).getHexString();
    canvas.style.background = `linear-gradient(to top, ${toCss(s.low)} 0%, ${toCss(s.low)} 35%, ${toCss(s.high)} 100%)`;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  private model(p: PSnap, c: CharId): Model {
    let byChar = this.models.get(p.id);
    if (!byChar) { byChar = new Map(); this.models.set(p.id, byChar); }
    let m = byChar.get(c);
    if (!m) {
      const t = this.assets.chars[c];
      const root = cloneChar(t);
      const bones = new Map<string, THREE.Bone>();
      const skinMats: any[] = [];
      root.traverse((n: any) => {
        if (n.isBone) bones.set(n.name, n);
        if (n.isMesh && !n.userData.outline && /_Skin$/.test(n.material.name)) skinMats.push(n.material);
      });
      m = { root, mixer: new THREE.AnimationMixer(root), clips: t.clips, action: null, anim: '', stamp: -1, bones, skinMats };
      this.scene.add(root);
      byChar.set(c, m);
    }
    return m;
  }

  private play(m: Model, p: PSnap) {
    if (p.anim === m.anim && p.stamp === m.stamp) return;
    const clip = m.clips.get(p.anim);
    m.anim = p.anim; m.stamp = p.stamp;
    if (!clip) return;
    const a = m.mixer.clipAction(clip);
    a.reset();
    const loop = LOOPS.test(p.anim);
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = p.dur > 0 ? clip.duration / (p.dur / 60) : 1;
    if (m.action && m.action !== a) a.crossFadeFrom(m.action, 0.07, false);
    a.play();
    m.action = a;
  }

  // Hide or show bones that the game controls directly
  private bone(m: Model, name: string, s: number) {
    const b = m.bones.get(name);
    if (b) b.scale.setScalar(s);
  }

  update(snap: Snap | null, dt: number, localId: number) {
    if (!snap) { this.menuCamera(dt); this.renderer.render(this.scene, this.camera); return; }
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
      m.root.position.copy(cur);
      // Stances lean toward the camera, so facing left is a mirror image rather
      // than a turn. Flipping the model's depth axis mirrors it across the screen.
      m.root.rotation.y = Math.PI / 2;
      const big = p.eff === 'sam' && (p.flags & F.RAGE) && !/RageIdle/.test(p.anim);
      const sc = big ? 1.25 : 1;
      m.root.scale.set(sc, sc, p.f > 0 ? sc : -sc);
      this.play(m, p);
      m.mixer.update(dt);
      this.characterBits(m, p, localId);
      // Praneel's Shadow: nearly invisible to everyone else, see-through to yourself
      const invis = (p.flags & F.INVIS) !== 0;
      setOpacity(m.root, invis ? (p.id === localId ? 0.35 : 0.0) : (p.flags & F.INV) && p.st === 'respawn' ? (Math.sin(performance.now() / 60) > 0 ? 1 : 0.4) : 1);
      this.beam(p, cur);
      this.respawnCloud(p, cur);
    }
    // hide models for characters a player is not currently using
    for (const [id, byChar] of this.models) for (const [c, m] of byChar) if (!seen.has(id + ':' + c)) m.root.visible = false;
    for (const e of snap.events) this.spawnFx(e.k, e.x, e.y, e.big);
    this.stepFx(dt);
    this.gameCamera(alive, snap.mode3d > 0, dt);
    this.renderer.render(this.scene, this.camera);
  }

  private characterBits(m: Model, p: PSnap, localId: number) {
    const rage = (p.flags & F.RAGE) !== 0 || p.anim === 'Sam_Rage';
    if (p.eff === 'sam') {
      const at = m.action ? m.action.time / (m.action.getClip().duration || 1) : 0;
      const inRageAnim = p.anim === 'Sam_Rage';
      const angry = (p.flags & F.RAGE) !== 0 || (inRageAnim) || (p.anim === 'Sam_RageEnd' && at < 0.3);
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
    void rage; void localId;
  }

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
    c.position.set(cur.x, cur.y - 0.1, cur.z);
  }

  spawnFx(kind: string, x: number, y: number, big?: boolean) {
    let obj: THREE.Object3D;
    let max = 0.3;
    if (kind === 'hit') {
      const g = new THREE.CircleGeometry(big ? 0.7 : 0.4, 8);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 1; i < pos.count; i++) if (i % 2 === 0) pos.setXYZ(i, pos.getX(i) * 0.35, pos.getY(i) * 0.35, 0);
      obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: big ? 0xfff2a8 : 0xffffff, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      obj.position.set(x, y, 0.6);
      max = big ? 0.35 : 0.2;
    } else if (kind === 'slam' || kind === 'riff') {
      const g = new THREE.RingGeometry(0.8, 1.0, 48);
      obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: kind === 'slam' ? 0xfff0c0 : 0xff8c1a, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      if (kind === 'slam') { obj.rotation.x = -Math.PI / 2; obj.position.set(x, y + 0.05, 0); }
      else obj.position.set(x, y + 0.6, 0.3);
      max = kind === 'slam' ? 0.8 : 1.2;
    } else if (kind === 'ko') {
      const g = new THREE.CircleGeometry(2.5, 12);
      obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      obj.position.set(Math.max(-19, Math.min(19, x)), Math.max(-5, Math.min(15, y)), 0.5);
      max = 0.4;
    } else if (kind === 'heal') {
      const g = new THREE.RingGeometry(0.6, 0.75, 24);
      obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x5cff7a, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
      obj.position.set(x, y, 0.4); max = 0.7;
    } else return;
    this.scene.add(obj);
    this.fx.push({ obj, life: 0, max, kind });
  }

  private stepFx(dt: number) {
    this.fx = this.fx.filter(f => {
      f.life += dt;
      const t = f.life / f.max;
      const m = (f.obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = 1 - t;
      const s = f.kind === 'slam' ? 1 + t * 6 : f.kind === 'riff' ? 1 + t * 14 : f.kind === 'heal' ? 1 + t : 1 + t * 1.5;
      f.obj.scale.setScalar(s);
      if (f.kind !== 'slam') f.obj.lookAt(this.camera.position);
      if (t >= 1) { this.scene.remove(f.obj); (f.obj as THREE.Mesh).geometry.dispose(); return false; }
      return true;
    });
  }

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
    const vfov = this.camera.fov * Math.PI / 180;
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
  }

  private menuCamera(dt: number) {
    this.menuTime += dt;
    const a = Math.sin(this.menuTime * 0.12) * 0.35;
    this.camera.position.set(Math.sin(a) * 30, 6 + Math.sin(this.menuTime * 0.2), Math.cos(a) * 30);
    this.camera.lookAt(0, 2.5, 2);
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
