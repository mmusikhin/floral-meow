import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DynamicDrawUsage, Group,
  MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Shape, ShapeGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../content/types';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { bake } from './Batch';
import { joint, paint, part, sculptSphere } from './Models';
import { softMask, surfaces } from './Textures';
import { projectSurface, smoothWrappedNormals } from './SurfaceGeometry';

const droopingPetal = sculptSphere(16, 12, (x, y, z) => {
  const t = (1 - y) / 2;
  const travel = t * 1.51, tangent = 0.58 * 1.51 * Math.cos(travel);
  const thickness = z * 0.105 / Math.hypot(0.55, tangent);
  return [x * (0.37 - 0.19 * t), 0.38 - 0.55 * t + thickness * tangent,
    0.58 * Math.sin(travel) + thickness * 0.55];
});
projectSurface(droopingPetal);
const petalColors: number[] = [];
const petalPositions = droopingPetal.getAttribute('position');
const plum = new Color(0xb26382), apricot = new Color(0xf2ae88), tint = new Color();
for (let i = 0; i < petalPositions.count; i++) {
  const fraction = Math.max(0, (0.27 - petalPositions.getY(i)) / 0.45);
  tint.copy(plum).lerp(apricot, fraction ** 1.37);
  petalColors.push(tint.r, tint.g, tint.b);
}
droopingPetal.setAttribute('color', new BufferAttribute(new Float32Array(petalColors), 3));
const hoodMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.leaves,
  emissive: 0x814357, emissiveIntensity: 0.20 });
const petals = [0, -0.94, 0.94, -1.9, 1.9, Math.PI].map((angle, i) => {
  const petal = droopingPetal.toNonIndexed();
  if (i === 0) {
    petal.scale(1.02, 0.94, 1.02);
    petal.translate(0, 0.031, 0.068);
  } else {
    petal.scale(1.05, 0.91, 0.98);
    petal.translate(0, 0.016, 0);
  }
  petal.rotateY(angle);
  return petal;
});
const hood = mergeGeometries(petals)!;
petals.forEach(petal => petal.dispose());
droopingPetal.dispose();

const leaf = sculptSphere(13, 9, (x, y, z) => [x * (0.86 - z * 0.27), y + (1 - z * z) * 0.48 - z * 0.23, z]);
const seed = sculptSphere(13, 9, (x, y, z) => [x * (0.79 + y * 0.39), y, z * (0.8 + y * 0.21) + y * y * 0.30]);
const fang = sculptSphere(10, 7, (x, y, z) => [x * (0.70 + y * 0.44), y, z + 0.27 * y * y]);
const face = sculptSphere(18, 12, (x, y, z) => [
  x * (1 + 0.10 * y), y, z * (z > 0 ? 1 - 0.60 * Math.max(0, -y) ** 0.74 : 1),
]);
const arch = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(-0.04, 0.31, -0.08), new Vector3(-0.04, 0.61, -0.10),
  new Vector3(0.09, 0.82, -0.11), new Vector3(0.28, 0.83, -0.08), new Vector3(0.43, 0.68, -0.01),
]), 13, 0.069, 8, false);
const stemRows = 14, stemSides = 12;
const stemMaterial = new MeshLambertMaterial({ color: 0x995d65, emissive: 0x572833, emissiveIntensity: 0.24, map: surfaces.leaves });
const mouthMaterial = new MeshLambertMaterial({ vertexColors: true, emissive: 0x431927, emissiveIntensity: 0.25 });

function stemGeometry() {
  const geometry = new BufferGeometry(), vertices = (stemRows + 1) * (stemSides + 1);
  const uv: number[] = [], indices: number[] = [];
  for (let row = 0; row <= stemRows; row++) for (let i = 0; i <= stemSides; i++) {
    uv.push(i / stemSides, row / stemRows);
    if (row === stemRows || i === stemSides) continue;
    const a = row * (stemSides + 1) + i, b = a + stemSides + 1;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices);
  return geometry;
}

function bendStem(geometry: BufferGeometry, y: number, reach: number) {
  const positions = geometry.getAttribute('position');
  for (let row = 0; row <= stemRows; row++) {
    const u = row / stemRows, height = -0.06 + y * u;
    const depth = reach * u ** 2.8 - 0.105 * Math.sin(Math.PI * u) - 0.055 * u;
    const tangent = 2.8 * reach * u ** 1.8 - 0.105 * Math.PI * Math.cos(Math.PI * u) - 0.055;
    const norm = Math.hypot(y, tangent);
    const radius = 0.178 + 0.048 * (1 - u) ** 3 + 0.095 * u ** 4;
    for (let i = 0; i <= stemSides; i++) {
      const angle = i / stemSides * Math.PI * 2, across = Math.sin(angle) * radius;
      positions.setXYZ(row * (stemSides + 1) + i, Math.cos(angle) * radius,
        height - across * tangent / norm, depth + across * y / norm);
    }
  }
  positions.needsUpdate = true;
  smoothWrappedNormals(geometry, stemRows, stemSides);
  geometry.computeBoundingSphere();
}

function sculptMouth() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const sides = 28;
  const rings = [
    [0.405, 0.275, 0.245, 0x945154],
    [0.352, 0.236, 0.425, 0xe4a17b],
    [0.286, 0.184, 0.434, 0xa95656],
    [0.225, 0.145, 0.340, 0x60283b],
    [0.104, 0.071, 0.269, 0x441a2e],
    [0.005, 0.004, 0.258, 0x391526],
  ] as const;
  for (const [ring, [rx, ry, depth, tone]] of rings.entries()) for (let i = 0; i < sides; i++) {
    const angle = i * Math.PI * 2 / sides, x = Math.cos(angle), y = Math.sin(angle);
    positions.push(x * rx * (0.95 + y * 0.10), y * ry + 0.02 * x * x, depth - 0.086 * x * x);
    tint.setHex(tone).multiplyScalar(0.73 + 0.27 * (1 - y) / 2);
    colors.push(tint.r, tint.g, tint.b);
    if (ring === 0) continue;
    const a = (ring - 1) * sides + i, b = (ring - 1) * sides + (i + 1) % sides;
    indices.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
const mouth = sculptMouth();

function expression(open: boolean) {
  const shape = new Shape();
  shape.moveTo(-0.117, open ? 0.047 : 0.006);
  if (open) {
    shape.quadraticCurveTo(-0.032, -0.017, 0.104, -0.024);
    shape.quadraticCurveTo(0.027, -0.093, -0.061, -0.069);
    shape.quadraticCurveTo(-0.122, -0.05, -0.117, 0.047);
  } else {
    shape.quadraticCurveTo(-0.014, -0.076, 0.106, -0.013);
    shape.quadraticCurveTo(0.047, -0.095, -0.039, -0.059);
    shape.quadraticCurveTo(-0.079, -0.048, -0.117, 0.006);
  }
  return new ShapeGeometry(shape, 9);
}
const sleepingEye = expression(false), glaringEye = expression(true);
const lidMaterial = new MeshBasicMaterial({ color: 0xa36a65 });
const eyeMaterial = new MeshBasicMaterial({ color: 0xffc05d, toneMapped: false });
const halo = new PlaneGeometry(0.43, 0.33);
const haloMaterial = new MeshBasicMaterial({ color: 0xff9743, alphaMap: softMask, transparent: true, opacity: 0.42,
  blending: AdditiveBlending, depthWrite: false, toneMapped: false });

export class CaveBloom {
  readonly root: Group;
  private readonly head: Group;
  private readonly stem = new Mesh(stemGeometry(), stemMaterial);
  private readonly open: Group;
  private readonly closed: Group;
  private readonly jaw: Group;
  private rising = false;

  constructor(parent: Group, private readonly home: Point, private readonly index: number, private readonly facing: number) {
    this.root = joint(parent, 'cave-bloom-' + index, home[0], 0, home[1]);
    this.root.add(this.stem);
    const leaves = joint(this.root, 'ochre-leaves');
    for (let i = 0; i < 6; i++) {
      const angle = (i + 0.5) * Math.PI / 3;
      const lobe = new Mesh(leaf, paint(i % 2 ? 0xc29154 : 0xad854e, surfaces.leaves));
      lobe.position.set(Math.sin(angle) * 0.31, 0.15, Math.cos(angle) * 0.31);
      lobe.scale.set(0.21, 0.15, 0.37);
      lobe.rotation.set(-0.28, angle, 0, 'YXZ');
      leaves.add(lobe);
    }
    bake(leaves);
    this.head = joint(this.root, 'petal-hood');
    this.head.add(new Mesh(hood, hoodMaterial));
    const faceMesh = new Mesh(face, paint(0x704051, surfaces.fur));
    faceMesh.position.set(0, -0.044, 0.045);
    faceMesh.scale.set(0.462, 0.400, 0.38);
    this.head.add(faceMesh);
    this.head.add(new Mesh(arch, paint(0xa75a73, surfaces.leaves)));
    for (const [x, y, z, roll, length] of [[0.426, 0.605, 0.014, 0.48, 0.185], [-0.192, 0.66, -0.075, -1.04, 0.156]]) {
      const bud = new Mesh(seed, paint(0xd7a664, surfaces.leaves));
      bud.position.set(x, y, z);
      bud.scale.set(0.103, length, 0.077);
      bud.rotation.set(0.30, -0.22, roll);
      this.head.add(bud);
    }
    this.closed = joint(this.head, 'sleeping-eyes');
    this.open = joint(this.head, 'glowing-eyes');
    for (const side of [-1, 1]) {
      for (const [group, geometry, material, y] of [
        [this.closed, sleepingEye, lidMaterial, -0.143], [this.open, glaringEye, eyeMaterial, -0.113],
      ] as const) {
        const eye = new Mesh(geometry, material);
        eye.position.set(side * 0.204, y, 0.448);
        eye.rotation.y = side * 0.32;
        eye.scale.x = -side;
        group.add(eye);
      }
      const glow = new Mesh(halo, haloMaterial);
      glow.position.set(side * 0.201, -0.120, 0.454);
      glow.rotation.y = side * 0.32;
      this.open.add(glow);
    }
    this.jaw = joint(this.head, 'open-jaw', 0, -0.285, 0);
    this.jaw.add(new Mesh(mouth, mouthMaterial));
    const tongue = part(this.jaw, 'ball', 0xa64d64, 0, -0.09, 0.324, 0.152, 0.063, 0.060);
    tongue.rotation.x = -0.4;
    for (const side of [-1, 1]) {
      const top = new Mesh(fang, paint(0xe2b084));
      top.position.set(side * 0.196, 0.067, 0.369);
      top.scale.set(0.055, 0.101, 0.052);
      top.rotation.set(-0.24, 0, -side * 0.25);
      this.jaw.add(top);
      const bottom = new Mesh(fang, paint(0xe9bf8e));
      bottom.position.set(side * 0.127, -0.161, 0.410);
      bottom.scale.set(0.063, 0.105, 0.051);
      bottom.rotation.set(0.34, 0, Math.PI + side * 0.27);
      this.jaw.add(bottom);
    }
    bake(this.jaw);
    bake(this.head);
    bendStem(this.stem.geometry, 0.51, 0);
    this.update(0);
  }

  update(time: number, challenge?: CaveChallenge) {
    const attacking = challenge?.attacker === this.index;
    const lunge = attacking ? challenge.lungeAmount : 0;
    const rise = attacking ? MathUtils.smoothstep(challenge.attack, 0, 0.23) : 0;
    const dx = (challenge?.targetX ?? this.home[0]) - this.home[0];
    const dz = (challenge?.targetZ ?? this.home[1]) - this.home[1];
    this.root.rotation.y = attacking ? Math.atan2(dx, dz) : this.facing;
    const z = lunge * MathUtils.clamp(Math.hypot(dx, dz) - 0.43, 0, 1.95);
    const y = 0.55 + rise * 0.92 + z * 0.17 + Math.sin(time * 2.4 + this.index) * 0.016;
    this.head.position.set(0, y, z);
    this.head.rotation.x = 0.025 + lunge * 0.18;
    if (attacking || this.rising) bendStem(this.stem.geometry, y - 0.025, z);
    this.rising = attacking;
    this.closed.visible = !attacking;
    this.open.visible = attacking;
    this.jaw.visible = attacking;
    this.jaw.scale.set(1, 0.60 + rise * 0.40, 1);
  }
}
