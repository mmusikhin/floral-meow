import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import type { Group } from 'three';
import { ledges, peakRings, summit, summitHole, terraceOutline } from '../content/mountain';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { bake } from './Batch';
import { joint, part } from './Models';
import { surfaces } from './Textures';

const material = new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone });
type Ring = { outline: ReturnType<typeof terraceOutline>; y: number };

function rock(root: Group, physics: PhysicsWorld, name: string, rings: Ring[], palette: number[], cap: number, convex = false, hole = false) {
  const count = rings[0].outline.length;
  const points = rings.flatMap(({ outline, y }) => outline.flatMap(([x, z]) => [x, y, z]));
  if (hole) {
    for (const [x, z] of terraceOutline(summit, false, summitHole)) points.push(x, summit.elevation, z);
  }
  const vertices = new Float32Array(points);
  const indices: number[] = [], colors: number[] = [];
  const ringTints = [...palette, cap].map(hex => new Color(hex));
  const face = (a: number, b: number, c: number, topColor?: Color) => {
    indices.push(a, b, c);
    for (const index of [a, b, c]) {
      const level = Math.floor(index / count);
      const tint = topColor ?? ringTints[level];
      const shade = 0.96 + 0.07 * Math.sin((index % count) * 1.63 + level * 0.57);
      colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
    }
  };
  for (let layer = 0; layer < rings.length - 1; layer++) {
    const lower = layer * count, upper = lower + count;
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      face(lower + i, upper + i, lower + next);
      face(lower + next, upper + i, upper + next);
    }
  }
  const wallCount = indices.length;
  const top = (rings.length - 1) * count;
  const capTint = ringTints[ringTints.length - 1];
  if (hole) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      face(top + i, top + count + i, top + next, capTint);
      face(top + next, top + count + i, top + count + next, capTint);
    }
  } else {
    for (let i = 1; i < count - 1; i++) face(top, top + i + 1, top + i, capTint);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const smoothed = geometry.getAttribute('normal');
  const mesh = geometry.toNonIndexed();
  mesh.computeVertexNormals();
  const normal = mesh.getAttribute('normal'), faceNormal = new Vector3(), blended = new Vector3();
  for (let i = 0; i < wallCount; i++) {
    // Soften the cliff faces while keeping the rims of jumpable ledges clearly defined.
    faceNormal.fromBufferAttribute(normal, i);
    blended.fromBufferAttribute(smoothed, indices[i]).lerp(faceNormal, name.startsWith('shelf') ? 0.7 : 0.46).normalize();
    normal.setXYZ(i, blended.x, blended.y, blended.z);
  }
  geometry.dispose();
  mesh.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  const uv = new Float32Array(indices.length * 2);
  indices.forEach((index, i) => {
    const at = index * 3;
    uv[i * 2] = (vertices[at] + vertices[at + 1] * 0.48) * 0.22;
    uv[i * 2 + 1] = (vertices[at + 2] + vertices[at + 1] * 0.87) * 0.22;
  });
  mesh.setAttribute('uv', new BufferAttribute(uv, 2));
  const model = new Mesh(mesh, material);
  model.name = name;
  root.add(model);
  if (hole) {
    physics.terrainBody(vertices, new Uint32Array(indices.slice(0, wallCount)), false, true);
    physics.terrainBody(vertices, new Uint32Array(indices.slice(wallCount)), false);
  } else physics.terrainBody(vertices, new Uint32Array(indices), convex, name === 'peak-base');
}

function summitFloor(root: Group) {
  const outline = terraceOutline(summit);
  const geometry = new BufferGeometry();
  const points = outline.flatMap(([x, z]) => [x, summit.elevation + 0.009, z]);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(outline.flatMap(([x, z]) => [
    (x + summit.elevation * 0.48) * 0.22, (z + summit.elevation * 0.87) * 0.22,
  ])), 2));
  const faces: number[] = [];
  for (let i = 1; i < outline.length - 1; i++) faces.push(0, i + 1, i);
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const surface = new Mesh(geometry, new MeshLambertMaterial({ color: 0xddcaae, map: surfaces.stone }));
  surface.name = 'intact-summit';
  root.add(surface);
  return surface;
}

function mountainShaft(root: Group) {
  const outline = terraceOutline(summit, false, summitHole);
  const count = outline.length;
  const geometry = new BufferGeometry(), vertices: number[] = [], uv: number[] = [], colors: number[] = [], faces: number[] = [];
  const depth = [0.015, 1.35, 3.95, 9.5], radius = [1.04, 0.95, 0.82, 0.68];
  const tones = [0x686855, 0x383b37, 0x1d2325, 0x101518].map(color => new Color(color));
  depth.forEach((drop, layer) => {
    outline.forEach(([x, z], i) => {
      vertices.push(summit.at[0] + (x - summit.at[0]) * radius[layer] + layer * 0.12,
        summit.elevation - drop, summit.at[1] + (z - summit.at[1]) * radius[layer]);
      uv.push(x * 0.57 + z * 0.31, drop * 0.60);
      colors.push(tones[layer].r, tones[layer].g, tones[layer].b);
      if (layer) {
        const a = (layer - 1) * count + i, b = (layer - 1) * count + (i + 1) % count;
        faces.push(a, b, a + count, b, b + count, a + count);
      }
    });
  });
  const base = (depth.length - 1) * count;
  for (let i = 1; i < count - 1; i++) faces.push(base, base + i + 1, base + i);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const lining = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone, side: DoubleSide }));
  lining.name = 'dark-shaft';
  root.add(lining);
  return lining;
}

function portalRockCollider(physics: PhysicsWorld, mesh: Mesh) {
  mesh.updateWorldMatrix(true, false);
  const positions = mesh.geometry.getAttribute('position');
  const vertices = new Float32Array(positions.count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    vertex.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).toArray(vertices, i * 3);
  }
  return physics.terrainBody(vertices, new Uint32Array(0), true, true);
}

export function cedarPeak(root: Group, physics: PhysicsWorld) {
  const group = joint(root, 'cedar-peak');
  const tiers = peakRings.map(ring => ({ outline: terraceOutline(ring), y: ring.elevation }));
  rock(group, physics, 'peak-base', tiers.slice(0, 2), [0x879292], 0x929c97, true);
  rock(group, physics, 'summit-mass', tiers.slice(1),
    [0x929c97, 0x989d99, 0xa3a39d, 0xaba8a0, 0xb9b0a5, 0xc8b8a7], 0xddcaae, false, true);
  for (const [i, ledge] of ledges.entries()) {
    const inward = ledge.angle ?? 0;
    const foot = { ...ledge, at: [
      ledge.at[0] - Math.sin(inward) * 1.12, ledge.at[1] - Math.cos(inward) * 1.12,
    ] as const };
    rock(group, physics, 'shelf-' + (i + 1), [
      { outline: terraceOutline(foot, true, 0.65), y: ledge.elevation - 0.69 },
      { outline: terraceOutline(ledge, true, 1.015), y: ledge.elevation - 0.065 },
      { outline: terraceOutline(ledge, true), y: ledge.elevation },
    ], [0x92988d, 0xa8a28e], i < 3 ? 0xd0c195 : 0xe0caa6, true);
  }

  const trim = joint(group, 'summit-grass');
  for (const [i, [x, z]] of [[46.9, 8.8], [48.7, 5.65], [50.8, 5.15], [52.05, 6.95],
    [54.15, 8.5], [52.4, 11.2], [49.7, 12.45], [47.05, 10.9]].entries()) {
    for (let blade = 0; blade < 4; blade++) {
      const grass = part(trim, 'leaf', blade % 2 ? 0xa2ad70 : 0x849958,
        x + Math.sin(blade * 2.2 + i) * 0.13, summit.elevation + 0.10, z + Math.cos(blade * 2.2) * 0.13,
        0.028, 0.13 + blade * 0.023, 0.043);
      grass.rotation.set(blade * 0.12 - 0.18, i * 0.7, 0.18 - blade * 0.14);
    }
  }
  bake(trim);
  const intact = summitFloor(group);
  const shaft = mountainShaft(group);
  const lid = joint(group, 'summit-cap', summit.at[0], summit.elevation + 0.006, summit.at[1]);
  const inner = terraceOutline(summit, false, summitHole);
  const fragments = inner.map(([x, z], i) => {
    const [nx, nz] = inner[(i + 1) % inner.length];
    const cx = (x + nx + summit.at[0]) / 3, cz = (z + nz + summit.at[1]) / 3;
    const chip = joint(lid, 'fracture', cx - summit.at[0], 0, cz - summit.at[1]);
    const geometry = new BufferGeometry();
    const corners = [[summit.at[0], summit.at[1]], [x, z], [nx, nz]];
    const points = corners.flatMap(([px, pz]) => [px - cx, 0, pz - cz]);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([...points, ...points.map((v, n) => n % 3 === 1 ? -0.22 : v)]), 3));
    geometry.setIndex([0, 2, 1, 3, 4, 5, 0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4, 2, 0, 5, 0, 3, 5]);
    geometry.computeVertexNormals();
    const uv = corners.flatMap(([px, pz]) => [(px + summit.elevation * 0.48) * 0.22, (pz + summit.elevation * 0.87) * 0.22]);
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array([...uv, ...uv]), 2));
    chip.add(new Mesh(geometry, new MeshLambertMaterial({ color: 0xddcaae, map: surfaces.stone })));
    return { chip, x: chip.position.x, z: chip.position.z };
  });
  const hatch = physics.box(summit.at[0], summit.elevation - 0.12, summit.at[1], 4.55, 0.24, 4.5);
  const portal = joint(group, 'cave-mouth', 50, 0, 23.55);
  for (const side of [-1, 1]) {
    const stone = part(portal, 'rock', 0x929c94, side * 1.49, 1.04, 0.12, 0.98, 1.42, 0.98, surfaces.stone);
    stone.rotation.z = -0.34 * side;
    portalRockCollider(physics, stone);
  }
  const lintel = part(portal, 'rock', 0xaab0a1, 0, 2.14, -0.08, 1.66, 0.72, 0.91, surfaces.stone);
  lintel.rotation.y = 0.34;
  portalRockCollider(physics, lintel);
  const entrance = part(portal, 'box', 0x303741, 0, 0.91, 0.18, 2.34, 1.82, 0.14);
  const boulders = [-1, 1].map(side => {
    const closedX = side * 0.58;
    const mesh = part(portal, 'rock', 0x929c94, closedX, 0.76, 0.72, 0.94, 1.07, 0.59, surfaces.stone);
    return { mesh, collider: portalRockCollider(physics, mesh), closedX, openX: side * 1.76 };
  });
  return {
    group,
    update(open: boolean, collapse: number | null) {
      hatch.setEnabled(!open);
      entrance.visible = open;
      for (const { mesh, collider, closedX, openX } of boulders) {
        const x = open ? openX : closedX;
        if (mesh.position.x === x) continue;
        mesh.position.x = x;
        collider.setTranslation({ x: x - closedX, y: 0, z: 0 });
      }
      intact.visible = !open || collapse !== null && collapse < 0.42;
      shaft.visible = open;
      lid.visible = collapse !== null && collapse >= 0.42;
      const step = collapse === null ? 0 : Math.max(0, collapse - 0.54);
      fragments.forEach(({ chip, x, z }, i) => {
        if (!lid.visible) return;
        const shake = collapse === null ? 0 : Math.sin(collapse * 39 + i * 13) * 0.021;
        chip.position.set(x * (1 + step * 0.38), shake - step * step * (7.7 + (i % 4) * 1.5), z * (1 + step * 0.38));
        chip.rotation.set(step * (0.5 + i * 0.22), step * i * 0.18, step * (i % 2 ? 1 : -1) * 0.91);
      });
    },
  };
}

