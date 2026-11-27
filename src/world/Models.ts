import {
  BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry,
  Mesh, MeshLambertMaterial, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { Texture } from 'three';
import type { Animal, FlowerKind } from '../content/types';
import { bake } from './Batch';
import { surfaces } from './Textures';

export const shapes = {
  ball: new SphereGeometry(1, 14, 10), leaf: new IcosahedronGeometry(1, 1),
  rock: new IcosahedronGeometry(1, 0), box: new BoxGeometry(1, 1, 1),
  cone: new ConeGeometry(1, 1, 4), cylinder: new CylinderGeometry(1, 1, 1, 10),
  ring: new TorusGeometry(1, 0.1, 6, 24), capsule: new CapsuleGeometry(0.5, 1, 4, 8),
};
type Shape = keyof typeof shapes;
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
  const mesh = new Mesh(shapes[shape], paint(color, map));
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
const petals = { blue: 0x929bea, yellow: 0xf9cb56, pink: 0xe991ad };
const pollen = { blue: 0xffe7a0, yellow: 0xe9933e, pink: 0xfbe1a3 };
export function flowerModel(kind: FlowerKind) {
  const root = new Group();
  const cached = flowerModels.get(kind);
  if (cached) return cached.clone();
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.24, z = i === 1 ? 0.09 : -0.04;
    const y = i === 1 ? 0.68 : 0.48;
    branch(root, 0x426f40, new Vector3(x * 0.6, 0, z), new Vector3(x, y, z), 0.02);
    part(root, 'leaf', 0x739e55, x + 0.09, y * 0.44, z, 0.15, 0.036, 0.067).rotation.z = 0.48;
    bloom(root, x, y, z, petals[kind], i === 1 ? 0.155 : 0.112, pollen[kind]);
  }
  bake(root, true);
  flowerModels.set(kind, root);
  return root.clone();
}
export function animalModel(animal: Animal) {
  const root = new Group();
  const rabbit = animal === 'rabbit';
  const squirrel = animal === 'squirrel';
  const fur = squirrel ? 0xb9794f : rabbit ? 0xe3c8b0 : 0xd89467;
  const pale = rabbit ? 0xffe9d5 : 0xffe2c7;
  const coat = surfaces.fur;
  part(root, 'ball', fur, 0, 0.48, 0, 0.36, 0.44, 0.28, coat);
  part(root, 'ball', pale, 0, 0.45, 0.205, 0.24, 0.29, 0.105, coat);
  const head = joint(root, 'head', 0, 0.96, 0.01);
  part(head, 'ball', fur, 0, 0, 0, 0.415, 0.337, 0.345, coat);
  face(head, 0.158, 0.027, 0.303, pale, 0x8d5451);
  for (const side of [-1, 1]) {
    const ear = joint(head, 'ear', side * 0.245, 0.245, -0.028);
    ear.rotation.z = -side * 0.22;
    if (rabbit) {
      part(ear, 'ball', fur, 0, 0.24, 0, 0.134, 0.385, 0.103, coat);
      part(ear, 'ball', 0xe6a39a, 0, 0.264, 0.08, 0.077, 0.28, 0.037);
    } else if (squirrel) {
      part(ear, 'ball', fur, 0, 0.075, 0, 0.112, 0.17, 0.084, coat);
      part(ear, 'ball', 0xe1a187, 0, 0.090, 0.061, 0.065, 0.105, 0.043);
      part(ear, 'cone', 0x98644a, 0.013, 0.198, -0.014, 0.065, 0.13, 0.065);
    } else {
      part(ear, 'cone', 0x8d4c32, 0, 0.14, 0, 0.19, 0.5, 0.148).rotation.y = Math.PI / 4;
      part(ear, 'cone', 0xf1a48a, 0, 0.13, 0.103, 0.125, 0.33, 0.053).rotation.y = Math.PI / 4;
    }
    part(root, 'ball', fur, side * 0.23, 0.13, 0.15, 0.145, 0.13, 0.19, coat);
    part(root, 'ball', fur, side * 0.3, 0.45, 0.16, 0.105, 0.19, 0.105, coat).rotation.z = side * 0.25;
  }
  const scarfColor = squirrel ? 0xa18caa : rabbit ? 0x6b9468 : 0x688b96;
  const scarf = part(root, 'ring', scarfColor, 0, 0.705, 0, 0.28, 0.28, 0.32);
  scarf.rotation.x = Math.PI / 2;
  part(root, 'ball', scarfColor, -0.11, 0.64, 0.27, 0.094, 0.055, 0.049);
  if (rabbit) part(root, 'ball', pale, 0, 0.24, -0.274, 0.15, 0.14, 0.14);
  else if (squirrel) {
    part(root, 'ball', 0x9e6548, 0.17, 0.34, -0.35, 0.20, 0.30, 0.24, coat).rotation.z = 0.51;
    part(root, 'ball', 0xad704c, 0.37, 0.78, -0.49, 0.29, 0.52, 0.24, coat).rotation.z = -0.36;
    part(root, 'ball', 0xc78a60, 0.45, 1.09, -0.53, 0.26, 0.36, 0.22, coat).rotation.z = 0.19;
    part(root, 'ball', 0xdeab7c, 0.42, 1.28, -0.54, 0.19, 0.18, 0.17, coat);
  } else {
    part(root, 'ball', fur, 0.36, 0.29, -0.25, 0.38, 0.19, 0.17, coat).rotation.z = 0.42;
    part(root, 'ball', pale, 0.64, 0.42, -0.25, 0.13, 0.122, 0.115).rotation.z = 0.38;
  }
  bake(head, true);
  bake(root);
  return { root, head };
}
