import { BufferAttribute, BufferGeometry, Color, DoubleSide, IcosahedronGeometry, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Vector3 } from 'three';
import type { Group } from 'three';
import { ledges, mountainFaceDivisions, mouthColumn, peakRings, summit, summitDropAt, summitHole, terraceOutline } from '../content/mountain';
import { caveMouth, cavePassageRows, forestOpening, forestOutward, forestRecessDepth } from '../content/cave';
import type { Point } from '../content/types';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { bake } from './Batch';
import { cavePassagePane } from './CavePassage';
import type { VegetationExclusion } from './Environment';
import { bloom, joint, part } from './Models';
import { surfaces } from './Textures';

const material = new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone });
const cameraSurface = new MeshBasicMaterial({ side: DoubleSide });
type Ring = { outline: ReturnType<typeof terraceOutline>; y: number };

const stone = new Color(0xc0a895), slate = new Color(0x9194a2), seam = new Color(0x857a86);
const moss = new Color(0x91aa78), bareTop = new Color(0xe4cba9);
const summitSurface = new MeshLambertMaterial({ color: 0xd0bb97, map: surfaces.stone, flatShading: true });
const summitY = summit.elevation + 0.009;
const fractureStart = 0.055;
const summitUV = ([x, z]: Point) => [(x + summit.elevation * 0.48) * 0.22, (z + summit.elevation * 0.87) * 0.22];

function mountainSkin(tiers: Ring[], shelves: Ring[][], physics: PhysicsWorld, camera: Group) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], faces: number[] = [];
  const append = (x: number, y: number, z: number, tone: Color) => {
    const vertex = positions.length / 3;
    positions.push(x, y, z);
    colors.push(tone.r, tone.g, tone.b);
    uv.push((x + y * 0.51) * 0.18, (z + y * 0.72) * 0.18);
    return vertex;
  };
  const connect = (lower: number[], upper: number[], gap = -1) => {
    for (let i = 0; i < lower.length; i++) {
      if (i === gap) continue;
      const next = (i + 1) % lower.length;
      if (lower[i] !== lower[next]) faces.push(lower[i], upper[i], lower[next]);
      if (upper[i] !== upper[next]) faces.push(lower[next], upper[i], upper[next]);
    }
  };
  const triangulate = (rim: number[]) => {
    for (let i = 1; i < rim.length - 1; i++) faces.push(rim[0], rim[i + 1], rim[i]);
  };
  const ringAt = (tier: Ring, y: number, tone: Color) => tier.outline.map(([x, z]) => append(x, y, z, tone));
  const tone = new Color();
  const [cx, cz] = summit.at;
  const divisions = mountainFaceDivisions;
  const columns = tiers[0].outline.length * divisions;
  const strata = [0, 0.24, 0.56, 0.65, 0.82];
  const rows: number[][] = [];
  const wallProfile: { vertex: number; x: number; z: number }[] = [];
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
        tone.copy(stone).lerp(slate, 0.13 + fold * 0.52);
        if (layer === 2) tone.lerp(seam, 0.23 + damp * 0.11);
        if (layer === 3) tone.lerp(bareTop, 0.19);
        if (band === 0 || (layer < 2 && damp > 0.72)) tone.lerp(moss, damp * (band === 0 ? 0.74 : 0.33));
        const vertex = append(cx + (x - cx) * scale, y, cz + (z - cz) * scale, tone);
        row.push(vertex);
        if (band > 0 || Math.abs(j - mouthColumn) > 2) {
          // Remove sculpted grooves from the collision wall so a fall cannot catch on a fold.
          const wallScale = 1 - 0.28 * Math.min(1, (summit.elevation - y) / 1.35) / Math.hypot(x - cx, z - cz);
          wallProfile.push({ vertex, x: cx + (x - cx) * wallScale, z: cz + (z - cz) * wallScale });
        }
      }
      if (rows.length) {
        const previous = rows[rows.length - 1];
        const atMouth = band === 0 && layer > 0 || band === 1 && layer === 0;
        connect(previous, row, atMouth ? mouthColumn : -1);
      }
      rows.push(row);
    }
  }

  // Sculpt the lip into the same vertices and collision surface as the surrounding cliff.
  const lipLeft: number[] = [], lipRight: number[] = [];
  const [outX, outZ] = forestOutward;
  for (const [layer, [edgeA, edgeB]] of cavePassageRows.entries()) {
    const left = rows[layer][mouthColumn], right = rows[layer][mouthColumn + 1];
    const point = ([side, y, depth]: readonly number[]) => {
      tone.fromArray(colors, left * 3).lerp(new Color().fromArray(colors, right * 3), 0.5 - side / 2.25);
      return append(forestOpening[0] + outZ * side + outX * depth, y,
        forestOpening[1] - outX * side + outZ * depth, tone);
    };
    const lowerLeft = lipLeft.at(-1), lowerRight = lipRight.at(-1);
    const a = point(edgeA), b = point(edgeB);
    if (lowerLeft !== undefined && lowerRight !== undefined) {
      const previous = rows[layer - 1];
      faces.push(previous[mouthColumn], left, lowerLeft, lowerLeft, left, a,
        lowerRight, b, previous[mouthColumn + 1], previous[mouthColumn + 1], b, right);
    }
    lipLeft.push(a); lipRight.push(b);
  }
  const lintel = rows[cavePassageRows.length - 1], aboveLintel = rows[cavePassageRows.length];
  const leftCorner = lipLeft.at(-1)!, rightCorner = lipRight.at(-1)!;
  const upperLeft = aboveLintel[mouthColumn], upperRight = aboveLintel[mouthColumn + 1];
  faces.push(lintel[mouthColumn], upperLeft, leftCorner, leftCorner, upperLeft, rightCorner,
    rightCorner, upperLeft, upperRight, rightCorner, upperRight, lintel[mouthColumn + 1]);
  const openingLip = [...lipLeft, ...lipRight.reverse()];
  const throat = openingLip.map((vertex, i) => {
    const [x, y, z] = positions.slice(vertex * 3, vertex * 3 + 3);
    const side = (x - forestOpening[0]) * outZ - (z - forestOpening[1]) * outX;
    tone.setHex(0x605c50).lerp(seam, 0.12 + (i % 3) * 0.11);
    return append(forestOpening[0] + outZ * side - outX * forestRecessDepth, y,
      forestOpening[1] - outX * side - outZ * forestRecessDepth, tone);
  });
  for (let i = 0; i < openingLip.length; i++) {
    const next = (i + 1) % openingLip.length;
    faces.push(openingLip[i], openingLip[next], throat[i], openingLip[next], throat[next], throat[i]);
  }

  const outer = tiers[tiers.length - 1];
  const rim = outer.outline.flatMap(([x, z], i) => {
    const [nx, nz] = outer.outline[(i + 1) % outer.outline.length];
    return Array.from({ length: divisions }, (_, j) => append(x + (nx - x) * j / divisions, outer.y,
      z + (nz - z) * j / divisions, bareTop));
  });
  connect(rows[rows.length - 1], rim);
  const rockFaces = faces.slice();
  const cameraFaces = rockFaces.slice();
  const opening = terraceOutline(summit, false, summitHole);
  const inner = opening.flatMap(([x, z], i) => {
    const [nx, nz] = opening[(i + 1) % opening.length];
    return Array.from({ length: divisions }, (_, j) => append(x + (nx - x) * j / divisions,
      outer.y, z + (nz - z) * j / divisions, bareTop));
  });
  let start = faces.length;
  connect(rim, inner);
  const topFaces = faces.slice(start);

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
  const shelfFaces: { start: number; count: number; ribs: number[][]; index: number }[] = [];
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
      return append(cx + (wx - cx) * scale, y, cz + (wz - cz) * scale, tone.setHex(tint));
    }));
    const shoulder = ringAt(lip, lip.y, tone.copy(stone).lerp(moss, 0.31));
    const landing = ringAt(top, top.y, bareTop);
    const flatTop = ringAt(top, top.y, bareTop);
    ribs.push(shoulder, landing);
    start = faces.length;
    for (let band = 1; band < ribs.length; band++) connect(ribs[band - 1], ribs[band]);
    shelfFaces.push({ start, count: faces.length - start, ribs, index: i });
    for (let face = start; face < faces.length; face++) cameraFaces.push(faces[face]);
    start = faces.length;
    triangulate(flatTop);
    for (let face = start; face < faces.length; face++) cameraFaces.push(faces[face]);
    // Keep the landing and its short shoulder on one solid hull. The long decorative
    // buttress lies behind it and does not obstruct the fall between landings.
    const hull = [...ribs[2], ...shoulder, ...landing].flatMap(vertex => positions.slice(vertex * 3, vertex * 3 + 3));
    physics.terrainBody(new Float32Array(hull), new Uint32Array(0), true);
  }

  const solidVertices = new Float32Array(positions);
  const wallVertices = solidVertices.slice();
  for (const { vertex, x, z } of wallProfile) {
    wallVertices[vertex * 3] = x;
    wallVertices[vertex * 3 + 2] = z;
  }
  physics.terrainBody(wallVertices, new Uint32Array(rockFaces), false, true);
  physics.terrainBody(solidVertices, new Uint32Array(topFaces), false);
  // The camera uses a coarse copy of the walls and skips decorative cracks.
  const cameraWall = new BufferGeometry();
  cameraWall.setAttribute('position', new BufferAttribute(solidVertices, 3));
  cameraWall.setIndex([...cameraFaces, ...topFaces]);
  camera.add(new Mesh(cameraWall, cameraSurface));

  // Bevel only the visible side of each ledge. Physics and the flat landing retain their original vertices.
  const ledgeTone = new Color();
  for (const { start, count, ribs, index } of shelfFaces.reverse()) {
    faces.splice(start, count);
    const rounded = ribs.map((ring, band) => ring.flatMap((vertex, corner) => {
      const offset = vertex * 3;
      if (band === ribs.length - 1) return [vertex, vertex];
      const blend = [0.19, 0.24, 0.22, 0.14][band];
      return [-1, 1].map(side => {
        const neighbor = ring[(corner + side + ring.length) % ring.length] * 3;
        const [x, y, z] = [0, 1, 2].map(axis => MathUtils.lerp(positions[offset + axis], positions[neighbor + axis], blend));
        tone.fromArray(colors, offset).lerp(ledgeTone.fromArray(colors, neighbor), blend);
        if (band === 3) {
          const patch = MathUtils.smoothstep(Math.sin(index * 2.4 + corner * 1.37 + side * 0.23), -0.22, 0.95);
          tone.lerp(bareTop, 0.25).lerp(moss, patch * 0.67);
        }
        const at = append(x, y, z, tone);
        buttresses.push({ at, blend: band === 3 ? 0.22 : 0.55 });
        return at;
      });
    }));
    for (let band = 1; band < rounded.length; band++) {
      connect(rounded[band - 1], rounded[band]);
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
  const count = outline.length;
  const vertices = [...outline, ...terraceOutline(summit, false, summitHole)];
  const geometry = new BufferGeometry();
  const points = vertices.flatMap(([x, z]) => [x, summitY, z]);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(vertices.flatMap(summitUV)), 2));
  const faces: number[] = [];
  // Keep the rim in the same draw call when the centre breaks into moving slabs.
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    faces.push(i, count + i, next, next, count + i, count + next);
  }
  const rimCount = faces.length;
  for (let i = 1; i < count - 1; i++) faces.push(count, count + i + 1, count + i);
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  const surface = new Mesh(geometry, summitSurface);
  surface.name = 'summit-floor';
  root.add(surface);
  return (intact: boolean) => geometry.setDrawRange(0, intact ? faces.length : rimCount);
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

function summitDebris(root: Group) {
  const [sx, sz] = summit.at;
  const lid = joint(root, 'summit-cap', sx, summitY, sz);
  const rim = terraceOutline(summit, false, summitHole);
  const split: Point = [sx - 0.34, sz + 0.24];
  const seam = rim.map(([x, z], i): Point => {
    const radius = 0.48 + Math.sin(i * 4.7) * 0.13;
    return [MathUtils.lerp(split[0], x, radius), MathUtils.lerp(split[1], z, radius)];
  });
  const tiles = rim.flatMap((point, i) => {
    const n = (i + 1) % rim.length;
    return [[split, seam[i], seam[n]], [seam[i], point, rim[n], seam[n]]];
  });
  const fragments = tiles.map((corners, i) => {
    const count = corners.length;
    const x = corners.reduce((total, point) => total + point[0] - sx, 0) / count;
    const z = corners.reduce((total, point) => total + point[1] - sz, 0) / count;
    const chip = joint(lid, 'fracture', x, 0, z);
    const top = corners.flatMap(([px, pz]) => [px - sx - x, 0, pz - sz - z]);
    const bottom = top.map((value, n) => n % 3 === 1 ? -0.26 - (i * 3 + n * 2) % 7 * 0.046 : value * 0.84);
    const geometry = new BufferGeometry();
    const faces: number[] = [];
    for (let n = 1; n < count - 1; n++) faces.push(0, n + 1, n, count, count + n, count + n + 1);
    for (let n = 0; n < count; n++) {
      const next = (n + 1) % count;
      faces.push(n, next, count + n, next, count + next, count + n);
    }
    const uv = corners.flatMap(summitUV);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([...top, ...bottom]), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array([...uv, ...uv]), 2));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const surface = summitSurface.clone();
    chip.add(new Mesh(geometry, surface));
    // The core gives way first. Fragments at the lip hang on briefly, then tip inward.
    const delay = (i * 11 % 13) / 12;
    const breaksAt = summitDropAt + (i % 2 ? delay * 0.18 : -0.12 + delay * 0.10);
    return { chip, x, z, surface, breaksAt };
  });
  const shape = new IcosahedronGeometry(1, 0);
  const rubble = new InstancedMesh(shape, new MeshLambertMaterial({ color: 0x9a907a, flatShading: true }), 26);
  const dustMaterial = new MeshBasicMaterial({ color: 0xc9bca1, transparent: true, depthWrite: false });
  const dust = new InstancedMesh(shape, dustMaterial, 19);
  rubble.name = 'loose-stone'; dust.name = 'limestone-dust';
  rubble.frustumCulled = dust.frustumCulled = false;
  root.add(rubble, dust);
  const body = new Object3D();

  return (time: number | null) => {
    lid.visible = time !== null && time >= fractureStart;
    rubble.visible = dust.visible = time !== null && time >= 0.18 && time < 1.6;
    if (time === null) return;
    for (const [i, { chip, x, z, surface, breaksAt }] of fragments.entries()) {
      const split = MathUtils.smoothstep(time, fractureStart + i % 5 * 0.021, breaksAt);
      const drop = Math.max(0, time - breaksAt);
      const depth = drop * ((i % 2 ? 0.8 : 2.3) + drop * (8.3 + i % 4 * 0.46));
      const drift = 1 + split * 0.025 - drop * (i % 2 ? 0.36 : 0.06);
      const tilt = split * 0.065 + drop * (1.2 + i % 5 * 0.36);
      chip.scale.setScalar(1 - split * (0.045 + i % 3 * 0.025));
      chip.position.set(x * drift, Math.sin(time * 52 + i * 1.7) * split * 0.024 - depth, z * drift);
      chip.rotation.set(-z * tilt, drop * (i % 2 ? 1 : -1) * 0.62, x * tilt);
      surface.color.copy(summitSurface.color).multiplyScalar(1 - 0.96 * MathUtils.smoothstep(depth, 0, 4.5));
    }
    if (!rubble.visible) return;
    for (let i = 0; i < rubble.count; i++) {
      const angle = i * 2.39996, radius = 0.58 + (i * 11 % 19) * 0.063;
      const launch = (i % 3 ? summitDropAt - 0.05 : 0.18) + (i * 7 % 19) * 0.008;
      const age = Math.max(0, time - launch);
      const size = time < launch ? 0 : (0.03 + i % 5 * 0.023) * (1 - MathUtils.smoothstep(age, 0.62, 1));
      const drift = radius + age * (i % 2 ? 0.62 : -0.49);
      body.position.set(sx + Math.sin(angle) * drift, summit.elevation - 0.04 + age * (1.8 + i % 4 * 0.65) - 8.5 * age ** 2,
        sz + Math.cos(angle) * drift);
      body.rotation.set(i + age * 4, i * 1.4 - age * 3, age * 2 + i * 0.7);
      body.scale.set(size * 1.27, size * 0.64, size);
      body.updateMatrix(); rubble.setMatrixAt(i, body.matrix);
    }
    rubble.instanceMatrix.needsUpdate = true;
    dustMaterial.opacity = MathUtils.smoothstep(time, 0.19, 0.53) * (1 - MathUtils.smoothstep(time, 0.68, 1.46)) * 0.21;
    for (let i = 0; i < dust.count; i++) {
      const age = Math.max(0, time - 0.19 - i % 5 * 0.053), angle = i * 2.39;
      const radius = 1.02 + i % 6 * 0.165 + age * 0.62;
      body.position.set(sx + Math.sin(angle) * radius, summit.elevation - 0.09 + age * (0.92 + i % 4 * 0.22) - age ** 2 * 0.84,
        sz + Math.cos(angle) * radius);
      const size = age * (0.48 + (i * 7 % 5) * 0.12);
      body.scale.set(size * 1.56, size * 0.64, size);
      body.updateMatrix(); dust.setMatrixAt(i, body.matrix);
    }
    dust.instanceMatrix.needsUpdate = true;
  };
}

export function cedarPeak(root: Group, physics: PhysicsWorld, excluded: VegetationExclusion) {
  const group = joint(root, 'cedar-peak');
  const camera = joint(group, 'cedar-peak-camera');
  camera.visible = false;
  const tiers = peakRings.map(ring => ({ outline: terraceOutline(ring), y: ring.elevation }));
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
    return rings;
  });
  group.add(mountainSkin(tiers, shelves, physics, camera));

  const trim = joint(root, 'cedar-peak-talus');
  for (const [i, ledge] of ledges.entries()) {
    const rim = terraceOutline(ledge, true);
    const corner = rim[i % 2 ? 3 : 4];
    const y = ledge.elevation;
    for (let j = 0; j < 3; j++) {
      const t = 0.09 + 0.12 * j;
      const x = MathUtils.lerp(corner[0], ledge.at[0], t);
      const z = MathUtils.lerp(corner[1], ledge.at[1], t);
      if (excluded(x, z, 0.18, y)) continue;
      const blade = part(trim, 'leaf', j % 2 ? 0xa2b24e : 0x809944, x, y + 0.066, z, 0.047, 0.14, 0.061);
      blade.rotation.set(0.13 * j, i * 0.73, 0.20 - j * 0.20);
      if (j === 1 && i % 2 === 0) {
        part(trim, 'cylinder', 0x859e53, x + 0.10, y + 0.107, z, 0.014, 0.21, 0.014);
        bloom(trim, x + 0.10, y + 0.215, z, 0xfff0d7, 0.073);
      }
    }
  }
  for (const [i, [x, z]] of [[46.9, 8.8], [48.7, 5.65], [50.8, 5.15], [52.05, 6.95],
    [54.15, 8.5], [52.4, 11.2], [49.7, 12.45], [47.05, 10.9]].entries()) {
    for (let blade = 0; blade < 4; blade++) {
      const gx = x + Math.sin(blade * 2.2 + i) * 0.13, gz = z + Math.cos(blade * 2.2) * 0.13;
      if (excluded(gx, gz, 0.08, summit.elevation)) continue;
      const grass = part(trim, 'leaf', blade % 2 ? 0xa2ad70 : 0x849958,
        gx, summit.elevation + 0.10, gz,
        0.028, 0.13 + blade * 0.023, 0.043);
      grass.rotation.set(blade * 0.12 - 0.18, i * 0.7, 0.18 - blade * 0.14);
    }
  }
  const [sx, sz] = summit.at;
  for (const [i, [x, z]] of [[46.4, 7.9], [47.9, 5.8], [50.2, 4.9], [53.05, 6.55], [54.08, 9.3],
    [52.4, 11.8], [49.5, 12.8], [47.1, 11.2]].entries()) {
    const reach = 0.37 + 0.16 * (i % 3), y = summit.elevation;
    if (!excluded(x, z, reach, y)) {
      const cover = part(trim, 'leaf', i % 3 === 0 ? 0xa3ad76 : 0x9fa56e, x, y - 0.029, z, reach, 0.065, reach * 0.68);
      cover.rotation.y = i * 2.4;
    }
    const pebble = part(trim, 'rock', i % 2 ? 0xada791 : 0x918e82,
      x + 0.24, y + 0.023, z - 0.14, 0.12 + i % 3 * 0.06, 0.075, 0.15);
    pebble.rotation.y = i * 0.83;
  }
  for (let i = 0; i < 23; i++) {
    const angle = (i * 2.399963) % (Math.PI * 2);
    const x = sx + Math.cos(angle) * (13.4 + (i % 5) * 0.47);
    const z = sz + Math.sin(angle) * (13.3 + (i % 3) * 0.58);
    if (Math.hypot(x - forestOpening[0], z - forestOpening[1]) < 2.1 || x < 39 && z > 1 && z < 7.2) continue;
    const size = 0.14 + (i % 4) * 0.095;
    const chip = part(trim, 'rock', i % 3 ? 0xa29d8b : 0x8d9a80,
      x, size * 0.12, z, size * 1.35, size * 0.58, size);
    chip.rotation.set(0.15, angle, -0.18);
    if (i % 2 && !excluded(x - size, z + size * 0.4, size * 1.4)) {
      part(trim, 'leaf', 0x819d63, x - size, 0.01, z + size * 0.4, size * 1.4, 0.048, size * 1.2);
    }
  }
  bake(trim, true);
  const updateFloor = summitFloor(group);
  const shaft = mountainShaft(group);
  const updateDebris = summitDebris(group);
  const hatch = physics.box(summit.at[0], summit.elevation - 0.12, summit.at[1], 4.55, 0.24, 4.5);
  const portal = joint(group, 'cave-mouth', forestOpening[0], 0, forestOpening[1]);
  portal.rotation.y = caveMouth.facing;
  const pane = cavePassagePane();
  const entrance = new Mesh(pane, new MeshBasicMaterial({ color: 0x242831 }));
  entrance.name = 'cave-aperture';
  entrance.position.z = -forestRecessDepth;
  const cameraStop = new Mesh(pane, cameraSurface);
  cameraStop.visible = false;
  cameraStop.position.z = entrance.position.z;
  const backStop = part(portal, 'box', 0x242831, 0, 1.13, -forestRecessDepth - 0.06, 2.29, 2.36, 0.13);
  backStop.visible = false;
  portalRockCollider(physics, backStop);
  const seal = new Mesh(pane, new MeshLambertMaterial({ color: 0x969684 }));
  seal.position.z = -0.54;
  const sealStop = part(portal, 'box', 0x969684, 0, 1.08, seal.position.z - 0.05, 2.34, 2.57, 0.10);
  sealStop.visible = false;
  const sealCollider = portalRockCollider(physics, sealStop);
  portal.add(entrance, cameraStop, seal);
  return {
    cameraObstacles: [camera, shaft, cameraStop],
    update(open: boolean, collapse: number | null) {
      physics.setColliderEnabled(hatch, !open || collapse !== null && collapse < summitDropAt);
      entrance.visible = open;
      seal.visible = !open;
      physics.setColliderEnabled(sealCollider, !open);
      updateFloor(!open || collapse !== null && collapse < fractureStart);
      shaft.visible = open;
      updateDebris(collapse);
    },
  };
}

