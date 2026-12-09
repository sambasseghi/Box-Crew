import * as THREE from 'three';
import { makeToon, makeOutline } from './toon';

// Easter egg: a little dodo skeleton buried in the clay, lying on its side and facing the camera.
// Built from simple bone shapes in the same ink outlined style as the rest of the garden.

export function buildDodo(): THREE.Group {
  const g = new THREE.Group();
  const bone = makeToon({ name: 'Bone', color: [0.95, 0.91, 0.8], kind: 'toon', alpha: 1 });
  const dark = makeToon({ name: 'Socket', color: [0.16, 0.11, 0.09], kind: 'toon', alpha: 1 });
  const line = makeOutline(0.006);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, outline = true) => {
    const m = new THREE.Mesh(geo, mat);
    if (outline) m.add(new THREE.Mesh(geo, line));
    g.add(m);
    return m;
  };
  const ball = (x: number, y: number, rx: number, ry = rx, mat: THREE.Material = bone, outline = true) => {
    const m = add(new THREE.SphereGeometry(1, 14, 10), mat, outline);
    m.position.set(x, y, 0); m.scale.set(rx, ry, Math.min(rx, ry) * 0.7);
    return m;
  };
  // a bone between two points, with knobbly ends
  const stick = (x1: number, y1: number, x2: number, y2: number, r: number) => {
    const a = new THREE.Vector3(x1, y1, 0), b = new THREE.Vector3(x2, y2, 0);
    const len = a.distanceTo(b);
    const m = add(new THREE.CylinderGeometry(r, r, len, 8), bone);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    ball(x1, y1, r * 1.6); ball(x2, y2, r * 1.6);
  };

  // skull, eye socket and the big hooked beak
  ball(-0.42, 0.19, 0.15, 0.11);
  ball(-0.45, 0.21, 0.035, 0.035, dark, false).position.z = 0.09;
  const beak = add(new THREE.ConeGeometry(0.065, 0.24, 10), bone);
  beak.position.set(-0.62, 0.15, 0); beak.rotation.z = Math.PI / 2 + 0.25; beak.scale.z = 0.7;
  ball(-0.73, 0.1, 0.035, 0.045);
  ball(-0.56, 0.12, 0.05, 0.03); // lower jaw

  // curved neck then the spine
  const neck: [number, number][] = [[-0.3, 0.14], [-0.25, 0.1], [-0.2, 0.07], [-0.15, 0.06], [-0.1, 0.06]];
  for (const [x, y] of neck) ball(x, y, 0.032);
  for (let i = 0; i < 8; i++) ball(-0.05 + i * 0.05, 0.06 - i * 0.004, 0.028);

  // ribs hanging down from the spine
  for (let i = 0; i < 6; i++) {
    const rib = add(new THREE.TorusGeometry(0.11 - Math.abs(i - 2.5) * 0.012, 0.011, 6, 14, Math.PI * 0.8), bone);
    rib.position.set(0.0 + i * 0.045, -0.04, 0);
    rib.rotation.set(0, 0, Math.PI * 1.1 + i * 0.03);
    rib.scale.z = 0.6;
  }

  // pelvis, the stubby tail and a tiny useless wing
  ball(0.33, 0.02, 0.1, 0.06);
  for (let i = 0; i < 3; i++) ball(0.44 + i * 0.04, 0.05 + i * 0.015, 0.024 - i * 0.004);
  stick(0.0, 0.0, -0.04, -0.1, 0.012);
  stick(-0.04, -0.1, 0.05, -0.16, 0.01);

  // two sturdy legs with splayed toes
  for (const [dx, dy] of [[0, 0], [0.07, -0.02]] as const) {
    stick(0.3 + dx, -0.03 + dy, 0.22 + dx, -0.21 + dy, 0.02);
    stick(0.22 + dx, -0.21 + dy, 0.34 + dx, -0.33 + dy, 0.017);
    for (const a of [-0.5, 0, 0.5]) {
      const tx = 0.34 + dx + Math.cos(a - 0.3) * 0.1, ty = -0.33 + dy + Math.sin(a - 0.3) * 0.06 - 0.02;
      stick(0.34 + dx, -0.33 + dy, tx, ty, 0.009);
    }
  }

  g.rotation.z = -0.08;
  g.scale.setScalar(1.15);
  return g;
}
