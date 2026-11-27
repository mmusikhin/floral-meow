import {
  BackSide, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, Object3D, PlaneGeometry,
  ShaderMaterial, SphereGeometry, Vector3,
} from 'three';
import type { Texture } from 'three';
import type { Point, Zone } from '../content/types';
import { glade, river, water } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import { stoneOutline } from '../content/stoneShapes';
import { paint, shapes } from './Models';
import { surfaces } from './Textures';

export function random(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
type Instance = [x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation: number, color: number, tilt?: number];
const pivot = new Object3D(), color = new Color();
function instances(root: Group, geometry: BufferGeometry, entries: Instance[], map?: Texture) {
  const batch = new InstancedMesh(geometry, paint(0xffffff, map), entries.length);
  entries.forEach(([x, y, z, sx, sy, sz, angle, tint, tilt = 0], index) => {
    pivot.position.set(x, y, z); pivot.scale.set(sx, sy, sz); pivot.rotation.set(0, angle, tilt, 'YXZ');
    pivot.updateMatrix(); batch.setMatrixAt(index, pivot.matrix); batch.setColorAt(index, color.setHex(tint));
  });
  batch.computeBoundingSphere();
  root.add(batch);
  return batch;
}

function tileUV(geometry: BufferGeometry, tileWidth: number, tileDepth: number, offsetZ = 0) {
  const positions = geometry.getAttribute('position');
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getX(i) / tileWidth;
    uv[i * 2 + 1] = (positions.getZ(i) + offsetZ) / tileDepth;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
}

const groundMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow });

export function ground(root: Group, zone: Pick<Zone, 'bounds' | 'color'>, north: number, south: number) {
  const [left, right] = zone.bounds, width = right - left, depth = south - north;
  const geometry = new PlaneGeometry(width, depth, 26, Math.ceil(depth / 1.25));
  geometry.rotateX(-Math.PI / 2);
  tileUV(geometry, 4.25, 3.52, (south + north) / 2);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3), tone = new Color(zone.color), gladeTone = new Color(glade.color);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + (left + right) / 2, z = position.getZ(i) + (south + north) / 2;
    const variation = 0.94 + 0.093 * Math.sin(x * 0.52 + z * 0.34) + 0.063 * Math.sin(z * 0.77 - x * 0.24);
    const [west, east, top, bottom] = glade.bounds;
    const edge = Math.min(x - west, east - x, z - top, bottom - z);
    const gladeBlend = Math.min(1, Math.max(0, edge / 3));
    color.copy(tone).lerp(gladeTone, gladeBlend).multiplyScalar(variation).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const plane = new Mesh(geometry, groundMaterial);
  plane.position.set((left + right) / 2, 0, (north + south) / 2);
  root.add(plane);
}

export function trail(root: Group, points: readonly Point[]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0.013, z)));
  const segments = Math.max(16, points.length * 10);
  const vertices: number[] = [], indices: number[] = [], tones: number[] = [];
  const warm = [new Color(0xbe9d6d), new Color(0xd9b787), new Color(0xbe9d6d)];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, point = curve.getPoint(t), tangent = curve.getTangent(t);
    const width = 0.88 + Math.sin(i * 0.45) * 0.08 + Math.sin(i * 0.22) * 0.13;
    for (let k = 0; k < 3; k++) {
      const side = (k - 1) * width;
      vertices.push(point.x + tangent.z * side, point.y, point.z - tangent.x * side);
      tones.push(warm[k].r, warm[k].g, warm[k].b);
      if (i && k < 2) {
        const index = i * 3 + k;
        indices.push(index - 3, index, index + 1, index - 3, index + 1, index - 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(tones), 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  tileUV(geometry, 2, 2);
  root.add(new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, map: surfaces.path })));
  const samples = curve.getSpacedPoints(45);
  const rand = random(15431 + Math.round(Math.abs(points[0][1])));
  const pebbles: Instance[] = [];
  for (let i = 2; i < samples.length - 2; i++) {
    const p = samples[i], q = samples[i + 1];
    const gap = Math.hypot(q.x - p.x, q.z - p.z);
    const offset = (rand() > 0.5 ? 1 : -1) * (0.72 + rand() * 0.25) / gap;
    const size = 0.028 + rand() * 0.064;
    pebbles.push([p.x + (q.z - p.z) * offset, 0.026, p.z - (q.x - p.x) * offset,
      size, size * 0.32, size * 0.78, rand() * 6.28, i % 2 ? 0xb8b5a1 : 0xb6a07c]);
  }
  instances(root, shapes.rock, pebbles, surfaces.stone);
  return samples;
}

const decorativePetal = new OctahedronGeometry(1);
const blossom = shapes.box;
const grassGeometry = new BufferGeometry();
grassGeometry.setAttribute('position', new BufferAttribute(new Float32Array([
  -0.09, 0, 0, 0, 0.43, 0.04, 0.08, 0, 0, 0.08, 0, 0, 0, 0.43, 0.04, -0.09, 0, 0,
  -0.02, 0, 0.08, -0.21, 0.3, 0.09, -0.1, 0, 0.025, -0.1, 0, 0.025, -0.21, 0.3, 0.09, -0.02, 0, 0.08,
  0.03, 0, -0.08, 0.2, 0.32, -0.17, 0.115, 0, -0.065, 0.115, 0, -0.065, 0.2, 0.32, -0.17, 0.03, 0, -0.08,
]), 3));
grassGeometry.computeVertexNormals();

export function vegetation(root: Group, zone: Zone, path: Vector3[], cameraObstacles: Set<Object3D>) {
  const rand = random(4937);
  for (const mesh of forestTrees(root, zone.trees, rand)) cameraObstacles.add(mesh);
  return groundCover(root, zone.bounds, zone.ground, rand, 1.06, path);
}

export type GroundCoverBatch = { mesh: InstancedMesh; capacity: number; partsPerPlant: number };
export function setGroundCoverDensity(batches: readonly GroundCoverBatch[], density: number) {
  for (const { mesh, capacity, partsPerPlant } of batches) {
    mesh.count = Math.floor(capacity / partsPerPlant * density) * partsPerPlant;
  }
}

export function groundCover(root: Group, bounds: Zone['bounds'], dry: Zone['ground'],
  rand: () => number, density: number, path: readonly Vector3[] = []): GroundCoverBatch[] {
  const [left, right] = bounds;
  const length = dry.reduce((total, [north, south]) => total + south - north, 0);
  if (length === 0) return [];
  const blades: Instance[] = [], stems: Instance[] = [], petals: Instance[] = [], flowerCenters: Instance[] = [];
  const positionZ = (offset: number) => {
    for (const [north, south] of dry) {
      if (offset < south - north) return north + offset;
      offset -= south - north;
    }
    return dry[0][0];
  };
  const amount = Math.round((right - left) * length * density);
  for (let i = 0; i < amount; i++) {
    const x = left + rand() * (right - left), z = positionZ(rand() * length);
    if (!clearsCedarPeak(x, z, 0) || path.some(point => (point.x - x) ** 2 + (point.z - z) ** 2 < 1.02 ** 2)) continue;
    const s = 0.27 + rand() * 0.72;
    blades.push([x, 0.008, z, s, s, s, rand() * 6.28, [0x6f913d, 0x789640, 0x9ca84f, 0x879e44, 0x638534][Math.floor(rand() * 5)]]);
    if (i % 7 !== 0) continue;
    const h = 0.16 + rand() * 0.25;
    const tint = [0xfff2d4, 0xffcf50, 0xf09da9, 0xfff7e4][Math.floor(rand() * 4)];
    stems.push([x, h / 2, z, 0.013, h, 0.013, 0, 0x548443]);
    flowerCenters.push([x, h + 0.011, z, 0.034, 0.024, 0.034, 0, 0xe8a83f]);
    for (let j = 0; j < 5; j++) {
      const a = j * 1.256;
      petals.push([x + Math.cos(a) * 0.058, h, z + Math.sin(a) * 0.058, 0.093, 0.027, 0.064, -a, tint]);
    }
  }


  const batches = [
    instances(root, grassGeometry, blades),
    instances(root, shapes.cylinder, stems),
    instances(root, decorativePetal, flowerCenters),
    instances(root, blossom, petals),
  ];
  const names = ['grass-tufts', 'wildflower-stems', 'wildflower-centers', 'wildflower-petals'];
  return batches.map((mesh, i) => {
    mesh.name = names[i];
    return { mesh, capacity: mesh.count, partsPerPlant: mesh.name === 'wildflower-petals' ? 5 : 1 };
  });
}

export const horizonColor = 0xaacfe4;
const skyMaterial = new ShaderMaterial({
  side: BackSide, depthWrite: false, depthTest: false, toneMapped: false,
  uniforms: { horizon: { value: new Color(horizonColor) }, zenith: { value: new Color(0x347bdc) } },
  vertexShader: `
    varying vec3 direction;
    void main() {
      direction = position;
      gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      gl_Position.z = gl_Position.w;
    }
  `,
  fragmentShader: `
    uniform vec3 horizon;
    uniform vec3 zenith;
    varying vec3 direction;
    void main() {
      float elevation = normalize(direction).y;
      gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.035, 0.50, elevation)), 1.0);
      #include <colorspace_fragment>
    }
  `,
});

export function scenery(root: Group) {
  const sky = new Mesh(new SphereGeometry(1, 14, 9), skyMaterial);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  root.add(sky);
  const rand = random(713);
  const clouds: Instance[] = [];

  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, x = Math.cos(a) * 51, z = Math.sin(a) * 56 - 15, y = 12 + rand() * 8;
    for (let j = 0; j < 5; j++) {
      const lift = Math.sin(j * Math.PI / 5);
      clouds.push([x + j * 2.9, y + lift * 0.74, z + Math.sin(j) * 1.3,
        2.65 + rand() * 1.8, 0.30 + lift * 1.18, 1.68 + rand() * 0.8, a, 0xfff6e9]);
    }
  }
  instances(root, shapes.leaf, clouds);
}

const shadowGeometry = new CircleGeometry(1, 24);
const shadowMaterial = new MeshBasicMaterial({ color: 0x304524, transparent: true, opacity: 0.24, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
export function shadow(x: number, z: number, sx: number, sz: number) {
  const mesh = new Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.02, z); mesh.scale.set(sx, sz, 1);
  return mesh;
}

const shorelineMaterial = new MeshLambertMaterial({ color: 0x866745, map: surfaces.path, side: DoubleSide });
const waterMaterial = new MeshLambertMaterial({ color: 0x508ba6, map: surfaces.water });
const foamMaterial = new MeshBasicMaterial({ color: 0xc9e6e0, side: DoubleSide });

function addFoam(root: Group, vertices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  root.add(new Mesh(geometry, foamMaterial));
}

export function waterPlane(root: Group, left: number, right: number, north: number, south: number) {
  const geometry = new PlaneGeometry(right - left, south - north);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((left + right) / 2, water.surface, (north + south) / 2);
  tileUV(geometry, 9, 4.1);
  root.add(new Mesh(geometry, waterMaterial));
  for (const [bank, side] of [[north, -1], [south, 1]] as const) {
    if (bank !== water.north && bank !== water.south) continue;
    const rim = new PlaneGeometry(right - left, -water.surface);
    rim.translate((left + right) / 2, water.surface / 2, bank);
    root.add(new Mesh(rim, shorelineMaterial));
    const foam: number[] = [];
    for (let x = left; x < right; x += 0.56) {
      const end = Math.min(right, x + 0.56);
      const y = water.surface + 0.004;
      const a = bank - side * (0.033 + 0.019 * Math.sin(x * 3.1));
      const b = bank - side * (0.033 + 0.019 * Math.sin(end * 3.1));
      foam.push(x, y, a, end, y, b, end, y, bank, x, y, a, end, y, bank, x, y, bank);
    }
    addFoam(root, foam);
  }
}

export function riverSurface(root: Group, left: number, right: number) {
  const depth = water.south - water.north, width = right - left;
  waterPlane(root, left, right, water.north, water.south);
  const foam: number[] = [];
  for (const stone of river.obstacles) {
    if (stone.look !== 'stone') continue;
    const outline = stoneOutline(stone);
    const [cx, cz] = stone.at, y = water.surface + 0.007;
    for (let i = 0; i < outline.length; i++) {
      if (i % 4 === 3) continue;
      const [x, z] = outline[i], [nx, nz] = outline[(i + 1) % outline.length];
      const inner = 1.055, outer = 1.105;
      const a = [cx + x * inner, y, cz + z * inner], b = [cx + nx * inner, y, cz + nz * inner];
      const c = [cx + nx * outer, y, cz + nz * outer], d = [cx + x * outer, y, cz + z * outer];
      foam.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  addFoam(root, foam);
  const layer = new Group();
  const rand = random(953);
  const dashes: Instance[] = [];
  for (let i = 0, count = Math.round(width * depth / 8.7); i < count; i++) {
    dashes.push([left + 1.5 + rand() * (width - 3), water.surface + 0.011, water.north + 0.13 + rand() * (depth - 0.26),
      0.28 + rand() * 1.5, 0.009, 0.018 + rand() * 0.035, 0, i % 2 ? 0x72aaba : 0x70b1bd]);
  }
  instances(layer, decorativePetal, dashes);
  root.add(layer);
  return layer;
}

const treeTrunk = new CylinderGeometry(0.62, 1, 1, 7);
const treeLeaves = shapes.rock;
const crownColors = {
  oak: [0x779a38, 0x698d36, 0x8ca943, 0x567939, 0x74953b],
  birch: [0x8ba83b, 0x7e9e40, 0xa4b54d, 0x6d903f, 0x8da83d],
  cherry: [0xd491a4, 0xdb9fad, 0xf1b4be, 0xbd778f, 0xe4a2aa],
  pine: [0x547a46, 0x537847, 0x476c47, 0x3f633c, 0x577d4b],
} as const;

export function forestTrees(root: Group, trees: readonly Point[], rand: () => number, wild = false) {
  if (!trees.length) return [];
  const trunks: Instance[] = [], crowns: Instance[] = [], bushes: Instance[] = [];
  for (const [x, z] of trees) {
    const kindRoll = rand(), angle = rand() * Math.PI * 2;
    const kind = kindRoll < (wild ? 0.46 : 0.30) ? 'pine' : kindRoll < 0.59 ? 'birch'
      : kindRoll < (wild ? 0.63 : 0.72) ? 'cherry' : 'oak';
    const scale = wild ? 0.91 + rand() * 0.65 : 0.84 + rand() * 0.38;
    const height = (kind === 'birch' ? 3.42 : kind === 'pine' ? 2.65 : 2.54) * scale;
    const width = (kind === 'birch' ? 0.225 : 0.34) * scale;
    const bark = kind === 'birch' ? 0xe5dccd : kind === 'pine' ? 0x866446 : 0x936a48;
    trunks.push([x, height * 0.5, z, width, height, width, angle, bark]);
    const colors = crownColors[kind];
    if (kind === 'pine') {
      for (let i = 0; i < 4; i++) {
        const size = (1.36 - i * 0.22) * scale;
        crowns.push([x + 0.15 * Math.cos(angle) * scale * i, (1.87 + i * 0.71) * scale, z,
          size, (0.81 + i * 0.09) * scale, size * 0.95, angle + i * 0.69, colors[i]]);
      }
    } else {
      for (let i = 0; i < 2; i++) {
        const bearing = angle + i * 2.75;
        trunks.push([x + Math.cos(bearing) * 0.23 * scale, height * 0.77, z - Math.sin(bearing) * 0.23 * scale,
          width * 0.46, height * 0.45, width * 0.46, bearing, bark, -0.55]);
      }
      for (let i = 0; i < 5; i++) {
        const bearing = angle + i * 1.257;
        const spread = i === 0 ? 0 : (kind === 'birch' ? 0.62 : 0.94) * scale;
        const size = (i === 0 ? 1.55 : 0.94 + rand() * 0.28) * scale;
        crowns.push([x + Math.cos(bearing) * spread, height + (i === 0 ? 0.84 : 0.2 + rand() * 0.56) * scale,
          z + Math.sin(bearing) * spread, size, size * (kind === 'birch' ? 0.93 : 0.81), size,
          bearing, colors[i]]);
      }
    }
    if (rand() > 0.25) {
      const dx = Math.sin(angle) * 0.87, dz = Math.cos(angle) * 0.87;
      bushes.push([x + dx, 0.23, z + dz, 0.59, 0.46, 0.57, angle, 0x6d8d45]);
    }
  }
  const trunkMesh = instances(root, treeTrunk, trunks, surfaces.wood);
  const crownMesh = instances(root, treeLeaves, crowns, surfaces.leaves);
  trunkMesh.name = 'tree-trunks'; crownMesh.name = 'tree-crowns';
  instances(root, treeLeaves, bushes, surfaces.leaves);
  return [trunkMesh, crownMesh];
}
