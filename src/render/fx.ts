import * as THREE from 'three';

// The effects kit: textures drawn once on a canvas, plus a pool of short lived sprites.
// Glows add light, puffs and stars are drawn in the same ink outlined style as the characters.

const INK = '#120e16';

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const TEX = {
  glow: canvasTex(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.28)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }),
  puff: canvasTex(128, (g, s) => {
    const c = s / 2, R = s * 0.4;
    g.lineWidth = s * 0.03; g.strokeStyle = 'rgba(18,14,22,0.45)';
    g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.save(); g.clip();
    g.beginPath(); g.arc(c + R * 0.35, c + R * 0.4, R * 0.95, 0, Math.PI * 2); g.fillStyle = '#e6e0ea'; g.fill();
    g.beginPath(); g.arc(c - R * 0.3, c - R * 0.35, R * 0.35, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.restore();
    g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.stroke();
  }),
  star: canvasTex(128, (g, s) => {
    const c = s / 2;
    const path = (ro: number, ri: number, n: number) => {
      g.beginPath();
      for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? ri : ro; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); }
      g.closePath();
    };
    g.lineJoin = 'round';
    path(s * 0.44, s * 0.17, 8); g.fillStyle = '#ffe9a0'; g.fill(); g.lineWidth = s * 0.022; g.strokeStyle = 'rgba(18,14,22,0.55)'; g.stroke();
    path(s * 0.3, s * 0.12, 8); g.fillStyle = '#fffdf3'; g.fill();
  }),
  streak: canvasTex(128, (g, s) => {
    const lin = g.createLinearGradient(0, 0, s, 0);
    lin.addColorStop(0, 'rgba(255,255,255,0)'); lin.addColorStop(0.35, 'rgba(255,255,255,1)'); lin.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lin;
    g.beginPath(); g.ellipse(s / 2, s / 2, s / 2, s * 0.12, 0, 0, Math.PI * 2); g.fill();
  }),
  plus: canvasTex(128, (g, s) => {
    const c = s / 2, a = s * 0.13, b = s * 0.38;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(c - a, c - b); g.lineTo(c + a, c - b); g.lineTo(c + a, c - a); g.lineTo(c + b, c - a); g.lineTo(c + b, c + a);
    g.lineTo(c + a, c + a); g.lineTo(c + a, c + b); g.lineTo(c - a, c + b); g.lineTo(c - a, c + a); g.lineTo(c - b, c + a);
    g.lineTo(c - b, c - a); g.lineTo(c - a, c - a); g.closePath();
    g.fillStyle = '#5cff7a'; g.fill(); g.lineWidth = s * 0.05; g.strokeStyle = INK; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(c - a * 0.5, c - b * 0.8, a * 0.6, b * 0.5);
  }),
  drop: canvasTex(128, (g, s) => {
    const c = s / 2;
    g.beginPath();
    g.moveTo(c, s * 0.1);
    g.bezierCurveTo(c + s * 0.32, s * 0.5, c + s * 0.3, s * 0.88, c, s * 0.88);
    g.bezierCurveTo(c - s * 0.3, s * 0.88, c - s * 0.32, s * 0.5, c, s * 0.1);
    g.fillStyle = '#5cc8ff'; g.fill(); g.lineWidth = s * 0.05; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.ellipse(c - s * 0.08, s * 0.62, s * 0.05, s * 0.1, -0.3, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  }),
  note: canvasTex(128, (g, s) => {
    g.font = `bold ${s * 0.8}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = s * 0.07; g.strokeStyle = INK; g.strokeText('♪', s / 2, s / 2);
    g.fillStyle = '#ffd23f'; g.fillText('♪', s / 2, s / 2);
  }),
};

// a soft glowing ring drawn in a shader, used for shockwaves and healing
const ringMat = (color: THREE.ColorRepresentation) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, r: { value: 0.2 }, w: { value: 0.08 }, alpha: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 color; uniform float r; uniform float w; uniform float alpha; varying vec2 vUv;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float ring = exp(-pow((d - r) / w, 2.0));
      float fill = smoothstep(r, 0.0, d) * 0.18;
      float a = (ring + fill) * alpha;
      gl_FragColor = vec4(color * (0.6 + ring * 0.8), a);
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});

interface Item {
  obj: THREE.Object3D; life: number; max: number;
  vel?: THREE.Vector3; grav?: number; drag?: number;
  size0: number; size1: number; spin?: number; fade?: 'out' | 'late' | 'in-out';
  ring?: THREE.ShaderMaterial; faceCam?: boolean; stretch?: number; baseOpacity: number;
}

export class Effects {
  private items: Item[] = [];
  private plane = new THREE.PlaneGeometry(1, 1);
  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {}

  private sprite(tex: THREE.Texture, color: THREE.ColorRepresentation, additive: boolean, onTop: boolean): THREE.Sprite {
    const m = new THREE.SpriteMaterial({
      map: tex, color, transparent: true, depthWrite: false, depthTest: !onTop,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const s = new THREE.Sprite(m);
    if (onTop) s.renderOrder = 20;
    return s;
  }

  private add(it: Omit<Item, 'life'>) {
    this.scene.add(it.obj);
    this.items.push({ ...it, life: 0 });
  }

  glow(x: number, y: number, z: number, o: { color?: THREE.ColorRepresentation; size: number; to?: number; life: number; onTop?: boolean; opacity?: number; vel?: THREE.Vector3 }) {
    const s = this.sprite(TEX.glow, o.color ?? 0xffffff, true, o.onTop ?? true);
    s.position.set(x, y, z);
    this.add({ obj: s, max: o.life, size0: o.size, size1: o.to ?? o.size * 1.4, fade: 'out', baseOpacity: o.opacity ?? 1, vel: o.vel, drag: 2 });
  }

  puff(x: number, y: number, z: number, size: number, life: number, vel: THREE.Vector3, tint: THREE.ColorRepresentation = 0xffffff) {
    const s = this.sprite(TEX.puff, tint, false, false);
    s.position.set(x, y, z);
    (s.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI * 2;
    this.add({ obj: s, max: life, size0: size * 0.5, size1: size * 1.2, vel, drag: 3.5, fade: 'late', baseOpacity: 0.8, spin: (Math.random() - 0.5) * 2 });
  }

  star(x: number, y: number, z: number, size: number, life: number, color: THREE.ColorRepresentation = 0xffffff) {
    const s = this.sprite(TEX.star, color, false, true);
    s.position.set(x, y, z);
    (s.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI;
    this.add({ obj: s, max: life, size0: size * 0.4, size1: size * 1.2, fade: 'late', baseOpacity: 0.85, spin: (Math.random() - 0.5) * 6 });
  }

  streak(x: number, y: number, z: number, angle: number, len: number, width: number, life: number, color: THREE.ColorRepresentation = 0xffffff, speed = 0) {
    const s = this.sprite(TEX.streak, color, true, true);
    s.position.set(x, y, z);
    (s.material as THREE.SpriteMaterial).rotation = angle;
    const vel = speed ? new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed, 0) : undefined;
    this.add({ obj: s, max: life, size0: width, size1: width * 0.3, stretch: len / width, fade: 'out', baseOpacity: 1, vel, drag: 4 });
  }

  fleck(x: number, y: number, z: number, vel: THREE.Vector3, o: { color?: THREE.ColorRepresentation; size?: number; life?: number; grav?: number; tex?: THREE.Texture; additive?: boolean; onTop?: boolean }) {
    const additive = o.additive ?? true;
    const s = this.sprite(o.tex ?? TEX.glow, o.color ?? 0xfff2a8, additive, o.onTop ?? true);
    s.position.set(x, y, z);
    const size = o.size ?? 0.12;
    this.add({ obj: s, max: o.life ?? 0.4, size0: size, size1: size * 0.6, vel, grav: o.grav ?? 0, drag: o.grav ? 0.4 : 3, fade: 'late', baseOpacity: 1 });
  }

  shock(x: number, y: number, z: number, o: { color: THREE.ColorRepresentation; size: number; life: number; flat?: boolean; w?: number }) {
    const mat = ringMat(o.color);
    mat.uniforms.w.value = o.w ?? 0.07;
    const m = new THREE.Mesh(this.plane, mat);
    m.position.set(x, y, z);
    if (o.flat) m.rotation.x = -Math.PI / 2;
    m.scale.setScalar(o.size);
    this.add({ obj: m, max: o.life, size0: o.size, size1: o.size, ring: mat, faceCam: !o.flat, baseOpacity: 1 });
  }

  text(x: number, y: number, z: number, str: string, color: string, size = 1, life = 1) {
    const tex = canvasTex(256, (g, s) => {
      g.font = `${s * 0.42}px 'Lilita One', 'Arial Black', sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = s * 0.06; g.strokeStyle = INK; g.lineJoin = 'round';
      g.strokeText(str, s / 2, s / 2); g.fillStyle = color; g.fillText(str, s / 2, s / 2);
    });
    const s = this.sprite(tex, 0xffffff, false, true);
    s.position.set(x, y, z);
    this.add({ obj: s, max: life, size0: size * 0.7, size1: size, vel: new THREE.Vector3(0, 1.6, 0), drag: 1.5, fade: 'late', baseOpacity: 1 });
  }

  mesh(obj: THREE.Object3D, life: number, vel: THREE.Vector3, grav: number, spin: number) {
    this.add({ obj, max: life, size0: obj.scale.x, size1: obj.scale.x, vel, grav, spin, fade: 'late', baseOpacity: 1, drag: 0.2 });
  }

  update(dt: number) {
    this.items = this.items.filter(it => {
      it.life += dt;
      const t = Math.min(1, it.life / it.max);
      const o = it.obj;
      if (it.vel) {
        if (it.grav) it.vel.y -= it.grav * dt;
        it.vel.multiplyScalar(Math.max(0, 1 - (it.drag ?? 0) * dt));
        o.position.addScaledVector(it.vel, dt);
        // bits that fall bounce once off the ground
        if (it.grav && o.position.y < 0.04 && it.vel.y < 0) { o.position.y = 0.04; it.vel.y *= -0.3; it.vel.x *= 0.5; it.vel.z *= 0.5; }
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const size = it.size0 + (it.size1 - it.size0) * ease;
      const alpha = it.fade === 'late' ? (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4) : 1 - t;
      if (it.ring) {
        it.ring.uniforms.r.value = 0.12 + ease * 0.8;
        it.ring.uniforms.w.value *= 1 - dt * 1.5;
        it.ring.uniforms.alpha.value = 1 - t * t;
        if (it.faceCam) o.lookAt(this.camera.position);
      } else if ((o as THREE.Sprite).isSprite) {
        const m = (o as THREE.Sprite).material;
        m.opacity = alpha * it.baseOpacity;
        if (it.spin) m.rotation += it.spin * dt;
        o.scale.set(size * (it.stretch ?? 1), size, 1);
      } else {
        if (it.spin) { o.rotation.x += it.spin * dt; o.rotation.y += it.spin * dt * 0.7; }
        const mm = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mm.transparent = true; mm.opacity = alpha;
      }
      if (it.life >= it.max) {
        this.scene.remove(o);
        const mt = (o as THREE.Mesh).material as THREE.Material;
        if ((o as THREE.Sprite).isSprite) {
          const sm = mt as THREE.SpriteMaterial;
          if (sm.map && !Object.values(TEX).includes(sm.map)) sm.map.dispose();
        }
        mt.dispose();
        return false;
      }
      return true;
    });
  }

  clear() { for (const it of this.items) this.scene.remove(it.obj); this.items = []; }
}
