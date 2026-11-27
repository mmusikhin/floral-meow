import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, DoubleSide, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, Object3D, PlaneGeometry, Vector3,
} from 'three';
import type { Texture } from 'three';
import type { Point, Zone } from '../content/types';
import { glade, water } from '../content/world';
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

export function ground(root: Group, zone: Pick<Zone, 'bounds' | 'color'>, north: number, south: number) {
  const [left, right] = zone.bounds, width = right - left, depth = south - north;
  const geometry = new PlaneGeometry(width, depth, 26, Math.ceil(depth / 1.25));
  geometry.rotateX(-Math.PI / 2);
  tileUV(geometry, 3.2, 3.2, (south + north) / 2);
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
  const plane = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow }));
  plane.position.set((left + right) / 2, 0, (north + south) / 2);
  root.add(plane);
}

export function trail(root: Group, points: readonly Point[]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0.013, z)));
  const segments = Math.max(16, points.length * 10);
  const vertices: number[] = [], indices: number[] = [], tones: number[] = [];
  const warm = [new Color(0xc1a56f), new Color(0xe6c697), new Color(0xc1a56f)];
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
const grassGeometry = new BufferGeometry();
grassGeometry.setAttribute('position', new BufferAttribute(new Float32Array([
  -0.09, 0, 0, 0, 0.43, 0.04, 0.08, 0, 0, 0.08, 0, 0, 0, 0.43, 0.04, -0.09, 0, 0,
  -0.02, 0, 0.08, -0.21, 0.3, 0.09, -0.1, 0, 0.025, -0.1, 0, 0.025, -0.21, 0.3, 0.09, -0.02, 0, 0.08,
  0.03, 0, -0.08, 0.2, 0.32, -0.17, 0.115, 0, -0.065, 0.115, 0, -0.065, 0.2, 0.32, -0.17, 0.03, 0, -0.08,
]), 3));
grassGeometry.computeVertexNormals();

export function vegetation(root: Group, zone: Zone, path: Vector3[], cameraObstacles: Set<Object3D>) {
  const rand = random(zone.id === 'meadow' ? 22111 : 4937);
  const trunks: Instance[] = [], crowns: Instance[] = [], shrubs: Instance[] = [];
  for (const [x, z] of zone.trees) {
    const s = 0.73 + rand() * 0.5;
    trunks.push([x, 1.1 * s, z, 0.29 * s, 2.2 * s, 0.29 * s, rand() * 2, 0x88694f]);
    const spread = rand() * Math.PI * 2;
    for (const side of [-1, 1]) {
      trunks.push([x + side * Math.cos(spread) * 0.28 * s, 1.87 * s,
        z - side * Math.sin(spread) * 0.28 * s, 0.155 * s, 1.36 * s, 0.145 * s, spread,
        0x997959, side * -0.54]);
    }
    for (let i = 0; i < 5; i++) {
      const a = i * 1.256 + rand() * 0.55;
      crowns.push([x + (i ? Math.cos(a) * s * 0.84 : 0), (i ? 2.48 + rand() * 0.7 : 3.25) * s,
        z + (i ? Math.sin(a) * s * 0.84 : 0), 1.23 * s, (0.89 + rand() * 0.55) * s,
        1.16 * s, a, [0x7f9e60, 0x86aa67, 0x9fae68, 0x648c58, 0x7c9c61][i]]);
    }
    for (let i = 0; i < 3; i++) {
      const a = rand() * Math.PI * 2;
      shrubs.push([x + Math.sin(a) * 0.7, 0.26, z + Math.cos(a) * 0.7, 0.51, 0.42, 0.42, a, i % 2 ? 0x78944b : 0x5c874a]);
    }
  }

  if (zone.trees.length) {
    cameraObstacles.add(instances(root, shapes.cylinder, trunks, surfaces.wood));
    cameraObstacles.add(instances(root, shapes.leaf, crowns, surfaces.leaves));
    instances(root, shapes.leaf, shrubs, surfaces.leaves);
  }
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
    if (path.some(point => (point.x - x) ** 2 + (point.z - z) ** 2 < 1.02 ** 2)) continue;
    const s = 0.39 + rand() * 0.75;
    blades.push([x, 0.008, z, s, s, s, rand() * 6.28, [0x709454, 0x819d59, 0x9bb46c, 0xa5bd70, 0x678e58][Math.floor(rand() * 5)]]);
    if (i % 7 !== 0) continue;
    const h = 0.13 + rand() * 0.23;
    const tint = [0xfff2d4, 0xffd96d, 0xe7a8af, 0xbcb9ed][Math.floor(rand() * 4)];
    stems.push([x, h / 2, z, 0.013, h, 0.013, 0, 0x548443]);
    flowerCenters.push([x, h + 0.011, z, 0.034, 0.024, 0.034, 0, 0xe8a83f]);
    for (let j = 0; j < 5; j++) {
      const a = j * 1.256;
      petals.push([x + Math.cos(a) * 0.058, h, z + Math.sin(a) * 0.058, 0.047, 0.023, 0.027, -a, tint]);
    }
  }


  const batches = [
    instances(root, grassGeometry, blades),
    instances(root, shapes.cylinder, stems),
    instances(root, decorativePetal, flowerCenters),
    instances(root, decorativePetal, petals),
  ];
  const names = ['grass-tufts', 'wildflower-stems', 'wildflower-centers', 'wildflower-petals'];
  return batches.map((mesh, i) => {
    mesh.name = names[i];
    return { mesh, capacity: mesh.count, partsPerPlant: mesh.name === 'wildflower-petals' ? 5 : 1 };
  });
}

export function scenery(root: Group) {
  const rand = random(713);
  const clouds: Instance[] = [];

  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, x = Math.cos(a) * 51, z = Math.sin(a) * 56 - 15, y = 12 + rand() * 8;
    for (let j = 0; j < 4; j++) {
      clouds.push([x + j * 2.15, y + Math.sin(j * 1.1) * 0.87, z + Math.sin(j) * 0.8,
        2.8 + rand() * 1.1, 0.94 + rand() * 0.6, 1.68 + rand() * 0.8, 0, 0xf4f6df]);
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

export function waterPlane(root: Group, left: number, right: number, north: number, south: number) {
  const geometry = new PlaneGeometry(right - left, south - north);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((left + right) / 2, water.surface, (north + south) / 2);
  tileUV(geometry, 9, 4.1);
  root.add(new Mesh(geometry, new MeshLambertMaterial({ color: 0x7ec0c8, map: surfaces.water })));
}

export function riverSurface(root: Group, left: number, right: number) {
  const depth = water.south - water.north, width = right - left;
  waterPlane(root, left, right, water.north, water.south);
  const layer = new Group();
  const rand = random(953);
  const dashes: Instance[] = [];
  for (let i = 0, count = Math.round(width * depth / 6.4); i < count; i++) {
    dashes.push([left + 1.5 + rand() * (width - 3), water.surface + 0.011, water.north + 0.13 + rand() * (depth - 0.26),
      0.28 + rand() * 1.5, 0.009, 0.018 + rand() * 0.035, 0, i % 2 ? 0x9bd4d6 : 0x83c5d0]);
  }
  instances(layer, decorativePetal, dashes);
  root.add(layer);
  return layer;
}

export function roamingTrees(root: Group, trees: readonly Point[], rand: () => number) {
  const trunks: Instance[] = [], crowns: Instance[] = [], bushes: Instance[] = [];
  for (const [x, z] of trees) {
    const s = 0.8 + rand() * 1.05;
    trunks.push([x, 0.95 * s, z, 0.23 * s, 1.9 * s, 0.23 * s, rand() * 6.28, 0x82614c]);
    crowns.push([x, 2.49 * s, z, 1.16 * s, 1.4 * s, 1.18 * s, rand() * 6.28, 0x7d9c66]);
    crowns.push([x + 0.59 * s, 2.16 * s, z - 0.21 * s, 0.86 * s, 0.96 * s, 0.85 * s, rand() * 6.28, 0x8ba46b]);
    bushes.push([x - 0.87, 0.29, z + 0.24, 0.68, 0.49, 0.58, rand() * 6.28, 0x799a65]);
  }
  if (!trees.length) return [];
  const trunkMesh = instances(root, shapes.cylinder, trunks, surfaces.wood);
  const crownMesh = instances(root, shapes.leaf, crowns, surfaces.leaves);
  instances(root, shapes.rock, bushes, surfaces.leaves);
  return [trunkMesh, crownMesh];
}
