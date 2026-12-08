import {
  BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry,
  Mesh, MeshLambertMaterial, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { Texture } from 'three';
import type { FlowerKind } from '../content/types';
import { bake } from './Batch';
import { projectSurface, smoothWrappedNormals } from './SurfaceGeometry';

export const shapes = {
  ball: new SphereGeometry(1, 14, 10), leaf: new IcosahedronGeometry(1, 1),
  rock: projectSurface(new IcosahedronGeometry(1, 0)), box: new BoxGeometry(1, 1, 1),
  cone: new ConeGeometry(1, 1, 4), cylinder: new CylinderGeometry(1, 1, 1, 10),
  ring: new TorusGeometry(1, 0.1, 6, 24), capsule: new CapsuleGeometry(0.5, 1, 4, 8),
};
type Shape = keyof typeof shapes;
const projectedBox = projectSurface(shapes.box.clone());
const projectedLeaf = projectSurface(shapes.leaf.clone());
const palettes = new Map<Texture | null, Map<number, MeshLambertMaterial>>();
export function paint(color: number, map: Texture | null = null) {
  let palette = palettes.get(map);
  if (!palette) { palette = new Map(); palettes.set(map, palette); }
  let material = palette.get(color);
  if (!material) { material = new MeshLambertMaterial({ color, map }); palette.set(color, material); }
  return material;
}
export function part(root: Group, shape: Shape, color: number, x: number, y: number, z: number,
  sx: number, sy: number, sz: number, map?: Texture) {
  const geometry = map && shape === 'box' ? projectedBox : map && shape === 'leaf' ? projectedLeaf : shapes[shape];
  const mesh = new Mesh(geometry, paint(color, map));
  mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
  root.add(mesh);
  return mesh;
}
export function joint(root: Group, name: string, x = 0, y = 0, z = 0) {
  const node = new Group();
  node.name = name; node.position.set(x, y, z); root.add(node);
  return node;
}
export function branch(root: Group, color: number, start: Vector3, end: Vector3, width: number) {
  const direction = end.clone().sub(start);
  const mid = start.clone().addScaledVector(direction, 0.5);
  const mesh = part(root, 'cylinder', color, mid.x, mid.y, mid.z, width, direction.length(), width);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
  return mesh;
}
export function sculptSphere(width: number, height: number,
  shape: (x: number, y: number, z: number) => [number, number, number]) {
  const geometry = new SphereGeometry(1, width, height);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    positions.setXYZ(i, ...shape(positions.getX(i), positions.getY(i), positions.getZ(i)));
  }
  smoothWrappedNormals(geometry, height, width, true);
  return geometry;
}
export function face(head: Group, eyeX: number, eyeY: number, eyeZ: number, cream: number, nose: number) {
  for (const side of [-1, 1]) {
    part(head, 'ball', 0x45342c, side * eyeX, eyeY, eyeZ, 0.103, 0.122, 0.044);
    part(head, 'ball', 0x987343, side * eyeX, eyeY - 0.01, eyeZ + 0.026, 0.078, 0.089, 0.027);
    part(head, 'ball', 0x2b2727, side * eyeX, eyeY + 0.002, eyeZ + 0.044, 0.056, 0.075, 0.018);
    part(head, 'ball', 0xfffae6, side * eyeX - 0.018, eyeY + 0.038, eyeZ + 0.059, 0.023, 0.026, 0.011);
    part(head, 'ball', cream, side * 0.098, eyeY - 0.144, eyeZ + 0.014, 0.123, 0.081, 0.048);
  }
  part(head, 'ball', nose, 0, eyeY - 0.105, eyeZ + 0.069, 0.061, 0.036, 0.027);
}
export function bloom(root: Group, x: number, y: number, z: number, color: number, size: number, center = 0xf6bc55) {
  const petal = joint(root, 'bloom', x, y, z);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const mesh = part(petal, 'leaf', color, Math.cos(a) * size * 0.7, 0, Math.sin(a) * size * 0.7, size * 0.55, size * 0.32, size * 0.37);
    mesh.rotation.y = -a;
  }
  part(petal, 'leaf', center, 0, size * 0.14, 0, size * 0.48, size * 0.35, size * 0.48);
  return petal;
}
const flowerModels = new Map<FlowerKind, Group>();
const petals = { blue: 0x8d9be6, yellow: 0xf5c44e, pink: 0xe992ae };
const pollen = { blue: 0xffe3a0, yellow: 0xe89d4c, pink: 0xfbe0ab };
export function flowerModel(kind: FlowerKind) {
  const root = new Group();
  const cached = flowerModels.get(kind);
  if (cached) return cached.clone();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.24, z = i === 1 ? 0.09 : -0.04;
    const y = i === 1 ? 0.68 : 0.48;
    branch(root, 0x527b49, new Vector3(x * 0.6, 0, z), new Vector3(x, y, z), 0.02);
    part(root, 'leaf', 0x719d63, x + 0.09, y * 0.44, z, 0.15, 0.036, 0.067).rotation.z = 0.48;
    bloom(root, x, y, z, petals[kind], i === 1 ? 0.155 : 0.112, pollen[kind]);
  }
  bake(root, true);
  flowerModels.set(kind, root);
  return root.clone();
}
