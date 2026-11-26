import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, DoubleSide, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, Object3D, PlaneGeometry, Vector3,
} from 'three';
import type { Point, Zone } from '../content/types';
import { water } from '../content/world';
import { paint, shapes } from './Models';

export function random(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
type Instance = [x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation: number, color: number];
const pivot = new Object3D(), color = new Color();
function instances(root: Group, geometry: BufferGeometry, entries: Instance[], capacity = entries.length) {
  const batch = new InstancedMesh(geometry, paint(0xffffff), entries.length);
  entries.forEach(([x, y, z, sx, sy, sz, angle, tint], index) => {
    pivot.position.set(x, y, z); pivot.scale.set(sx, sy, sz); pivot.rotation.set(0, angle, 0);
    pivot.updateMatrix(); batch.setMatrixAt(index, pivot.matrix); batch.setColorAt(index, color.setHex(tint));
  });
  batch.count = capacity;
  batch.computeBoundingSphere();
  root.add(batch);
  return batch;
}

export function ground(root: Group, zone: Zone, north: number, south: number) {
  const [left, right] = zone.bounds, width = right - left, depth = south - north;
  const geometry = new PlaneGeometry(width, depth, 26, Math.ceil(depth / 1.25));
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3), tone = new Color(zone.color);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i) + (south + north) / 2;
    const variation = 0.91 + 0.058 * Math.sin(x * 0.55 + z * 0.44) + 0.042 * Math.sin(z * 0.86 - x * 0.29);
    color.copy(tone).multiplyScalar(variation).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const plane = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
  plane.position.set((left + right) / 2, 0, (north + south) / 2);
  root.add(plane);
}

export function trail(root: Group, points: readonly Point[]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0.013, z)));
  const segments = Math.max(16, points.length * 10);
  const vertices: number[] = [], indices: number[] = [], tones: number[] = [];
  const warm = [new Color(0xc7ad73), new Color(0xd9c089), new Color(0xc7ab73)];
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
  root.add(new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
  return curve.getSpacedPoints(45);
}

const decorativePetal = new OctahedronGeometry(1);
const grassGeometry = new BufferGeometry();
grassGeometry.setAttribute('position', new BufferAttribute(new Float32Array([
  -0.09, 0, 0, 0, 0.43, 0.04, 0.08, 0, 0, 0.08, 0, 0, 0, 0.43, 0.04, -0.09, 0, 0,
  -0.02, 0, 0.08, -0.21, 0.3, 0.09, -0.1, 0, 0.025, -0.1, 0, 0.025, -0.21, 0.3, 0.09, -0.02, 0, 0.08,
  0.03, 0, -0.08, 0.2, 0.32, -0.17, 0.115, 0, -0.065, 0.115, 0, -0.065, 0.2, 0.32, -0.17, 0.03, 0, -0.08,
]), 3));
grassGeometry.computeVertexNormals();

export function vegetation(root: Group, zone: Zone, path: Vector3[]) {
  const rand = random(zone.id === 'meadow' ? 22111 : 4937);
  const trunks: Instance[] = [], crowns: Instance[] = [], shrubs: Instance[] = [], blades: Instance[] = [];
  const stems: Instance[] = [], petals: Instance[] = [], flowerCenters: Instance[] = [];
  const [left, right] = zone.bounds;
  const fromPath = (x: number, z: number, radius: number) => !path.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < radius ** 2);
  for (const [x, z] of zone.trees) {
    const s = 0.73 + rand() * 0.5;
    trunks.push([x, 1.1 * s, z, 0.29 * s, 2.2 * s, 0.29 * s, rand() * 2, 0x6d5139]);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.256 + rand() * 0.55;
      crowns.push([x + (i ? Math.cos(a) * s * 0.84 : 0), (i ? 2.48 + rand() * 0.7 : 3.25) * s,
        z + (i ? Math.sin(a) * s * 0.84 : 0), 1.23 * s, (0.89 + rand() * 0.55) * s,
        1.16 * s, a, [0x648f4d, 0x79a659, 0x8aab55, 0x50794c, 0x86a45d][i]]);
    }
    for (let i = 0; i < 3; i++) {
      const a = rand() * Math.PI * 2;
      shrubs.push([x + Math.sin(a) * 0.7, 0.26, z + Math.cos(a) * 0.7, 0.51, 0.42, 0.42, a, i % 2 ? 0x78944b : 0x5c874a]);
    }
  }

  const length = zone.ground.reduce((total, [north, south]) => total + south - north, 0);
  const positionZ = (offset: number) => {
    for (const [north, south] of zone.ground) {
      if (offset < south - north) return north + offset;
      offset -= south - north;
    }
    return zone.ground[0][0];
  };
  const amount = Math.round(length * 102);
  for (let i = 0; i < amount; i++) {
    const x = left + rand() * (right - left), z = positionZ(rand() * length);
    if (!fromPath(x, z, 1.02)) continue;
    const s = 0.39 + rand() * 0.75;
    blades.push([x, 0.008, z, s, s, s, rand() * 6.28, [0x688e41, 0x7a9e49, 0x9cbb63, 0xaac46d, 0x5f8947][Math.floor(rand() * 5)]]);
    if (i % 7 !== 0) continue;
    const h = 0.13 + rand() * 0.23;
    const tint = [0xfaf0c6, 0xf8d65e, 0xe7afb2, 0xd3c1e3][Math.floor(rand() * 4)];
    stems.push([x, h / 2, z, 0.013, h, 0.013, 0, 0x548443]);
    flowerCenters.push([x, h + 0.011, z, 0.034, 0.024, 0.034, 0, 0xe8a83f]);
    for (let j = 0; j < 5; j++) {
      const a = j * 1.256;
      petals.push([x + Math.cos(a) * 0.058, h, z + Math.sin(a) * 0.058, 0.047, 0.023, 0.027, -a, tint]);
    }
  }

  // A soft hedge gives the collision boundary a visible silhouette.
  for (const [north, south] of zone.ground) {
    for (let z = north + 0.45; z < south; z += 1.25) {
      for (const x of [left, right]) {
        shrubs.push([x + (x < 0 ? 0.25 : -0.25), 0.63, z, 0.86, 0.72 + rand() * 0.45, 0.94, rand() * 6.28, 0x62804b]);
      }
    }
  }
  instances(root, shapes.cylinder, trunks);
  instances(root, shapes.leaf, crowns);
  instances(root, shapes.leaf, shrubs);
  return [
    instances(root, grassGeometry, blades), instances(root, shapes.cylinder, stems),
    instances(root, decorativePetal, flowerCenters), instances(root, decorativePetal, petals),
  ];
}

export function scenery(root: Group) {
  const rand = random(713);
  const hills: Instance[] = [], clouds: Instance[] = [];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2;
    hills.push([Math.cos(a) * 50, -5, Math.sin(a) * 58 - 16,
      11 + rand() * 13, 7.5 + rand() * 7, 12 + rand() * 8, a, i % 2 ? 0x88ac86 : 0xa1bc8c]);
  }
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, x = Math.cos(a) * 51, z = Math.sin(a) * 56 - 15, y = 12 + rand() * 8;
    for (let j = 0; j < 4; j++) {
      clouds.push([x + j * 2.15, y + Math.sin(j * 1.1) * 0.87, z + Math.sin(j) * 0.8,
        2.8 + rand() * 1.1, 0.94 + rand() * 0.6, 1.68 + rand() * 0.8, 0, 0xf4f6df]);
    }
  }
  instances(root, shapes.leaf, hills); instances(root, shapes.leaf, clouds);
}

const shadowGeometry = new CircleGeometry(1, 24);
const shadowMaterial = new MeshBasicMaterial({ color: 0x304524, transparent: true, opacity: 0.24, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
export function shadow(x: number, z: number, sx: number, sz: number) {
  const mesh = new Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.02, z); mesh.scale.set(sx, sz, 1);
  return mesh;
}

export function riverSurface(root: Group, width: number) {
  const depth = water.south - water.north;
  const center = (water.south + water.north) / 2;
  const layer = new Group();
  const surface = new Mesh(new PlaneGeometry(width + 0.02, depth), new MeshLambertMaterial({ color: 0x6cbccc }));
  surface.rotation.x = -Math.PI / 2; surface.position.set(0, water.surface, center);
  const rand = random(953);
  const dashes: Instance[] = [];
  for (let i = 0; i < 110; i++) {
    dashes.push([(rand() - 0.5) * (width - 3), water.surface + 0.011, water.north + 0.13 + rand() * (depth - 0.26),
      0.28 + rand() * 1.5, 0.009, 0.018 + rand() * 0.035, 0, i % 2 ? 0x9bd4d6 : 0x83c5d0]);
  }
  instances(layer, decorativePetal, dashes);
  root.add(surface, layer);
  return layer;
}
