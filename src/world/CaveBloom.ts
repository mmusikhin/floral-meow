import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DynamicDrawUsage, Group,
  MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Raycaster, Shape, ShapeGeometry, TubeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point } from '../content/types';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { bake } from './Batch';
import { joint, paint, sculptSphere } from './Models';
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
const arch = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(-0.065, 0.34, -0.08), new Vector3(-0.082, 0.60, -0.10),
  new Vector3(0.055, 0.79, -0.10), new Vector3(0.29, 0.81, -0.07), new Vector3(0.44, 0.63, 0.035),
]), 20, 0.085, 12, false);
const stemRows = 14, stemSides = 12;
const stemMaterial = new MeshLambertMaterial({ color: 0x9b5768, emissive: 0x803b50, emissiveIntensity: 0.23, map: petalGrain });
const faceMaterial = new MeshLambertMaterial({ vertexColors: true, map: petalGrain, emissive: 0x6d2d42, emissiveIntensity: 0.25 });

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

function sculptFace(open: boolean, sides: number) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  // One surface runs from the back of the head, over the cheeks and gums, and into the throat.
  // Each cross section sets half-width, top, bottom, depth, cheek setback, color and fang height.
  const rings = [
    [0.244, 0.225, -0.293, -0.322, 0.0, 0x9b5768, 0],
    [0.384, 0.330, -0.394, -0.231, 0.0, 0x9b5768, 0],
    [0.460, 0.388, -0.465, -0.088, 0.032, 0x985369, 0],
    [0.473, 0.392, -0.495, 0.087, 0.061, 0x8e4b60, 0],
    [0.453, 0.322, -0.522, 0.242, 0.106, 0x915063, 0],
    [0.418, 0.236, -0.532, 0.365, 0.137, 0xa25d6b, 0],
    [0.381, 0.075, -0.505, 0.438, 0.131, 0xae6871, 0],
    [0.338, -0.093, -0.484, 0.490, 0.147, 0xc17b77, 0.13],
    [0.304, -0.124, -0.464, 0.509, 0.151, 0xd7907b, 0.72],
    [0.264, -0.143, -0.429, 0.465, 0.138, 0xc7786f, 1],
    [0.221, -0.168, -0.404, 0.379, 0.093, 0x743747, 0.45],
    [0.148, -0.206, -0.365, 0.295, 0.063, 0x5e2a41, 0],
    [0.071, -0.238, -0.331, 0.248, 0.021, 0x461e33, 0],
  ] as const;
  const ivory = new Color(0xf1ba8e), tongue = new Color(0x9b485e);
  for (const [ring, [width, top, bottom, depth, setback, tone, fangHeight]] of rings.entries()) for (let i = 0; i < sides; i++) {
    const theta = i * Math.PI * 2 / sides, side = Math.cos(theta), rise = Math.sin(theta);
    const x = side * width;
    const rootDistance = (Math.abs(side) - (rise > 0 ? 0.62 : 0.48)) / (0.193 - 0.058 * fangHeight);
    const tooth = Math.exp(-(rootDistance ** 2));
    const fang = open ? tooth * fangHeight : 0;
    const tongueLift = open && ring >= 9 ? Math.max(0, -rise) ** 3 * Math.exp(-19 * x * x)
      * MathUtils.smoothstep(ring, 9, 10) * (1 - MathUtils.smoothstep(ring, 11, 13)) : 0;
    const y = MathUtils.lerp(bottom, top, (rise + 1) / 2) - rise * fang * 0.132 + tongueLift * 0.025;
    const closure = open ? 0 : MathUtils.smoothstep(ring, 4, 8);
    const chin = open ? 0 : 0.099 * Math.max(0, -rise) ** 2;
    positions.push(x, MathUtils.lerp(y + chin, -0.300 + (y + 0.300) * 0.14, closure),
      depth - setback * side * side + fang * 0.019 + tongueLift * 0.080 - closure * 0.042);
    tint.setHex(tone).lerp(tongue, tongueLift * 0.77).lerp(ivory, fang * 0.91);
    tint.multiplyScalar(0.86 + 0.14 * Math.max(0, -rise));
    colors.push(tint.r, tint.g, tint.b);
    if (ring === 0) continue;
    const a = (ring - 1) * sides + i, b = (ring - 1) * sides + (i + 1) % sides;
    indices.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const rear = positions.length / 3, throat = rear + 1, inner = (rings.length - 1) * sides;
  positions.push(0, -0.041, -0.367, 0, open ? -0.286 : -0.297, open ? 0.226 : 0.184);
  colors.push(...new Color(0x9b5768).toArray(), ...new Color(0x3c172d).toArray());
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    indices.push(rear, next, i, inner + i, inner + next, throat);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return projectSurface(geometry);
}
const openFace = sculptFace(true, 64), closedFace = sculptFace(false, 32);
const closedMorph = sculptFace(false, 64);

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
  const eye = new ShapeGeometry(shape, 10);
  const surface = new Mesh(open ? openFace : closedFace, faceMaterial);
  const ray = new Raycaster(new Vector3(0, 0, 1), new Vector3(0, 0, -1));
  const position = eye.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) - 0.214, y = position.getY(i) + (open ? -0.035 : -0.160);
    ray.ray.origin.set(x, y, 1);
    const hit = ray.intersectObject(surface, false)[0];
    position.setXYZ(i, x, y, (hit?.point.z ?? 0.39) + 0.020);
  }
  return eye;
}
const sleepingEye = expression(false), glaringEye = expression(true);
openFace.morphAttributes.position = [closedMorph.getAttribute('position')];
openFace.morphAttributes.normal = [closedMorph.getAttribute('normal')];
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
  private readonly face = new Mesh(closedFace, faceMaterial);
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
    this.face.name = 'head-and-jaw';
    this.head.add(this.face);
    this.head.add(new Mesh(arch, stemMaterial));
    const buds = joint(this.head, 'gold-buds');
    for (const [x, y, z, roll, length] of [[0.437, 0.598, 0.036, -0.52, 0.208], [-0.197, 0.671, -0.061, 1.0, 0.165]]) {
      const bud = new Mesh(seed, paint(0xdca661, surfaces.fur));
      bud.position.set(x, y, z);
      bud.scale.set(0.124, length, 0.093);
      bud.rotation.set(0.26, -0.22, roll);
      buds.add(bud);
    }
    bake(buds);
    this.closed = joint(this.head, 'sleeping-eyes');
    this.open = joint(this.head, 'glowing-eyes');
    for (const side of [-1, 1]) {
      for (const [group, geometry, material] of [
        [this.closed, sleepingEye, lidMaterial], [this.open, glaringEye, eyeMaterial],
      ] as const) {
        const eye = new Mesh(geometry, material);
        eye.scale.x = -side;
        group.add(eye);
      }
      const glow = new Mesh(halo, haloMaterial);
      glow.position.set(side * 0.225, -0.068, 0.422);
      glow.rotation.y = side * 0.42;
      this.open.add(glow);
    }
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
    if (attacking !== this.rising) {
      this.face.geometry = attacking ? openFace : closedFace;
      this.face.updateMorphTargets();
    }
    if (attacking) this.face.morphTargetInfluences![0] = 1 - rise;
    this.rising = attacking;
    this.closed.visible = !attacking;
    this.open.visible = attacking;
  }
}
