import {
  BackSide, Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
  ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point, Zone } from '../content/types';
import { glade, river, water } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import { stoneOutline } from '../content/stoneShapes';
import { paint, shapes } from './Models';
import { smooth, softMask, surfaces, tileNoise } from './Textures';

export function random(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
type Instance = [x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation: number, color: number, tilt?: number];
const pivot = new Object3D(), color = new Color();
function instances(root: Group, geometry: BufferGeometry, entries: Instance[], material = paint(0xffffff)) {
  const batch = new InstancedMesh(geometry, material, entries.length);
  entries.forEach(([x, y, z, sx, sy, sz, angle, tint, tilt = 0], index) => {
    pivot.position.set(x, y, z); pivot.scale.set(sx, sy, sz); pivot.rotation.set(0, angle, tilt, 'YXZ');
    pivot.updateMatrix(); batch.setMatrixAt(index, pivot.matrix); batch.setColorAt(index, color.setHex(tint));
  });
  batch.computeBoundingSphere();
  root.add(batch);
  return batch;
}

const groundMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow });
const meadowDark = new Color(0x86ab69), meadowLight = new Color(0xb9cf7d);
const gladeGreen = new Color(0x8fba7e);

function meadowTint(x: number, z: number) {
  const broad = tileNoise(x / 1430, z / 1430, 103);
  const patches = tileNoise((x + z * 0.36) / 860, z / 860, 101);
  const shade = smooth(broad * 0.69 + patches * 0.31, 0.12, 0.83);
  const [west, east, top, bottom] = glade.bounds;
  const edge = Math.min(x - west, east - x, z - top, bottom - z);
  return color.copy(meadowDark).lerp(meadowLight, shade)
    .lerp(gladeGreen, smooth(edge, 0, 5) * 0.47);
}

export function ground(root: Group, zone: Pick<Zone, 'bounds'>, north: number, south: number) {
  const [left, right] = zone.bounds, width = right - left, depth = south - north;
  const centerX = (left + right) / 2, centerZ = (north + south) / 2;
  // Use the same world grid for authored terrain and streamed chunks, including along their edges.
  const columns = Math.ceil(width / 4);
  const firstRow = Math.floor(north / 4) + 1;
  const rows = Math.ceil(south / 4) - firstRow + 1;
  const geometry = new PlaneGeometry(width, depth, columns, rows);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3), uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / (columns + 1));
    const z = row === 0 ? north : row === rows ? south : (firstRow + row - 1) * 4;
    const x = position.getX(i) + centerX;
    meadowTint(x, z).toArray(colors, i * 3);
    position.setZ(i, z - centerZ);
    uv[i * 2] = x / 19;
    uv[i * 2 + 1] = z / 17;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const plane = new Mesh(geometry, groundMaterial);
  plane.position.set(centerX, 0, centerZ);
  root.add(plane);
}

const trailMaterial = new MeshLambertMaterial({
  vertexColors: true, transparent: true, depthWrite: false, map: surfaces.path,
});
const trailSand = new Color(0xe7bf8a), trailEdge = new Color(0xcda679);
export type VegetationExclusion = (x: number, z: number, footprint: number, elevation?: number) => boolean;

export function trail(root: Group, points: readonly Point[]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0.013, z)));
  const segments = Math.max(16, points.length * 10);
  const vertices: number[] = [], indices: number[] = [], tones: number[] = [], uv: number[] = [];
  const stations: { x: number; z: number; width: number }[] = [];
  const across = [-1, -0.71, 0, 0.71, 1];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, point = curve.getPoint(t), tangent = curve.getTangent(t);
    const width = 0.88 + Math.sin(i * 0.36) * 0.08 + Math.sin(i * 0.21) * 0.11;
    stations.push({ x: point.x, z: point.z, width });
    for (let k = 0; k < across.length; k++) {
      const side = across[k] * width;
      const x = point.x + tangent.z * side, z = point.z - tangent.x * side;
      vertices.push(x, point.y, z);
      uv.push(x / 5.4, z / 5.4);
      color.copy(trailSand).lerp(trailEdge, across[k] ** 2);
      tones.push(color.r, color.g, color.b, 1 - Math.abs(across[k]) ** 5);
      if (i && k < across.length - 1) {
        const index = i * across.length + k, previous = index - across.length;
        indices.push(previous, index, index + 1, previous, index + 1, previous + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(tones), 4));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const ribbon = new Mesh(geometry, trailMaterial);
  ribbon.name = 'trail';
  ribbon.renderOrder = -1;
  root.add(ribbon);
  const samples = curve.getSpacedPoints(45);
  const rand = random(15431 + Math.round(Math.abs(points[0][1])));
  const pebbles: Instance[] = [];
  for (let i = 2; i < samples.length - 2; i += 2) {
    const p = samples[i], q = samples[i + 1];
    const gap = Math.hypot(q.x - p.x, q.z - p.z);
    const offset = (rand() > 0.5 ? 1 : -1) * (0.61 + rand() * 0.28) / gap;
    const size = 0.027 + rand() * 0.053;
    pebbles.push([p.x + (q.z - p.z) * offset, 0.023, p.z - (q.x - p.x) * offset,
      size, size * 0.42, size * 0.74, rand() * 6.28, rand() > 0.5 ? 0xc3bbaa : 0xbdaa92]);
  }
  instances(root, shapes.rock, pebbles, paint(0xffffff, surfaces.stone));
  // Each rendered strip sits within this distance of its center segment, including the bends and fades at its edges.
  const strips = stations.slice(1).map(({ x, z, width }, i) => {
    const start = stations[i], dx = x - start.x, dz = z - start.z;
    const reach = Math.max(width, start.width) + 0.035;
    return { start, dx, dz, lengthSquared: dx * dx + dz * dz, reach,
      west: Math.min(x, start.x) - reach, east: Math.max(x, start.x) + reach,
      north: Math.min(z, start.z) - reach, south: Math.max(z, start.z) + reach };
  });
  const west = Math.min(...strips.map(strip => strip.west)), east = Math.max(...strips.map(strip => strip.east));
  const north = Math.min(...strips.map(strip => strip.north)), south = Math.max(...strips.map(strip => strip.south));
  return (x: number, z: number, footprint: number) => {
    if (x < west - footprint || x > east + footprint || z < north - footprint || z > south + footprint) return false;
    return strips.some(strip => {
      if (x < strip.west - footprint || x > strip.east + footprint || z < strip.north - footprint || z > strip.south + footprint) return false;
      const dx = x - strip.start.x, dz = z - strip.start.z;
      const along = strip.lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (dx * strip.dx + dz * strip.dz) / strip.lengthSquared));
      return (dx - along * strip.dx) ** 2 + (dz - along * strip.dz) ** 2 <= (strip.reach + footprint) ** 2;
    });
  };
}

const blossom = new CircleGeometry(1, 8);
blossom.rotateX(-Math.PI / 2);
const blossomPositions = blossom.getAttribute('position');
blossomPositions.setY(0, -0.22);
for (let i = 1; i < blossomPositions.count; i++) blossomPositions.setY(i, 0.42 * blossomPositions.getX(i));
blossom.computeVertexNormals();
const flowerStem = new CylinderGeometry(0.65, 1, 1, 5, 1, true);
const grassMaterial = new MeshLambertMaterial({ side: DoubleSide, vertexColors: true });

function grassTuft() {
  const positions: number[] = [], colors: number[] = [], faces: number[] = [];
  for (const [angle, height, bend, width] of [[0.23, 0.43, 0.16, 0.074], [2.34, 0.32, 0.25, 0.052], [4.31, 0.36, 0.18, 0.055]]) {
    const x = Math.cos(angle), z = Math.sin(angle), first = positions.length / 3;
    for (const [reach, lift, halfWidth, tint] of [
      [0.027, 0, width, 0.75], [bend * 0.39, height * 0.64, width * 0.81, 0.9],
      [bend * 0.91, height, width * 0.17, 1],
    ]) {
      positions.push(x * reach - z * halfWidth, lift, z * reach + x * halfWidth,
        x * reach + z * halfWidth, lift, z * reach - x * halfWidth);
      colors.push(tint, tint, tint, tint, tint, tint);
    }
    faces.push(first, first + 1, first + 2, first + 1, first + 3, first + 2,
      first + 2, first + 3, first + 4, first + 3, first + 5, first + 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}
const grassGeometry = grassTuft();
function horizontalRadius(geometry: BufferGeometry) {
  const vertices = geometry.getAttribute('position');
  let radius = 0;
  for (let i = 0; i < vertices.count; i++) radius = Math.max(radius, Math.hypot(vertices.getX(i), vertices.getZ(i)));
  return radius;
}
const grassRadius = horizontalRadius(grassGeometry);
const maxGrassScale = 1.05;
const flowerRadius = 0.056 + 0.067;
const flowerClearance = 0.03;
const grassTints = [0x86a657, 0x9fb963, 0xb4c674, 0x789e63, 0x85a963];
const wildflowerTints = [0xf7efcf, 0xffdc83, 0xe4a5b1, 0xc9b4df];

type AddTrunk = (x: number, z: number, radius: number, height: number) => void;

export function vegetation(root: Group, zone: Zone, excluded: VegetationExclusion, cameraObstacles: Set<Object3D>, addTrunk: AddTrunk) {
  const rand = random(4937);
  for (const mesh of forestTrees(root, zone.trees, rand, false, addTrunk, excluded)) cameraObstacles.add(mesh);
  return groundCover(root, zone.bounds, zone.ground, rand, 1.06, excluded);
}

export type GroundCoverBatch = { mesh: InstancedMesh; capacity: number; partsPerPlant: number };
export function setGroundCoverDensity(batches: readonly GroundCoverBatch[], density: number) {
  for (const { mesh, capacity, partsPerPlant } of batches) {
    mesh.count = Math.floor(capacity / partsPerPlant * density) * partsPerPlant;
  }
}

export function groundCover(root: Group, bounds: Zone['bounds'], dry: Zone['ground'],
  rand: () => number, density: number, excluded: VegetationExclusion): GroundCoverBatch[] {
  const [left, right, north, south] = bounds;
  const length = dry.reduce((total, [north, south]) => total + south - north, 0);
  if (length === 0) return [];
  const blades: Instance[] = [], stems: Instance[] = [], petals: Instance[] = [], flowerCenters: Instance[] = [];
  const cellSize = 0.5, columns = Math.ceil((right - left) / cellSize) + 3;
  const flowerCells = new Map<number, Point[]>();
  const column = (x: number) => Math.floor((x - left) / cellSize);
  const row = (z: number) => Math.floor((z - north) / cellSize);
  const nearFlower = (x: number, z: number, footprint: number) => {
    const reach = footprint + flowerRadius + flowerClearance;
    const first = column(x - reach), last = column(x + reach), lastRow = row(z + reach), squared = reach * reach;
    for (let j = row(z - reach); j <= lastRow; j++) for (let i = first; i <= last; i++) {
      const cell = flowerCells.get(j * columns + i);
      if (cell?.some(([fx, fz]) => (x - fx) ** 2 + (z - fz) ** 2 < squared)) return true;
    }
    return false;
  };
  // Give flowers a margin from chunk edges so that neighboring chunks cannot grow grass into them.
  const boundaryMargin = maxGrassScale * grassRadius + flowerRadius + flowerClearance;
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
    const patch = tileNoise((x + z * 0.37) / 775, z / 775, 137, 119);
    if (rand() > 0.12 + 0.78 * smooth(patch, 0.27, 0.67)) continue;
    if (!clearsCedarPeak(x, z, 0)) continue;
    const s = 0.43 + rand() * (maxGrassScale - 0.43);
    const tuft: Instance = [x, 0.008, z, s, s * (1.02 + rand() * 0.47), s, rand() * 6.28,
      grassTints[Math.floor(rand() * grassTints.length)]];
    if (!excluded(x, z, s * grassRadius)) blades.push(tuft);
    if (i % 8 !== 0) continue;
    const h = 0.23 + rand() * 0.24, bearing = rand() * Math.PI * 2;
    const tint = wildflowerTints[Math.floor(rand() * wildflowerTints.length)];
    if (Math.min(x - left, right - x, z - north, south - z) < boundaryMargin
      || excluded(x, z, flowerRadius) || nearFlower(x, z, flowerRadius)) continue;
    const key = row(z) * columns + column(x);
    const cell = flowerCells.get(key);
    if (cell) cell.push([x, z]);
    else flowerCells.set(key, [[x, z]]);
    stems.push([x, h / 2, z, 0.015, h, 0.015, 0, 0x688b55]);
    flowerCenters.push([x, h + 0.021, z, 0.035, 0.030, 0.035, 0, 0xeab354]);
    for (let j = 0; j < 5; j++) {
      const a = bearing + j * Math.PI * 2 / 5;
      petals.push([x + Math.cos(a) * 0.056, h, z + Math.sin(a) * 0.056, 0.067, 0.040, 0.040, -a, tint]);
    }
  }

  const batches = [
    instances(root, grassGeometry, blades.filter(([x, , z, scale]) => !nearFlower(x, z, scale * grassRadius)), grassMaterial),
    instances(root, flowerStem, stems),
    instances(root, blossom, flowerCenters),
    instances(root, blossom, petals),
  ];
  const names = ['grass-tufts', 'wildflower-stems', 'wildflower-centers', 'wildflower-petals'];
  return batches.map((mesh, i) => {
    mesh.name = names[i];
    return { mesh, capacity: mesh.count, partsPerPlant: mesh.name === 'wildflower-petals' ? 5 : 1 };
  });
}

export const horizonColor = 0xb6d9e3;
const skyMaterial = new ShaderMaterial({
  side: BackSide, depthWrite: false, depthTest: false, toneMapped: false,
  uniforms: { horizon: { value: new Color(horizonColor) }, zenith: { value: new Color(0x639fc7) } },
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
      gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.05, 0.62, elevation)), 1.0);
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
    const a = i / 11 * Math.PI * 2, x = Math.cos(a) * 51, z = Math.sin(a) * 56 - 15, y = 9.5 + rand() * 8;
    for (let j = 0; j < 4; j++) {
      const lift = Math.sin(j * Math.PI / 4);
      const spread = (j - 1.5) * 2.9;
      clouds.push([x + Math.sin(a) * spread, y + lift * 0.62, z - Math.cos(a) * spread,
        2.5 + rand() * 1.15, 0.52 + lift * 1.22, 1.3 + rand() * 0.85, a - Math.PI / 2, 0xfff7eb]);
    }
  }
  instances(root, treeLeaves, clouds, cloudMaterial);
}

const shadowGeometry = new PlaneGeometry(2, 2);
const shadowMaterial = new MeshBasicMaterial({
  color: 0x485647, alphaMap: softMask, transparent: true, opacity: 0.30,
  depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
});
export function shadow(x: number, z: number, sx: number, sz: number) {
  const mesh = new Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.02, z); mesh.scale.set(sx, sz, 1);
  return mesh;
}

const shorelineMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow });
const waterUniforms = UniformsUtils.merge([UniformsLib.fog, {
  riverNorth: { value: water.north }, riverSouth: { value: water.south },
  deep: { value: new Color(0x3991a5) }, shallow: { value: new Color(0x82c6bd) },
  crest: { value: new Color(0xd3e9d9) }, foam: { value: new Color(0xffecd2) },
  flow: { value: 0 }, ripples: { value: null },
}]);
waterUniforms.ripples.value = surfaces.water;
const waterMaterial = new ShaderMaterial({
  uniforms: waterUniforms, fog: true, clipping: true,
  vertexShader: `
    #include <clipping_planes_pars_vertex>
    #include <fog_pars_vertex>
    varying vec2 bankPosition;
    void main() {
      bankPosition = (modelMatrix * vec4(position, 1.0)).xz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      #include <fog_vertex>
    }
  `,
  fragmentShader: `
    #include <clipping_planes_pars_fragment>
    #include <fog_pars_fragment>
    uniform float riverNorth, riverSouth, flow;
    uniform vec3 deep, shallow, crest, foam;
    uniform sampler2D ripples;
    varying vec2 bankPosition;
    void main() {
      #include <clipping_planes_fragment>
      float edge = min(bankPosition.y - riverNorth, riverSouth - bankPosition.y);
      vec2 brush = texture2D(ripples, (bankPosition - vec2(flow, 0.0)) / vec2(11.5, 8.7)).rg;
      float shallows = 1.0 - smoothstep(0.06, 3.3, edge + brush.r * 0.55);
      vec3 tint = mix(deep * (0.78 + 0.43 * brush.r), shallow, shallows);
      tint = mix(tint, crest, brush.g * (0.27 + 0.08 * shallows));
      float lip = 0.28 + 0.12 * sin(bankPosition.x * 1.35) + 0.13 * brush.r;
      float wash = 1.0 - smoothstep(0.024, 0.094, abs(edge - lip));
      tint = mix(tint, foam, wash * (0.13 + 0.39 * smoothstep(0.36, 0.66, brush.r)));
      gl_FragColor = vec4(tint, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});

export function updateWater(time: number, effects: boolean) {
  waterUniforms.flow.value = effects ? (time * 0.22) % 11.5 : 0;
}

const bankSand = new Color(0xc8b18a), wetSand = new Color(0xae987c);
function addBank(root: Group, left: number, right: number, bank: number, intoRiver: number) {
  const width = right - left, steps = Math.ceil(width / 4);
  const points: number[] = [], uv: number[] = [], tones: number[] = [], triangles: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = left + i / steps * width;
    const bevel = 0.10 + 0.034 * Math.sin(x * 0.91) + 0.022 * Math.sin(x * 2.13);
    points.push(x, 0, bank, x, water.surface * 0.48, bank + intoRiver * bevel,
      x, water.surface - 0.024, bank + intoRiver * (bevel + 0.14));
    uv.push(x / 19, bank / 17, x / 19, (bank + intoRiver * bevel) / 17,
      x / 19, (bank + intoRiver * (bevel + 0.14)) / 17);
    const grass = meadowTint(x, bank);
    tones.push(grass.r, grass.g, grass.b);
    grass.lerp(bankSand, 0.63);
    tones.push(grass.r, grass.g, grass.b, wetSand.r, wetSand.g, wetSand.b);
    if (i) {
      for (let row = 0; row < 2; row++) {
        const a = (i - 1) * 3 + row;
        const face = [a, a + 3, a + 1, a + 3, a + 4, a + 1];
        triangles.push(...(intoRiver < 0 ? face : face.reverse()));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(tones), 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i += 3) normals.setXYZ(i, 0, 1, 0);
  root.add(new Mesh(geometry, shorelineMaterial));
}

export function waterPlane(root: Group, left: number, right: number, north: number, south: number) {
  const geometry = new PlaneGeometry(right - left, south - north);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((left + right) / 2, water.surface, (north + south) / 2);
  root.add(new Mesh(geometry, waterMaterial));
  if (north === water.north) addBank(root, left, right, north, 1);
  if (south === water.south) addBank(root, left, right, south, -1);
}

const stoneFoam = new MeshBasicMaterial({
  vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
});
export function riverSurface(root: Group, left: number, right: number) {
  waterPlane(root, left, right, water.north, water.south);
  const points: number[] = [], tones: number[] = [], triangles: number[] = [];
  const rings = new Map<string, { start: number; end: number; opacity: number }>();
  const pearl = new Color(0xffedd6), wash = new Color(0x90d4ce);
  for (const stone of river.obstacles) {
    if (stone.look !== 'stone') continue;
    const outline = stoneOutline(stone);
    const [cx, cz] = stone.at;
    const waterline = 0.76 + 0.24 * (water.surface + 0.47) / (stone.size[1] + 0.35);
    const start = points.length / 3;
    for (const [i, [x, z]] of outline.entries()) {
      const curl = 0.035 * Math.sin(i * 2.2 + cx);
      for (const radius of [waterline - 0.02, waterline + 0.14 + curl, waterline + 0.28 + curl]) {
        points.push(cx + x * radius, water.surface + 0.005, cz + z * radius);
      }
      const bright = 0.33 + 0.30 * (0.5 + 0.5 * Math.sin(i * 1.7 + cz));
      tones.push(wash.r, wash.g, wash.b, 0.31, pearl.r, pearl.g, pearl.b, bright, wash.r, wash.g, wash.b, 0);
      for (let row = 0; row < 2; row++) {
        const a = start + i * 3 + row, next = start + ((i + 1) % outline.length) * 3 + row;
        triangles.push(a, next, a + 1, next, next + 1, a + 1);
      }
    }
    rings.set(stone.id, { start, end: points.length / 3, opacity: 1 });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  const ripples = new BufferAttribute(new Float32Array(tones), 4);
  geometry.setAttribute('color', ripples);
  geometry.setIndex(triangles);
  const foam = new Mesh(geometry, stoneFoam);
  foam.name = 'river-stone-ripples';
  root.add(foam);
  return (id: string, opacity: number) => {
    const ring = rings.get(id);
    if (!ring || ring.opacity === opacity) return;
    if (opacity > 0 && opacity < 1 && Math.abs(opacity - ring.opacity) < 0.008) return;
    ring.opacity = opacity;
    for (let i = ring.start; i < ring.end; i++) ripples.setW(i, tones[i * 4 + 3] * opacity);
    ripples.needsUpdate = true;
  };
}

const treeTrunk = new CylinderGeometry(0.49, 0.72, 1, 7, 2, true);
const trunkPositions = treeTrunk.getAttribute('position');
for (let i = 0; i < trunkPositions.count; i++) {
  const y = trunkPositions.getY(i);
  const flare = y < 0 ? 1.39 : 0.97;
  trunkPositions.setX(i, trunkPositions.getX(i) * flare + y * 0.19);
  trunkPositions.setZ(i, trunkPositions.getZ(i) * flare);
}
function forkedTrunk(spread: number, rise: number) {
  const sections = [treeTrunk.toNonIndexed()];
  for (const [i, angle] of [0, 2.67].entries()) {
    const branch = new CylinderGeometry(0.10, 0.35, 1, 7, 4, true);
    const vertices = branch.getAttribute('position');
    const start = 0.14 + i * 0.045;
    for (let vertex = 0; vertex < vertices.count; vertex++) {
      const t = vertices.getY(vertex) + 0.5;
      const y = start + t * rise;
      const outward = spread * t ** 1.18;
      vertices.setXYZ(vertex, vertices.getX(vertex) + y * 0.19 + Math.cos(angle) * outward, y,
        vertices.getZ(vertex) - Math.sin(angle) * outward);
    }
    branch.computeVertexNormals();
    sections.push(branch.toNonIndexed());
    branch.dispose();
  }
  const geometry = mergeGeometries(sections)!;
  sections.forEach(section => section.dispose());
  return geometry;
}
const broadleafTrunk = forkedTrunk(3.2, 0.34);
const birchTrunk = forkedTrunk(3.05, 0.35);
// Keep the source normals smooth across the UV seams after deforming the silhouettes.
const treeLeaves = new SphereGeometry(1, 8, 4);
const leafPositions = treeLeaves.getAttribute('position');
for (let i = 0; i < leafPositions.count; i++) {
  const x = leafPositions.getX(i), y = leafPositions.getY(i), z = leafPositions.getZ(i);
  const swell = 1 + 0.13 * Math.sin(x * 3.4 + z * 2.8 + y);
  leafPositions.setXYZ(i, x * swell + 0.15 * y, y + x * 0.08, z * swell);
}
const cloudMaterial = new MeshLambertMaterial({ emissive: 0xa7bed2, emissiveIntensity: 0.18 });
const pineCrown = new LatheGeometry([
  new Vector2(0, -0.58), new Vector2(0.72, -0.59), new Vector2(1, -0.36),
  new Vector2(0.62, 0.11), new Vector2(0.30, 0.58), new Vector2(0, 1.04),
], 8);
const pinePositions = pineCrown.getAttribute('position');
for (let i = 0; i < pinePositions.count; i++) {
  const x = pinePositions.getX(i), y = pinePositions.getY(i), z = pinePositions.getZ(i);
  const radius = Math.hypot(x, z);
  const twist = Math.sin(Math.atan2(z, x) * 3 + y * 2);
  pinePositions.setXYZ(i, x * (1 + twist * 0.1) + y * 0.16, y + radius * (0.12 * twist + 0.08 * x), z);
}
const shrubCrown = new SphereGeometry(1, 7, 3);
const shrubPositions = shrubCrown.getAttribute('position');
for (let i = 0; i < shrubPositions.count; i++) {
  const x = shrubPositions.getX(i), y = shrubPositions.getY(i), z = shrubPositions.getZ(i);
  shrubPositions.setXYZ(i, x + y * 0.25, Math.max(y, -0.5) + 0.16 * x, z * (1 + x * 0.21));
}
const shrubRadius = horizontalRadius(shrubCrown);
const crownColors = {
  oak: [0x83a653, 0x779953, 0x95b061, 0x749c59],
  birch: [0xa4ba68, 0x8ea75c, 0x9cb662, 0x85a45b],
  cherry: [0xde9aa8, 0xcf8599, 0xeeb2b1, 0xda93a0],
  pine: [0x548466, 0x658f6b, 0x75996b],
} as const;

export function forestTrees(root: Group, trees: readonly Point[], rand: () => number, wild: boolean, addTrunk: AddTrunk,
  excluded: VegetationExclusion) {
  if (!trees.length) return [];
  const trunks: Instance[] = [], birches: Instance[] = [], pines: Instance[] = [], crowns: Instance[] = [];
  const conifers: Instance[] = [], bushes: Instance[] = [];
  for (const [x, z] of trees) {
    const kindRoll = rand(), angle = rand() * Math.PI * 2;
    const kind = kindRoll < (wild ? 0.46 : 0.30) ? 'pine' : kindRoll < 0.59 ? 'birch'
      : kindRoll < (wild ? 0.63 : 0.72) ? 'cherry' : 'oak';
    const scale = (wild ? 0.91 + rand() * 0.65 : 0.84 + rand() * 0.38) * 1.18;
    const height = (kind === 'birch' ? 4.48 : 3.75) * scale;
    const width = (kind === 'birch' ? 0.225 : 0.34) * scale;
    const trunkClear = !excluded(x, z, width * 1.10);
    if (trunkClear) addTrunk(x, z, width * 0.93, height);
    const bark = kind === 'birch' ? 0xf5ead7 : kind === 'pine' ? 0x997a60 : 0xa77b5c;
    const trunkBatch = kind === 'birch' ? birches : kind === 'pine' ? pines : trunks;
    if (trunkClear) trunkBatch.push([x, height * 0.5, z, width, height, width, angle, bark]);
    const colors = crownColors[kind];
    if (kind === 'pine') {
      for (let i = 0; i < colors.length; i++) {
        const size = (1.46 - i * 0.33) * scale;
        if (trunkClear) conifers.push([x + Math.cos(angle) * 0.16 * i * scale, (2.81 + i * 1.08) * scale, z + Math.sin(angle) * 0.11 * i * scale,
          size, (1.16 + i * 0.06) * scale, size * 0.96, angle + i * 0.78, colors[i]]);
      }
    } else {
      const slender = kind === 'birch' ? 0.78 : 1;
      const crownLean = (rand() - 0.5) * 0.23 * scale, crownLift = 0.89 + rand() * 0.24;
      for (let i = 0; i < colors.length; i++) {
        const bearing = angle + i * 2.26;
        const spread = i === 0 ? 0 : (0.74 + rand() * 0.48) * scale * slender;
        const lift = i === 0 ? crownLift : 0.17 + rand() * 0.65;
        const size = (i === 0 ? 1.48 : 1.12 + i * 0.047) * scale;
        if (trunkClear) crowns.push([x + Math.cos(bearing) * (spread + crownLean), height + lift * scale, z + Math.sin(bearing) * spread,
          size * slender, size * (kind === 'birch' ? 0.96 : 0.82), size * slender * 0.93, bearing, colors[i]]);
      }
    }
    if (rand() > 0.25) {
      const dx = Math.sin(angle) * 0.87, dz = Math.cos(angle) * 0.87;
      const cluster: Instance[] = [[x + dx, 0.23, z + dz, 0.59, 0.43, 0.51, angle, 0x769e60],
        [x + dx * 1.2 + dz * 0.42, 0.16, z + dz * 1.2 - dx * 0.42, 0.43, 0.31, 0.36, angle + 1, 0x8aaa68]];
      for (const shrub of cluster) if (!excluded(shrub[0], shrub[2], shrubRadius * Math.max(shrub[3], shrub[5]))) bushes.push(shrub);
    }
  }
  const stems = new Group(), canopies = new Group();
  stems.name = 'forest-stems'; canopies.name = 'forest-canopies';
  root.add(stems, canopies);
  if (trunks.length) instances(stems, broadleafTrunk, trunks, paint(0xffffff, surfaces.wood)).name = 'tree-trunks';
  if (pines.length) instances(stems, treeTrunk, pines, paint(0xffffff, surfaces.wood)).name = 'pine-trunks';
  if (birches.length) instances(stems, birchTrunk, birches, paint(0xffffff, surfaces.birch)).name = 'birch-trunks';
  if (crowns.length) instances(canopies, treeLeaves, crowns).name = 'tree-crowns';
  if (conifers.length) instances(canopies, pineCrown, conifers).name = 'pine-crowns';
  if (bushes.length) instances(root, shrubCrown, bushes).name = 'forest-shrubs';
  stems.userData.cameraBounds = new Box3().setFromObject(stems);
  canopies.userData.cameraBounds = new Box3().setFromObject(canopies);
  return [stems, canopies];
}
