import * as THREE from 'three';
import { CharId, CHAR_IDS } from '../game/defs';
import { Assets, cloneChar } from './assets';
import { dress, animateHat } from './dress';
import { FighterLook, NO_LOOK } from '../game/cosmetics';

// The fighter showcase on the character select screens: the picked fighter stands on a little
// spotlit stage and does their signature move, then goes back to their idle, and repeats it now and then.
// The same renderer also draws each fighter's profile picture once at start up.

const MOVES: Record<CharId, string[]> = {
  sam: ['Sam_Jab', 'Sam_Cross', 'Sam_Uppercut'],
  ben: ['Ben_TrueLove'],
  dixon: ['Dixon_RockRiff'],
  praneel: ['Praneel_Swipe', 'Praneel_ThousandCuts'],
  devan: ['Devan_BellyBump', 'Devan_BellyBounce'],
};
const IDLE: Record<CharId, string> = { sam: 'Sam_Idle', ben: 'Ben_Idle', dixon: 'Dixon_Idle', praneel: 'Praneel_Idle', devan: 'Devan_Idle' };

interface Shown { look: string; c: CharId; root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>; bones: Map<string, THREE.Bone>; queue: string[]; current: string; wait: number }

/** Hide the prop bones that only show during certain moves, the same way the match does. */
function dress2(c: CharId, bones: Map<string, THREE.Bone>, anim: string) {
  const s = (n: string, v: number) => { const b = bones.get(THREE.PropertyBinding.sanitizeNodeName(n)); if (b) b.scale.setScalar(v); };
  if (c === 'sam') {
    s('face_angry', 0.0001); s('face_normal', 1); s('steam', 0.0001); s('rageprops', 0.0001); s('ctrlheld', 0.0001); s('swimfx', 0.0001);
  }
  if (c === 'ben') {
    s('laser.L', 0.0001); s('laser.R', 0.0001);
    s('hearts', anim === 'Ben_TrueLove' ? 1 + 0.15 * Math.sin(performance.now() / 120) : 0.0001);
  }
}

export class Showcase {
  readonly canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private shown: Shown | null = null;
  private stage: THREE.Mesh;
  private glow: THREE.Mesh;
  private last = performance.now();
  readonly icons = new Map<CharId, string>();

  constructor(private assets: Assets) {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas.className = 'showcase-canvas';
    // a round little stage with a soft coloured glow under the fighter
    this.stage = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 40),
      new THREE.MeshBasicMaterial({ color: 0x1b1530 }));
    this.stage.position.y = -0.08; this.scene.add(this.stage);
    const g = document.createElement('canvas'); g.width = g.height = 128;
    const x = g.getContext('2d')!, r = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128);
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(g), transparent: true, depthWrite: false, opacity: 0.55 }));
    this.glow.position.y = 0.005; this.scene.add(this.glow);
    this.makeIcons();
    const loop = () => { requestAnimationFrame(loop); if (this.canvas.isConnected) this.tick(); };
    requestAnimationFrame(loop);
  }

  private build(c: CharId, look: FighterLook = NO_LOOK): Shown {
    const t = this.assets.chars[c];
    const root = cloneChar(t);
    const bones = new Map<string, THREE.Bone>();
    root.traverse((n: any) => { if (n.isBone) bones.set(n.name, n); });
    dress(root, bones, c, look);
    // fighters face right in the game; turn them a little toward the camera
    root.rotation.y = -0.55;
    return { look: JSON.stringify(look), c, root, mixer: new THREE.AnimationMixer(root), clips: t.clips, bones, queue: [], current: '', wait: 0 };
  }

  private playClip(s: Shown, name: string, loop: boolean) {
    const clip = s.clips.get(name); if (!clip) return;
    const a = s.mixer.clipAction(clip);
    a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true;
    const prev = s.current ? s.mixer.existingAction(s.clips.get(s.current)!) : null;
    if (prev && prev !== a) a.crossFadeFrom(prev, 0.12, false);
    a.play(); s.current = name;
  }

  /** Show a fighter in a look. Picking the same one again replays their move. */
  show(c: CharId, colour: string, look: FighterLook = NO_LOOK, replay = true) {
    if (!this.shown || this.shown.c !== c || this.shown.look !== JSON.stringify(look)) {
      if (this.shown) this.scene.remove(this.shown.root);
      this.shown = this.build(c, look);
      this.scene.add(this.shown.root);
      this.playClip(this.shown, IDLE[c], true);
    }
    (this.glow.material as THREE.MeshBasicMaterial).color.set(colour);
    if (!replay) return;
    this.shown.queue = [...MOVES[c]];
    this.shown.wait = 0.25;
  }

  private tick() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }
    const s = this.shown;
    if (s) {
      // run through the signature move, then idle, then do it again after a while
      const act = s.current ? s.mixer.existingAction(s.clips.get(s.current)!) : null;
      const moveDone = act && act.loop === THREE.LoopOnce && act.time >= act.getClip().duration - 0.02;
      if (s.wait > 0) { s.wait -= dt; if (s.wait <= 0 && s.queue.length) this.playClip(s, s.queue.shift()!, false); }
      else if (moveDone) {
        if (s.queue.length) this.playClip(s, s.queue.shift()!, false);
        else { this.playClip(s, IDLE[s.c], true); s.wait = 6; s.queue = [...MOVES[s.c]]; }
      }
      s.mixer.update(dt);
      dress2(s.c, s.bones, s.current);
      animateHat(s.root, now / 1000);
    }
    // framed with room above the head for hats
    this.camera.position.set(0, 1.45, 6.1); this.camera.lookAt(0, 1.05, 0);
    this.renderer.render(this.scene, this.camera);
  }

  // ---- profile pictures: each fighter's head and shoulders, drawn once
  private makeIcons() {
    const size = 256;
    this.renderer.setSize(size, size, false);
    this.stage.visible = false; this.glow.visible = false;
    const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 20);
    for (const c of CHAR_IDS) {
      const s = this.build(c);
      s.root.rotation.y = -0.6;
      this.scene.add(s.root);
      const idle = s.clips.get(IDLE[c]);
      if (idle) { const a = s.mixer.clipAction(idle); a.play(); s.mixer.update(0.2); }
      dress2(c, s.bones, '');
      s.root.updateMatrixWorld(true);
      // frame the top of the fighter: their big head and a bit of shoulder, whatever their height
      const box = new THREE.Box3().setFromObject(s.root, true);
      const H = box.max.y - box.min.y, mid = box.getCenter(new THREE.Vector3());
      const head = s.bones.get('head'), hp = mid.clone();
      if (head) head.getWorldPosition(hp);
      const target = new THREE.Vector3(hp.x, box.max.y - H * 0.27, hp.z);
      const dist = (H * 0.31) / Math.tan(THREE.MathUtils.degToRad(13));
      cam.position.set(target.x + dist * 0.12, target.y + H * 0.04, target.z + dist); cam.lookAt(target);
      this.renderer.render(this.scene, cam);
      this.icons.set(c, this.canvas.toDataURL('image/png'));
      this.scene.remove(s.root);
    }
    this.stage.visible = true; this.glow.visible = true;
  }
}
