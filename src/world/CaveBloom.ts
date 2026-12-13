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

const droopingPetal = sculptSphere(14, 10, (x, y, z) => {
  const t = (1 - y) / 2;
  const sweep = t * 1.62, tangent = 0.624 * 1.62 * Math.cos(sweep);
  const thickness = z * (0.127 - 0.06 * t) / Math.hypot(0.60, tangent);
  return [x * (0.465 - 0.359 * t), 0.41 - 0.60 * t + thickness * tangent,
    0.624 * Math.sin(sweep) + thickness * 0.60];
});
projectSurface(droopingPetal);
const petalColors: number[] = [];
const petalPositions = droopingPetal.getAttribute('position');
const plum = new Color(0x9c4c78), apricot = new Color(0xf3a06a), tint = new Color();
for (let i = 0; i < petalPositions.count; i++) {
  const fraction = MathUtils.smoothstep(petalPositions.getY(i), -0.18, 0.33);
  const edge = MathUtils.smoothstep(Math.abs(petalPositions.getX(i)), 0.12, 0.29);
  tint.copy(apricot).lerp(plum, fraction ** 0.5).multiplyScalar(1 - 0.22 * edge);
  petalColors.push(tint.r, tint.g, tint.b);
}
droopingPetal.setAttribute('color', new BufferAttribute(new Float32Array(petalColors), 3));
const petalGrain = texture('Cave bloom · petal grain', 128, (u, v) => {
  const fibres = tileNoise(u + 0.09 * tileNoise(u, v, 14), v, 58, 35);
  const velvet = tileNoise(u, v, 23, 31);
  return mix([196, 179, 185], [254, 241, 238], 0.30 + 0.36 * fibres + 0.34 * velvet);
});
const hoodMaterial = new MeshLambertMaterial({ vertexColors: true, map: petalGrain,
  emissive: 0x913955, emissiveIntensity: 0.23 });
const petals = [0, -1.02, 1.02, -2.04, 2.04, Math.PI].map((angle, i) => {
  const petal = droopingPetal.clone();
  if (i === 0) {
    petal.scale(1.085, 0.99, 1.014);
    petal.translate(0, 0.098, 0.038);
  } else {
    petal.scale(1.065, i < 3 ? 1.02 : 1.07, 1.028);
    if (i === 5) petal.translate(0, 0.072, 0.034);
    else {
      petal.rotateZ(i % 2 ? 0.125 : -0.125);
      petal.translate(0, i < 3 ? 0.026 : -0.032, 0);
    }
  }
  petal.rotateY(angle);
  return petal;
});
const hood = mergeGeometries(petals)!;
petals.forEach(petal => petal.dispose());
droopingPetal.dispose();

const leaf = sculptSphere(12, 8, (x, y, z) => [x * (0.93 - z * 0.37), y * 0.72 + (1 - z * z) * 1.05 - z * 0.21, z]);
const seed = sculptSphere(12, 8, (x, y, z) => [x * (0.87 + y * 0.18) + 0.36 * y * y, y, z * 0.91]);
const arch = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(-0.065, 0.34, -0.08), new Vector3(-0.082, 0.616, -0.10),
  new Vector3(0.055, 0.827, -0.10), new Vector3(0.29, 0.83, -0.07), new Vector3(0.371, 0.698, 0.003),
]), 16, 0.086, 10, false);
const stemRows = 10, stemSides = 10;
const stemMaterial = new MeshLambertMaterial({ color: 0x874456, emissive: 0x72374d, emissiveIntensity: 0.23, map: petalGrain });
const faceMaterial = new MeshLambertMaterial({ vertexColors: true, map: petalGrain, emissive: 0x642b41, emissiveIntensity: 0.21 });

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
    const u = row / stemRows, height = 0.103 + (y - 0.05) * u;
    // Ease out from a level root, then curve forward under the hood.
    const bend = 0.16 * MathUtils.smoothstep(y, 0.49, 1.21);
    const depth = (reach - 0.11) * u ** 2.4 - bend * Math.sin(Math.PI * u) ** 2;
    const tangent = 2.4 * (reach - 0.11) * u ** 1.4 - bend * Math.PI * Math.sin(2 * Math.PI * u);
    const norm = Math.hypot(y - 0.05, tangent);
    const radius = 0.176 + 0.063 * (1 - u) ** 3 + 0.068 * u ** 4;
    for (let i = 0; i <= stemSides; i++) {
      const angle = i / stemSides * Math.PI * 2, across = Math.sin(angle) * radius;
      positions.setXYZ(row * (stemSides + 1) + i, Math.cos(angle) * radius,
        height - across * tangent / norm, depth + across * (y - 0.05) / norm);
    }
  }
  positions.needsUpdate = true;
  smoothWrappedNormals(geometry, stemRows, stemSides);
  geometry.computeBoundingSphere();
}

function sculptFace(open: boolean, sides: number, teeth = true) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  // Width, crown, chin, depth, cheek setback, colour. The lips roll back into the hinge.
  const rings = [
    [0.243, 0.224, -0.229, -0.337, 0, 0x955268],
    [0.379, 0.335, -0.319, -0.218, 0, 0x955268],
    [0.468, 0.39, -0.36, -0.084, 0.02, 0x914960],
    [0.5, 0.39, -0.41, 0.091, 0.06, 0x8a4158],
    [0.484, 0.324, -0.503, 0.25, 0.15, 0x823d56],
    [0.444, 0.235, -0.572, 0.39, 0.215, 0x763449],
    [0.409, 0.075, -0.574, 0.49, 0.274, 0x74354b],
    [0.372, -0.048, -0.568, 0.547, 0.312, 0x71334a],
    [0.332, -0.101, -0.536, 0.574, 0.318, 0x753046],
    [0.295, -0.136, -0.493, 0.559, 0.314, 0x682b3e],
    [0.264, -0.152, -0.475, 0.503, 0.298, 0x572138],
    [0.246, -0.168, -0.469, 0.412, 0.224, 0x43172b],
    [0.203, -0.196, -0.442, 0.299, 0.137, 0x41172c],
    [0.158, -0.219, -0.42, 0.195, 0.08, 0x351326],
    [0.089, -0.263, -0.376, 0.111, 0.026, 0x351326],
  ] as const;
  const peach = new Color(0xf4a47b), tongue = new Color(0xbc5267);
  for (const [ring, [width, top, bottom, depth, setback, tone]] of rings.entries()) for (let i = 0; i < sides; i++) {
    const theta = i * Math.PI * 2 / sides, side = Math.cos(theta), rise = Math.sin(theta);
    const jaw = MathUtils.smoothstep(ring, 2, 8);
    const cheek = MathUtils.smoothstep(rise, -0.96, 0.35);
    const x = side * width * (1 - 0.27 * jaw * (1 - cheek));
    const lift = Math.max(0, -rise) ** 3 * MathUtils.smoothstep(ring, 9, 11) * (1 - MathUtils.smoothstep(ring, 12, 15));
    const y = MathUtils.lerp(bottom, top, (rise + 1) / 2) + 0.061 * lift;
    const chin = Math.max(0, -rise) ** 3;
    const z = depth - setback * side * side * (1 - 0.44 * chin) + jaw * (0.041 * rise + 0.024 * lift);
    const close = open ? 0 : MathUtils.smoothstep(ring, 4, 9);
    positions.push(x, MathUtils.lerp(y, -0.29 + 0.012 * rise, close), z - close * 0.098);
    const lip = MathUtils.smoothstep(ring, 4, 7) * (1 - MathUtils.smoothstep(ring, 9, 11));
    tint.setHex(tone).lerp(peach, 0.59 * lip * (1 - MathUtils.smoothstep(rise, -0.88, 0.64))).lerp(tongue, lift);
    colors.push(tint.r, tint.g, tint.b);
    if (ring === 0) continue;
    const a = (ring - 1) * sides + i, b = (ring - 1) * sides + (i + 1) % sides;
    indices.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const rear = positions.length / 3, throat = rear + 1, inner = (rings.length - 1) * sides;
  positions.push(0, -0.041, -0.385, 0, -0.3, 0.071);
  colors.push(...new Color(0x9b5768).toArray(), ...new Color(0x3c172d).toArray());
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    indices.push(rear, next, i, inner + i, inner + next, throat);
  }
  // Sweep in the plane of the face. The lower fangs form a single curved ridge from tip to tip.
  type Section = [x: number, y: number, z: number, radius: number];
  function sweep(path: Section[], lower = false) {
    const segments = 10;
    for (const [row, [x, y, z, radius]] of path.entries()) {
      const prev = path[Math.max(0, row - 1)], next = path[Math.min(path.length - 1, row + 1)];
      const angle = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
      const start = positions.length / 3;
      tint.setHex(0x883b4a).lerp(peach, lower ? 1 : MathUtils.smoothstep(row, 0, 4));
      for (let i = 0; i < segments; i++) {
        const a = i * Math.PI * 2 / segments;
        const offset = radius * Math.cos(a);
        if (open) positions.push(x - Math.sin(angle) * offset, y + Math.cos(angle) * offset, z + radius * Math.sin(a));
        else positions.push(x, -0.29, 0.18);
        colors.push(tint.r, tint.g, tint.b);
        if (!row) continue;
        const u = start + i, v = start + (i + 1) % segments;
        if (prev[3]) indices.push(u - segments, v - segments, u);
        if (radius) indices.push(v - segments, v, u);
      }
    }
  }
  if (teeth) {
    for (const s of [-1, 1]) {
      sweep([
        [s * 0.345, 0.091, 0.245, 0.05], [s * 0.391, -0.04, 0.302, 0.099],
        [s * 0.39, -0.152, 0.33, 0.088], [s * 0.372, -0.251, 0.349, 0.062],
        [s * 0.33, -0.341, 0.338, 0.027], [s * 0.31, -0.376, 0.315, 0],
      ]);
      sweep([
        [s * 0.186, -0.082, 0.417, 0.043], [s * 0.191, -0.156, 0.446, 0.047],
        [s * 0.188, -0.208, 0.456, 0.037], [s * 0.174, -0.248, 0.453, 0.023],
        [s * 0.164, -0.262, 0.443, 0.012], [s * 0.159, -0.268, 0.44, 0],
      ]);
    }
    const rim: Section[] = [
      [0.115, -0.355, 0.468, 0], [0.116, -0.363, 0.47, 0.017],
      [0.119, -0.399, 0.483, 0.038], [0.119, -0.457, 0.496, 0.057],
      [0.097, -0.507, 0.507, 0.064], [0.053, -0.543, 0.518, 0.054],
    ];
    const left = rim.map(([x, y, z, r]): Section => [-x, y, z, r]);
    sweep([...left, [0, -0.557, 0.523, 0.05], ...rim.reverse()], true);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return projectSurface(geometry);
}
const openFace = sculptFace(true, 40), closedFace = sculptFace(false, 26, false);
const closedMorph = sculptFace(false, 40);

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
    const x = position.getX(i) - 0.207, y = position.getY(i) + (open ? -0.02 : -0.121);
    ray.ray.origin.set(x, y, 1);
    const hit = ray.intersectObject(surface, false)[0];
    position.setXYZ(i, x, y, (hit?.point.z ?? 0.39) + (open ? 0.035 : 0.02));
  }
  return eye;
}
const sleepingEye = expression(false), glaringEye = expression(true);
openFace.morphAttributes.position = [closedMorph.getAttribute('position')];
openFace.morphAttributes.normal = [closedMorph.getAttribute('normal')];
const lidMaterial = new MeshBasicMaterial({ color: 0xc37a74 });
const eyeMaterial = new MeshBasicMaterial({ color: 0xffc269, toneMapped: false });
const halo = new PlaneGeometry(0.39, 0.29);
const haloMaterial = new MeshBasicMaterial({ color: 0xff8234, alphaMap: softMask, transparent: true, opacity: 0.50,
  blending: AdditiveBlending, depthWrite: false, toneMapped: false });

// Bake one set for the cave. Each clone keeps the same geometry and material.
const leaves = new Group();
leaves.name = 'ochre-leaves';
for (let i = 0; i < 6; i++) {
  const angle = (i + 0.5) * Math.PI / 3;
  const lobe = new Mesh(leaf, paint(i % 2 ? 0xb39a54 : 0xaa8e52, surfaces.fur));
  lobe.position.set(Math.sin(angle) * 0.338, 0.105, Math.cos(angle) * 0.338);
  lobe.scale.set(0.293, 0.152, 0.406);
  lobe.rotation.set(-0.236, angle, 0, 'YXZ');
  leaves.add(lobe);
}
bake(leaves);
const buds = new Group();
buds.name = 'gold-buds';
for (const [x, y, z, roll, length] of [[0.483, 0.587, 0.031, 0.73, 0.236], [-0.265, 0.62, -0.084, -1.32, 0.219]]) {
  const bud = new Mesh(seed, paint(0xdca661, surfaces.fur));
  bud.position.set(x, y, z);
  bud.scale.set(0.119, length, 0.091);
  bud.rotation.set(0.26, -0.22, roll);
  buds.add(bud);
}
bake(buds);

export class CaveBloom {
  readonly root: Group;
  private readonly head: Group;
  private readonly leaves: Group;
  private readonly hood = new Mesh(hood, hoodMaterial);
  private readonly stem = new Mesh(stemGeometry(), stemMaterial);
  private readonly open: Group;
  private readonly closed: Group;
  private readonly face = new Mesh(closedFace, faceMaterial);
  private rising = false;

  constructor(parent: Group, private readonly home: Point, private readonly index: number, private readonly facing: number) {
    this.root = joint(parent, 'cave-bloom-' + index, home[0], 0, home[1]);
    this.root.add(this.stem);
    this.leaves = leaves.clone();
    this.root.add(this.leaves);
    this.head = joint(this.root, 'petal-hood');
    this.hood.name = 'petals';
    this.head.add(this.hood);
    this.face.name = 'head-and-jaw';
    this.head.add(this.face);
    this.head.add(new Mesh(arch, stemMaterial));
    this.head.add(buds.clone());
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
      glow.position.set(side * 0.228, -0.055, 0.562);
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
    const y = 0.587 + rise * 0.708 + z * 0.075 + Math.sin(time * 2.4 + this.index) * 0.016;
    this.head.position.set(0, y, z);
    this.leaves.scale.set(1, 1.01 - 0.12 * rise, 1.15 - 0.15 * rise);
    this.hood.position.y = -0.036 + 0.075 * rise;
    this.hood.scale.set(1 + rise * 0.04, 1 - 0.046 * rise, 1);
    this.head.rotation.x = 0.012 - 0.023 * rise + lunge * 0.15;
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
