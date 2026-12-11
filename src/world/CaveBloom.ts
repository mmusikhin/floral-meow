import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DynamicDrawUsage, Group,
  MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Shape, ShapeGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../content/types';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { bake } from './Batch';
import { joint, paint, part, sculptSphere } from './Models';
import { mix, softMask, surfaces, texture, tileNoise } from './Textures';
import { projectSurface, smoothWrappedNormals } from './SurfaceGeometry';

const droopingPetal = sculptSphere(20, 14, (x, y, z) => {
  const t = (1 - y) / 2;
  const sweep = t * 1.59, tangent = 0.60 * 1.59 * Math.cos(sweep);
  const thickness = z * (0.12 - 0.04 * t) / Math.hypot(0.57, tangent);
  return [x * (0.40 - 0.22 * t), 0.40 - 0.57 * t + thickness * tangent,
    0.60 * Math.sin(sweep) + thickness * 0.57];
});
projectSurface(droopingPetal);
const petalColors: number[] = [];
const petalPositions = droopingPetal.getAttribute('position');
const plum = new Color(0xb76690), apricot = new Color(0xf7a272), tint = new Color();
for (let i = 0; i < petalPositions.count; i++) {
  const fraction = MathUtils.smoothstep(petalPositions.getY(i), -0.18, 0.33);
  const edge = MathUtils.smoothstep(Math.abs(petalPositions.getX(i)), 0.12, 0.29);
  tint.copy(apricot).lerp(plum, fraction ** 0.79).multiplyScalar(1 - 0.22 * edge);
  petalColors.push(tint.r, tint.g, tint.b);
}
droopingPetal.setAttribute('color', new BufferAttribute(new Float32Array(petalColors), 3));
const petalGrain = texture('Cave bloom · petal grain', 128, (u, v) => {
  const fibres = tileNoise(u + 0.09 * tileNoise(u, v, 14), v, 58, 35);
  const velvet = tileNoise(u, v, 23, 31);
  return mix([196, 179, 185], [254, 241, 238], 0.30 + 0.36 * fibres + 0.34 * velvet);
});
const hoodMaterial = new MeshLambertMaterial({ vertexColors: true, map: petalGrain,
  emissive: 0x9f4b65, emissiveIntensity: 0.29 });
const petals = [0, -1.02, 1.02, -2.04, 2.04, Math.PI].map((angle, i) => {
  const petal = droopingPetal.toNonIndexed();
  if (i === 0) {
    petal.scale(1.07, 1.02, 1.03);
    petal.translate(0, 0.066, 0.057);
  } else {
    petal.scale(1.03, i < 3 ? 0.99 : 1.07, 1.02);
    petal.rotateZ(i % 2 ? 0.15 : -0.15);
  }
  petal.rotateY(angle);
  return petal;
});
const hood = mergeGeometries(petals)!;
petals.forEach(petal => petal.dispose());
droopingPetal.dispose();

const leaf = sculptSphere(16, 10, (x, y, z) => [x * (0.86 - z * 0.29), y + (1 - z * z) * 0.70 - z * 0.18, z]);
const seed = sculptSphere(16, 10, (x, y, z) => [x * (0.83 + y * 0.42), y, z * 0.84 + y * y * 0.44]);
const fang = sculptSphere(14, 10, (x, y, z) => [x * (0.60 + y * 0.53), y, z * 0.75 + 0.38 * Math.min(y, 0) ** 2]);
const face = sculptSphere(24, 16, (x, y, z) => [
  x * (1 + 0.11 * y), y, z * (z > 0 ? 1 - 0.82 * Math.max(0, -y) ** 0.60 : 1),
]);
const arch = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(-0.065, 0.34, -0.08), new Vector3(-0.082, 0.60, -0.10),
  new Vector3(0.055, 0.79, -0.10), new Vector3(0.29, 0.81, -0.07), new Vector3(0.44, 0.63, 0.035),
]), 20, 0.085, 12, false);
const stemRows = 14, stemSides = 12;
const stemMaterial = new MeshLambertMaterial({ color: 0xa96472, emissive: 0x803b50, emissiveIntensity: 0.22, map: surfaces.fur });
const faceMaterial = new MeshLambertMaterial({ color: 0x754153, map: petalGrain, emissive: 0x542639, emissiveIntensity: 0.29 });
const mouthMaterial = new MeshLambertMaterial({ vertexColors: true, emissive: 0x6a2a3a, emissiveIntensity: 0.23 });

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
    const depth = reach * u ** 2.4 - 0.13 * Math.sin(Math.PI * u) - 0.13 * u;
    const tangent = 2.4 * reach * u ** 1.4 - 0.13 * Math.PI * Math.cos(Math.PI * u) - 0.13;
    const norm = Math.hypot(y, tangent);
    const radius = 0.174 + 0.076 * (1 - u) ** 3 + 0.118 * u ** 4;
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
  const sides = 36;
  const rings = [
    [0.449, 0.295, 0.100, 0x834350],
    [0.421, 0.276, 0.242, 0xa36161],
    [0.370, 0.244, 0.390, 0xd68c73],
    [0.315, 0.200, 0.421, 0xc2716a],
    [0.275, 0.177, 0.350, 0x763145],
    [0.158, 0.122, 0.245, 0x451c30],
    [0.005, 0.004, 0.197, 0x391526],
  ] as const;
  for (const [ring, [rx, ry, depth, tone]] of rings.entries()) for (let i = 0; i < sides; i++) {
    const angle = i * Math.PI * 2 / sides, x = Math.cos(angle), y = Math.sin(angle);
    positions.push(x * rx * (0.92 + y * 0.17), y * ry + 0.045 * x * x, depth - 0.15 * x * x);
    tint.setHex(tone).multiplyScalar(0.66 + 0.34 * (1 - y) / 2);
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
const eyeMaterial = new MeshBasicMaterial({ color: 0xffbd62 });
const halo = new PlaneGeometry(0.39, 0.29);
const haloMaterial = new MeshBasicMaterial({ color: 0xff8234, alphaMap: softMask, transparent: true, opacity: 0.38,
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
      const lobe = new Mesh(leaf, paint(i % 2 ? 0xcb9751 : 0xb5844e, surfaces.fur));
      lobe.position.set(Math.sin(angle) * 0.32, 0.095, Math.cos(angle) * 0.32);
      lobe.scale.set(0.237, 0.116, 0.365);
      lobe.rotation.set(-0.30, angle, 0, 'YXZ');
      leaves.add(lobe);
    }
    bake(leaves);
    this.head = joint(this.root, 'petal-hood');
    this.head.add(new Mesh(hood, hoodMaterial));
    const faceMesh = new Mesh(face, faceMaterial);
    faceMesh.position.set(0, -0.035, 0.013);
    faceMesh.scale.set(0.474, 0.413, 0.404);
    this.head.add(faceMesh);
    this.head.add(new Mesh(arch, stemMaterial));
    for (const [x, y, z, roll, length] of [[0.437, 0.598, 0.036, -0.52, 0.208], [-0.197, 0.671, -0.061, 1.0, 0.165]]) {
      const bud = new Mesh(seed, paint(0xdca661, surfaces.fur));
      bud.position.set(x, y, z);
      bud.scale.set(0.124, length, 0.093);
      bud.rotation.set(0.26, -0.22, roll);
      this.head.add(bud);
    }
    this.closed = joint(this.head, 'sleeping-eyes');
    this.open = joint(this.head, 'glowing-eyes');
    for (const side of [-1, 1]) {
      for (const [group, geometry, material, y] of [
        [this.closed, sleepingEye, lidMaterial, -0.143], [this.open, glaringEye, eyeMaterial, -0.105],
      ] as const) {
        const eye = new Mesh(geometry, material);
        eye.position.set(side * 0.212, y, 0.428);
        eye.rotation.y = side * 0.42;
        eye.scale.x = -side;
        group.add(eye);
      }
      const glow = new Mesh(halo, haloMaterial);
      glow.position.set(side * 0.212, -0.136, 0.439);
      glow.rotation.y = side * 0.42;
      this.open.add(glow);
    }
    this.jaw = joint(this.head, 'open-jaw', 0, -0.342, 0);
    this.jaw.add(new Mesh(mouth, mouthMaterial));
    const tongue = part(this.jaw, 'ball', 0xa94e64, 0, -0.113, 0.30, 0.149, 0.078, 0.087);
    tongue.rotation.x = -0.4;
    for (const side of [-1, 1]) {
      const top = new Mesh(fang, paint(0xe2b084));
      top.position.set(side * 0.190, 0.120, 0.337);
      top.scale.set(0.059, 0.103, 0.054);
      top.rotation.set(0.04, 0, -side * 0.19);
      this.jaw.add(top);
      const bottom = new Mesh(fang, paint(0xe9bf8e));
      bottom.position.set(side * 0.145, -0.176, 0.353);
      bottom.scale.set(0.080, 0.110, 0.052);
      bottom.rotation.set(-0.14, 0, Math.PI + side * 0.16);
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
    const y = 0.53 + rise * 0.74 + z * 0.075 + Math.sin(time * 2.4 + this.index) * 0.016;
    this.head.position.set(0, y, z);
    this.head.rotation.x = 0.015 + lunge * 0.15;
    if (attacking || this.rising) bendStem(this.stem.geometry, y - 0.025, z);
    this.rising = attacking;
    this.closed.visible = !attacking;
    this.open.visible = attacking;
    this.jaw.visible = attacking;
    this.jaw.scale.set(1.05, 0.60 + rise * 0.40, 1);
  }
}
