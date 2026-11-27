import {
  CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import type { Point } from '../content/types';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { bake } from './Batch';
import { joint, paint, part } from './Models';
import { surfaces } from './Textures';

const petalGeometry = new SphereGeometry(1, 12, 9);
const outline = petalGeometry.attributes.position;
for (let i = 0; i < outline.count; i++) {
  const y = outline.getY(i), taper = 0.78 + y * 0.28;
  outline.setXYZ(i, outline.getX(i) * taper, y, outline.getZ(i) * taper + 0.25 * (1 - y) ** 2);
}
petalGeometry.computeVertexNormals();

function petal(root: Group, tint: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  const mesh = new Mesh(petalGeometry, paint(tint, surfaces.leaves));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  root.add(mesh);
  return mesh;
}

function expression(open: boolean) {
  const shape = new Shape();
  shape.moveTo(-0.105, open ? 0.037 : -0.004);
  shape.quadraticCurveTo(-0.014, open ? -0.008 : -0.042, 0.105, open ? 0.049 : -0.003);
  shape.quadraticCurveTo(0.058, open ? -0.088 : -0.067, -0.022, open ? -0.050 : -0.056);
  shape.quadraticCurveTo(-0.076, -0.05, -0.105, open ? 0.037 : -0.004);
  shape.closePath();
  return new ShapeGeometry(shape, 5);
}
const eyes = [expression(false), expression(true)];
const darkEye = new MeshBasicMaterial({ color: 0xa17163 });
const amber = new MeshBasicMaterial({ color: 0xffb64f });
const stalk = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(0, 0, 0), new Vector3(0.03, 0.29, -0.10), new Vector3(-0.035, 0.68, -0.12),
  new Vector3(0, 1, 0),
]), 9, 0.19, 7, false);
const curl = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(0.01, 0.47, -0.05), new Vector3(-0.10, 0.77, -0.12),
  new Vector3(0.11, 0.90, -0.14), new Vector3(0.31, 0.75, -0.035),
]), 10, 0.066, 7, false);
const up = new Vector3(0, 1, 0);

export class CaveBloom {
  readonly root: Group;
  private readonly head: Group;
  private readonly stem: Mesh;
  private readonly open: Group;
  private readonly closed: Group;
  private readonly jaw: Group;
  private readonly direction = new Vector3();

  constructor(parent: Group, private readonly home: Point, private readonly index: number, private readonly facing: number) {
    this.root = joint(parent, 'cave-bloom-' + index, home[0], 0, home[1]);
    this.stem = new Mesh(stalk, paint(0x996e77, surfaces.leaves));
    this.root.add(this.stem);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5 + 0.23;
      const leaf = petal(this.root, i % 2 ? 0x868657 : 0x676b43, Math.sin(angle) * 0.37, 0.19, Math.cos(angle) * 0.37,
        0.28, 0.46, 0.13);
      leaf.rotation.set(-1.15, angle, 0, 'YXZ');
    }
    this.head = joint(this.root, 'petal-hood');
    const hue = [0xb97c85, 0xab6d82, 0xb07b96][index % 3];
    part(this.head, 'ball', 0x513243, 0, 0.06, 0.06, 0.53, 0.46, 0.46, surfaces.fur);
    for (const sign of [-1, 1]) {
      const wing = petal(this.head, hue, sign * 0.37, 0.24, 0.23, 0.36, 0.46, 0.15);
      wing.rotation.z = sign * 0.65;
      wing.rotation.y = sign * 0.58;
      const back = petal(this.head, 0x986577, sign * 0.34, 0.23, -0.20, 0.40, 0.44, 0.17);
      back.rotation.set(0.34, sign * 1.82, sign * 0.29);
    }
    petal(this.head, hue, 0, 0.36, 0.38, 0.36, 0.39, 0.14).rotation.x = 0.27;
    this.head.add(new Mesh(curl, paint(0x9a6477, surfaces.wood)));
    petal(this.head, 0x9f945c, 0.34, 0.70, 0.03, 0.13, 0.23, 0.058).rotation.z = -0.63;
    petal(this.head, 0x817a4f, -0.21, 0.72, -0.09, 0.105, 0.17, 0.051).rotation.z = 0.87;
    this.closed = joint(this.head, 'sleeping-eyes', 0, 0.007, 0.511);
    this.open = joint(this.head, 'amber-eyes', 0, 0.017, 0.528);
    for (const sign of [-1, 1]) {
      for (const [i, group] of [this.closed, this.open].entries()) {
        const lid = new Mesh(eyes[i], i ? amber : darkEye);
        lid.position.x = sign * 0.201;
        lid.rotation.z = sign * (i ? 0.32 : 0.11);
        group.add(lid);
      }
    }
    this.jaw = joint(this.head, 'jaw', 0, -0.18, 0.31);
    part(this.jaw, 'ball', 0x2d1e2c, 0, -0.025, 0.093, 0.345, 0.25, 0.127);
    part(this.jaw, 'ball', 0xb46c6c, 0, -0.21, 0.127, 0.30, 0.097, 0.133);
    for (const side of [-1, 1]) {
      part(this.jaw, 'cone', 0xf5c293, side * 0.18, 0.105, 0.195, 0.07, 0.15, 0.057).rotation.z = Math.PI;
      part(this.jaw, 'cone', 0xf5c293, side * 0.17, -0.168, 0.211, 0.065, 0.14, 0.052);
    }
    bake(this.jaw); bake(this.head);
    this.update(0);
  }

  update(time: number, challenge?: CaveChallenge) {
    const listening = challenge?.listeners.has(this.index);
    const lunge = listening ? challenge?.lungeAmount ?? 0 : 0;
    const rise = listening ? Math.max(challenge?.alertAmount ?? 0, Math.min(1, lunge * 6)) : 0;
    const dx = (challenge?.targetX ?? this.home[0]) - this.home[0];
    const dz = (challenge?.targetZ ?? this.home[1]) - this.home[1];
    this.root.rotation.y = lunge > 0 ? Math.atan2(dx, dz) : this.facing;
    const y = 0.49 + rise * 0.88 + Math.sin(time * 2.4 + this.index) * 0.028;
    const z = lunge * Math.max(0, Math.hypot(dx, dz) - 0.40);
    this.head.position.set(0, y, z);
    this.head.rotation.x = lunge * 0.57 - (1 - rise) * 0.16;
    this.direction.set(0, y, z);
    this.stem.scale.y = this.direction.length();
    this.stem.quaternion.setFromUnitVectors(up, this.direction.normalize());
    this.closed.visible = rise < 0.12;
    this.open.visible = !this.closed.visible;
    this.open.scale.y = lunge ? 1 : Math.max(0.12, rise * 0.46);
    this.jaw.visible = lunge > 0.07;
    this.jaw.rotation.x = 0.22 + lunge * 0.31;
  }
}
