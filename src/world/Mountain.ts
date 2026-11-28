import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import type { Group } from 'three';
import { ledges, peakRings, summit, summitHole, terraceOutline } from '../content/mountain';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { bake } from './Batch';
import { joint, part } from './Models';
import { surfaces } from './Textures';

const material = new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone });
type Ring = { outline: ReturnType<typeof terraceOutline>; y: number };

function rockCollider(physics: PhysicsWorld, camera: Group, rings: Ring[], convex: boolean, cliff: boolean, hole = false) {
  const count = rings[0].outline.length;
  const points = rings.flatMap(({ outline, y }) => outline.flatMap(([x, z]) => [x, y, z]));
  const indices: number[] = [];
  if (hole) {
    for (const [x, z] of terraceOutline(summit, false, summitHole)) points.push(x, summit.elevation, z);
  }
  for (let layer = 0; layer < rings.length - 1; layer++) {
    for (let i = 0; i < count; i++) {
      const lower = layer * count, upper = lower + count, next = (i + 1) % count;
      indices.push(lower + i, upper + i, lower + next, lower + next, upper + i, upper + next);
    }
  }
  const wallCount = indices.length, top = (rings.length - 1) * count;
  if (hole) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      indices.push(top + i, top + count + i, top + next, top + next, top + count + i, top + count + next);
    }
  } else {
    for (let i = 1; i < count - 1; i++) indices.push(top, top + i + 1, top + i);
  }
  const vertices = new Float32Array(points);
  if (hole) {
    physics.terrainBody(vertices, new Uint32Array(indices.slice(0, wallCount)), false, true);
    physics.terrainBody(vertices, new Uint32Array(indices.slice(wallCount)), false);
  } else physics.terrainBody(vertices, new Uint32Array(indices), convex, cliff);

  // Orbit rays only need the walkable silhouettes, so they can skip the detailed visible mesh.
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  camera.add(new Mesh(geometry, material));
}

const stone = new Color(0xaea899), slate = new Color(0x849497), seam = new Color(0x807c75);
const moss = new Color(0x83a365), bareTop = new Color(0xcbbd9d);
const summitTint = 0xc8bd9c;

function mountainSkin(tiers: Ring[], shelves: Ring[][]) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], faces: number[] = [];
  const append = (x: number, y: number, z: number, tone: Color) => {
    const vertex = positions.length / 3;
    positions.push(x, y, z);
    colors.push(tone.r, tone.g, tone.b);
    uv.push((x + y * 0.51) * 0.18, (z + y * 0.72) * 0.18);
    return vertex;
  };
  const connect = (lower: number[], upper: number[]) => {
    for (let i = 0; i < lower.length; i++) {
      const next = (i + 1) % lower.length;
      faces.push(lower[i], upper[i], lower[next], lower[next], upper[i], upper[next]);
    }
  };
  const triangulate = (rim: number[]) => {
    for (let i = 1; i < rim.length - 1; i++) faces.push(rim[0], rim[i + 1], rim[i]);
  };
  const ringAt = (tier: Ring, y: number, tone: Color) => tier.outline.map(([x, z]) => append(x, y, z, tone));
  const tone = new Color();
  const [cx, cz] = summit.at;
  const divisions = 5;
  const columns = tiers[0].outline.length * divisions;
  const strata = [0, 0.24, 0.56, 0.65, 0.82];
  const rows: number[][] = [];
  for (let band = 0; band < tiers.length - 1; band++) {
    const low = tiers[band], high = tiers[band + 1];
    for (const [layer, fraction] of strata.entries()) {
      const row = [];
      for (let j = 0; j < columns; j++) {
        const side = Math.floor(j / divisions), next = (side + 1) % low.outline.length;
        const u = (j % divisions) / divisions, a = j / columns * Math.PI * 2;
        const wrinkle = Math.sin(a * 3 + band * 0.72) * 0.16 + Math.sin(a * 7 + band * 1.08) * 0.063;
        const t = fraction + Math.sin(fraction * Math.PI) * wrinkle;
        const [lx, lz] = low.outline[side], [rx, rz] = low.outline[next];
        const [ux, uz] = high.outline[side], [vx, vz] = high.outline[next];
        // Sample the same two triangles as the collision surface before sculpting the rock face inward.
        const x = u + t <= 1 ? lx + (rx - lx) * u + (ux - lx) * t
          : vx + (ux - vx) * (1 - u) + (rx - vx) * (1 - t);
        const z = u + t <= 1 ? lz + (rz - lz) * u + (uz - lz) * t
          : vz + (uz - vz) * (1 - u) + (rz - vz) * (1 - t);
        const y = low.y + (high.y - low.y) * t;
        const fold = (0.5 + 0.5 * Math.sin(a * 9 + band * 0.85 + t)) ** 2;
        const groove = layer === 2 ? 0.19 : layer === 3 ? 0.02 : 0.09;
        const inset = (fold * 0.42 + groove) * Math.min(1, (summit.elevation - y) / 1.35);
        const scale = 1 - inset / Math.hypot(x - cx, z - cz);
        const damp = 0.5 + 0.5 * Math.sin(a * 5.0 - band * 0.79 + t);
        tone.copy(stone).lerp(slate, 0.15 + fold * 0.49);
        if (layer === 2) tone.lerp(seam, 0.67);
        if (layer === 3) tone.lerp(bareTop, 0.34);
        if (band === 0 || (layer < 2 && damp > 0.62)) tone.lerp(moss, damp * (band === 0 ? 0.77 : 0.42));
        row.push(append(cx + (x - cx) * scale, y, cz + (z - cz) * scale, tone));
      }
      if (rows.length) connect(rows[rows.length - 1], row);
      rows.push(row);
    }
  }

  const outer = tiers[tiers.length - 1];
  const rim = outer.outline.flatMap(([x, z], i) => {
    const [nx, nz] = outer.outline[(i + 1) % outer.outline.length];
    return Array.from({ length: divisions }, (_, j) => append(x + (nx - x) * j / divisions, outer.y,
      z + (nz - z) * j / divisions, bareTop));
  });
  connect(rows[rows.length - 1], rim);
  const opening = terraceOutline(summit, false, summitHole);
  const inner = opening.flatMap(([x, z], i) => {
    const [nx, nz] = opening[(i + 1) % opening.length];
    return Array.from({ length: divisions }, (_, j) => append(x + (nx - x) * j / divisions,
      outer.y, z + (nz - z) * j / divisions, bareTop));
  });
  connect(rim, inner);

  function cliffInset(x: number, y: number, z: number) {
    const upper = tiers.findIndex(tier => tier.y >= y);
    const low = tiers[upper - 1], high = tiers[upper];
    const t = (y - low.y) / (high.y - low.y);
    const dx = x - cx, dz = z - cz;
    let scale = 1;
    for (let side = 0; side < low.outline.length; side++) {
      const next = (side + 1) % low.outline.length;
      const ax = low.outline[side][0] + (high.outline[side][0] - low.outline[side][0]) * t - cx;
      const az = low.outline[side][1] + (high.outline[side][1] - low.outline[side][1]) * t - cz;
      const bx = low.outline[next][0] + (high.outline[next][0] - low.outline[next][0]) * t - cx;
      const bz = low.outline[next][1] + (high.outline[next][1] - low.outline[next][1]) * t - cz;
      const ex = bx - ax, ez = bz - az, normal = ez * dx - ex * dz;
      if (normal > 0) scale = Math.min(scale, (ez * ax - ex * az) / normal);
    }
    return Math.max(0, scale - 0.63 / Math.hypot(dx, dz));
  }

  // Each landing keeps its rim. The face spreads into the cliff below it like a rock rib.
  const buttresses: { at: number; blend: number }[] = [];
  for (const [i, [, lip, top]] of shelves.entries()) {
    const [lx, lz] = ledges[i].at;
    const bands = [
      { drop: 2.60, spread: 1.42, exposure: 0, tint: tone.copy(stone).lerp(slate, 0.39).getHex() },
      { drop: 1.04, spread: 1.24, exposure: 0.37, tint: tone.copy(stone).lerp(slate, 0.24).getHex() },
      { drop: 0.36, spread: 1.09, exposure: 0.78, tint: tone.copy(stone).lerp(moss, 0.23).getHex() },
    ];
    const ribs = bands.map(({ drop, spread, exposure, tint }) => lip.outline.map(([x, z], j) => {
      const y = Math.max(-0.17, top.y - drop + 0.14 * Math.sin(i * 1.6 + j * 1.9));
      const wx = lx + (x - lx) * spread, wz = lz + (z - lz) * spread;
      const inset = cliffInset(wx, y, wz);
      const scale = inset + (1 - inset) * exposure;
      const at = append(cx + (wx - cx) * scale, y, cz + (wz - cz) * scale, tone.setHex(tint));
      buttresses.push({ at, blend: 0.85 });
      return at;
    }));
    const shoulder = ringAt(lip, lip.y, tone.copy(stone).lerp(moss, 0.21));
    shoulder.forEach(at => buttresses.push({ at, blend: 0.68 }));
    const landing = ringAt(top, top.y, bareTop);
    const flatTop = ringAt(top, top.y, bareTop);
    ribs.push(shoulder, landing);
    for (let band = 1; band < ribs.length; band++) connect(ribs[band - 1], ribs[band]);
    triangulate(flatTop);
  }

  // Fine cracks follow short runs of the existing rock faces and taper to a point.
  const fissure = new Color(0x6c756e);
  for (let crack = 0; crack < 18; crack++) {
    const start = 1 + crack * 11 % (rows.length - 6);
    const column = (7 + crack * 13) % columns;
    const points = Array.from({ length: 4 }, (_, i) => {
      const row = rows[start + i], index = row[(column + Math.floor(i / 2)) % columns] * 3;
      return new Vector3(positions[index], positions[index + 1], positions[index + 2]);
    });
    const strips = points.map(({ x, y, z }, i) => {
      const dx = x - cx, dz = z - cz, length = Math.hypot(dx, dz);
      const width = i === 0 || i === points.length - 1 ? 0.002 : 0.044 + crack % 4 * 0.012;
      return [-1, 1].map(side => append(x + (dx * 0.051 + dz * width * side) / length,
        y, z + (dz * 0.051 - dx * width * side) / length, fissure));
    });
    for (let i = 1; i < strips.length; i++) {
      const [a, b] = strips[i - 1], [c, d] = strips[i];
      faces.push(b, c, a, d, c, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const normal = new Vector3(), radial = new Vector3();
  for (const { at, blend } of buttresses) {
    radial.set(positions[at * 3] - cx, 0, positions[at * 3 + 2] - cz).normalize();
    radial.y = 0.14;
    normal.fromBufferAttribute(normals, at).lerp(radial, blend).normalize();
    normals.setXYZ(at, normal.x, normal.y, normal.z);
  }
  const mesh = new Mesh(geometry, material);
  mesh.name = 'layered-cedar-peak';
  return mesh;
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
  const surface = new Mesh(geometry, new MeshLambertMaterial({ color: summitTint, map: surfaces.stone }));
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
  const camera = joint(group, 'cedar-peak-camera');
  camera.visible = false;
  const tiers = peakRings.map(ring => ({ outline: terraceOutline(ring), y: ring.elevation }));
  rockCollider(physics, camera, tiers.slice(0, 2), true, true);
  rockCollider(physics, camera, tiers.slice(1), false, true, true);
  const shelves = ledges.map(ledge => {
    const inward = ledge.angle ?? 0;
    const foot = { ...ledge, at: [
      ledge.at[0] - Math.sin(inward) * 1.12, ledge.at[1] - Math.cos(inward) * 1.12,
    ] as const };
    const rings = [
      { outline: terraceOutline(foot, true, 0.65), y: ledge.elevation - 0.69 },
      { outline: terraceOutline(ledge, true, 1.015), y: ledge.elevation - 0.065 },
      { outline: terraceOutline(ledge, true), y: ledge.elevation },
    ];
    rockCollider(physics, camera, rings, true, false);
    return rings;
  });
  group.add(mountainSkin(tiers, shelves));

  const trim = joint(root, 'cedar-peak-talus');
  for (const [i, [x, z]] of [[46.9, 8.8], [48.7, 5.65], [50.8, 5.15], [52.05, 6.95],
    [54.15, 8.5], [52.4, 11.2], [49.7, 12.45], [47.05, 10.9]].entries()) {
    for (let blade = 0; blade < 4; blade++) {
      const grass = part(trim, 'leaf', blade % 2 ? 0xa2ad70 : 0x849958,
        x + Math.sin(blade * 2.2 + i) * 0.13, summit.elevation + 0.10, z + Math.cos(blade * 2.2) * 0.13,
        0.028, 0.13 + blade * 0.023, 0.043);
      grass.rotation.set(blade * 0.12 - 0.18, i * 0.7, 0.18 - blade * 0.14);
    }
  }
  const [sx, sz] = summit.at;
  for (const [i, [x, z]] of [[46.4, 7.9], [47.9, 5.8], [50.2, 4.9], [53.05, 6.55], [54.08, 9.3],
    [52.4, 11.8], [49.5, 12.8], [47.1, 11.2]].entries()) {
    const reach = 0.37 + 0.16 * (i % 3), y = summit.elevation;
    const cover = part(trim, 'leaf', i % 3 === 0 ? 0xa3ad76 : 0x9fa56e, x, y - 0.029, z,
      reach, 0.065, reach * 0.68);
    cover.rotation.y = i * 2.4;
    const pebble = part(trim, 'rock', i % 2 ? 0xada791 : 0x918e82,
      x + 0.24, y + 0.023, z - 0.14, 0.12 + i % 3 * 0.06, 0.075, 0.15);
    pebble.rotation.y = i * 0.83;
  }
  for (let i = 0; i < 23; i++) {
    const angle = (i * 2.399963) % (Math.PI * 2);
    const x = sx + Math.cos(angle) * (13.4 + (i % 5) * 0.47);
    const z = sz + Math.sin(angle) * (13.3 + (i % 3) * 0.58);
    if (z > 22.5 && Math.abs(x - sx) < 3.7 || x < 39 && z > 1 && z < 7.2) continue;
    const size = 0.14 + (i % 4) * 0.095;
    const chip = part(trim, 'rock', i % 3 ? 0xa29d8b : 0x8d9a80,
      x, size * 0.12, z, size * 1.35, size * 0.58, size);
    chip.rotation.set(0.15, angle, -0.18);
    if (i % 2) part(trim, 'leaf', 0x819d63, x - size, 0.01, z + size * 0.4, size * 1.4, 0.048, size * 1.2);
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
    chip.add(new Mesh(geometry, new MeshLambertMaterial({ color: summitTint, map: surfaces.stone })));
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
    cameraObstacles: [camera, intact, shaft, lid, portal],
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

