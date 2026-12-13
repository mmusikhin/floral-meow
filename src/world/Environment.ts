import {
  BackSide, Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group,
  InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry,
  ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector2, Vector3,
} from 'three';
import type { Material, Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Point, Zone } from '../content/types';
import { glade, pipGarden, river, water } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import { stoneOutline } from '../content/stoneShapes';
import { paint, sculptSphere, shapes } from './Models';
import { canopyShadow, smooth, softMask, surfaces, tileNoise } from './Textures';
import { projectSurface, smoothWrappedNormals } from './SurfaceGeometry';

export function random(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
type Instance = [x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation: number, color: number, tilt?: number];
const pivot = new Object3D(), color = new Color();
function instances(root: Group, geometry: BufferGeometry, entries: Instance[], material: Material = paint(0xffffff)) {
  const batch = new InstancedMesh(geometry, material, entries.length);
  entries.forEach(([x, y, z, sx, sy, sz, angle, tint, tilt = 0], index) => {
    pivot.position.set(x, y, z); pivot.scale.set(sx, sy, sz); pivot.rotation.set(0, angle, tilt, 'YXZ');
    pivot.updateMatrix(); batch.setMatrixAt(index, pivot.matrix); batch.setColorAt(index, color.setHex(tint));
  });
  batch.computeBoundingSphere();
  root.add(batch);
  return batch;
}

// Both surfaces reach the same haze as the foothill backdrop before streamed land ends.
const radialFog = (distance: string) => `
  #ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, ${distance}));
  #endif
`;
const groundMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow });
groundMaterial.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', radialFog('length(vViewPosition)'));
};
const meadowScale = 1 / 10;
const meadowDark = new Color(0x639971), meadowLight = new Color(0xb1cc83);
const gladeGreen = new Color(0x86b084);

function meadowTint(x: number, z: number) {
  const broad = tileNoise(x / 1430, z / 1430, 103);
  const patches = tileNoise((x + z * 0.36) / 860, z / 860, 101);
  const shade = smooth(broad * 0.59 + patches * 0.41, 0.19, 0.76);
  const [west, east, top, bottom] = glade.bounds;
  const edge = Math.min(x - west, east - x, z - top, bottom - z);
  return color.copy(meadowDark).lerp(meadowLight, shade)
    .lerp(gladeGreen, smooth(edge, 0, 5) * 0.47);
}

export function ground(root: Group, zone: Pick<Zone, 'bounds'>, north: number, south: number) {
  const [left, right] = zone.bounds, width = right - left, depth = south - north;
  const centerX = (left + right) / 2, centerZ = (north + south) / 2;
  // Use the same world grid for authored terrain and streamed chunks, including along their edges.
  const stride = 4;
  const columns = Math.ceil(width / stride);
  const firstRow = Math.floor(north / stride) + 1;
  const rows = Math.ceil(south / stride) - firstRow + 1;
  const geometry = new PlaneGeometry(width, depth, columns, rows);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3), uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / (columns + 1));
    const z = row === 0 ? north : row === rows ? south : (firstRow + row - 1) * stride;
    const x = position.getX(i) + centerX;
    meadowTint(x, z).toArray(colors, i * 3);
    position.setZ(i, z - centerZ);
    uv[i * 2] = x * meadowScale;
    uv[i * 2 + 1] = z * meadowScale;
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
trailMaterial.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float fringe = smoothstep(0.0, 0.27, diffuseColor.a) * (1.0 - smoothstep(0.55, 0.92, diffuseColor.a));
    diffuseColor.a = clamp(diffuseColor.a + (sampledDiffuseColor.r - 0.67) * fringe * 0.55, 0.0, 1.0);
  `);
};
const trailSand = new Color(0xf1cda0), trailEdge = new Color(0xc8ad82);
export type VegetationExclusion = (x: number, z: number, footprint: number, elevation?: number) => boolean;

export function trail(root: Group, points: readonly Point[]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0.013, z)));
  const length = curve.getLength();
  const segments = Math.max(16, Math.ceil(length / 0.35), points.length * 10);
  const vertices: number[] = [], indices: number[] = [], tones: number[] = [], uv: number[] = [];
  const stations: { x: number; z: number; width: number }[] = [];
  const across = [-1, -0.71, 0, 0.71, 1];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, point = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const distance = Math.min(t, 1 - t) * length;
    const endFade = smooth(distance, 0, 1.55);
    const width = (0.88 + Math.sin(t * length * 1.07) * 0.08 + Math.sin(t * length * 0.61) * 0.11)
      * (0.44 + 0.56 * Math.sqrt(endFade));
    stations.push({ x: point.x, z: point.z, width });
    for (let k = 0; k < across.length; k++) {
      const side = across[k] * width;
      const x = point.x + tangent.z * side, z = point.z - tangent.x * side;
      vertices.push(x, point.y, z);
      uv.push(x / 5.4, z / 5.4);
      color.copy(trailSand).lerp(trailEdge, across[k] ** 2);
      tones.push(color.r, color.g, color.b, (1 - Math.abs(across[k]) ** 5) * endFade);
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
    if (Math.min(i, 45 - i) / 45 * length < 1.25) continue;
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

const blossom = new CircleGeometry(1, 6);
blossom.rotateX(-Math.PI / 2);
const blossomPositions = blossom.getAttribute('position');
blossomPositions.setY(0, -0.22);
for (let i = 1; i < blossomPositions.count; i++) blossomPositions.setY(i, 0.42 * blossomPositions.getX(i));
blossom.computeVertexNormals();
const flowerStem = new CylinderGeometry(0.65, 1, 1, 4, 1, true);
const grassMaterial = new MeshLambertMaterial({ side: DoubleSide, vertexColors: true, forceSinglePass: true });
const breeze = { value: new Vector2() };
const grassMotion = 0.045;
function foliageBounce(fragment: string) {
  return fragment.replace('#include <emissivemap_fragment>', `
    #include <emissivemap_fragment>
    totalEmissiveRadiance += diffuseColor.rgb * 0.23;
  `);
}
grassMaterial.onBeforeCompile = shader => {
  shader.uniforms.breeze = breeze;
  shader.fragmentShader = foliageBounce(shader.fragmentShader);
  shader.vertexShader = 'uniform vec2 breeze;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    if (breeze.y > 0.0) {
      vec2 tuftOrigin = instanceMatrix[3].xz;
      float gust = sin(dot(tuftOrigin, vec2(0.39, 0.53)) + breeze.x);
      transformed.xz += vec2(1.0, 0.46) * gust * position.y * position.y * breeze.y;
    }
  `);
};
const clover = mergeGeometries([0, 1, 2].map(i => {
  const a = i * Math.PI * 2 / 3;
  const leaflet = blossom.clone().scale(0.073, 0.021, 0.058).rotateY(-a);
  leaflet.translate(Math.cos(a) * 0.065, 0.075, Math.sin(a) * 0.065);
  return leaflet;
}))!;

function grassTuft() {
  const positions: number[] = [], colors: number[] = [], faces: number[] = [];
  for (const [angle, height, bend, width] of [[0.23, 0.42, 0.22, 0.094], [2.34, 0.32, 0.23, 0.071], [4.31, 0.35, 0.25, 0.076]]) {
    const x = Math.cos(angle), z = Math.sin(angle), first = positions.length / 3;
    for (const [reach, lift, halfWidth, tint] of [
      [0.018, 0, width * 0.58, 0.66], [bend * 0.21, height * 0.53, width, 0.83],
      [bend * 0.74, height * 0.88, width * 0.49, 0.94],
    ]) {
      positions.push(x * reach - z * halfWidth, lift, z * reach + x * halfWidth,
        x * reach + z * halfWidth, lift, z * reach - x * halfWidth);
      colors.push(tint, tint, tint, tint, tint, tint);
    }
    positions.push(x * bend, height * 0.98, z * bend);
    colors.push(1, 1, 0.89);
    faces.push(first, first + 1, first + 2, first + 1, first + 3, first + 2,
      first + 2, first + 3, first + 4, first + 3, first + 5, first + 4, first + 4, first + 5, first + 6);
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
const grassRadius = horizontalRadius(grassGeometry) + 0.011; // Wind displacement at the tallest blade tip.
const maxGrassScale = 1.05;
const flowerRadius = 0.056 + 0.067;
const flowerClearance = 0.03;
const grassTints = [0x7b9f61, 0x8fad69, 0xb3c67d, 0x769b71, 0x9cb36c];
const wildflowerTints = [0xffefd3, 0xfff6df, 0xffddd0, 0xe9bcc4];

type AddTrunk = (x: number, z: number, radius: number, height: number) => void;

export function vegetation(root: Group, zone: Zone, excluded: VegetationExclusion, cameraObstacles: Set<Object3D>, addTrunk: AddTrunk) {
  const rand = random(4937);
  const shade: GroundCoverBatch[] = [];
  for (const mesh of forestTrees(root, zone.trees, rand, false, addTrunk, excluded, shade)) cameraObstacles.add(mesh);
  return [...shade, ...groundCover(root, zone.bounds, zone.ground, rand, 1.13, excluded,
    zone.id === river.id ? pipGarden.grassBounds : undefined)];
}

export type GroundCoverBatch = { mesh: InstancedMesh; capacity: number; partsPerPlant: number; effectsOnly?: boolean };
export function setGroundCoverDensity(batches: readonly GroundCoverBatch[], density: number) {
  for (const { mesh, capacity, partsPerPlant, effectsOnly } of batches) {
    if (effectsOnly) continue;
    mesh.count = Math.floor(capacity / partsPerPlant * density) * partsPerPlant;
  }
}

export function groundCover(root: Group, bounds: Zone['bounds'], dry: Zone['ground'],
  rand: () => number, density: number, excluded: VegetationExclusion, extraGrass?: Zone['bounds']): GroundCoverBatch[] {
  const [left, right, north, south] = bounds;
  const length = dry.reduce((total, [north, south]) => total + south - north, 0);
  if (length === 0) return [];
  const blades: Instance[] = [], stems: Instance[] = [], petals: Instance[] = [], flowerCenters: Instance[] = [], clovers: Instance[] = [];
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
  const amount = Math.round((right - left) * length * density * 0.81);
  for (let i = 0; i < amount; i++) {
    const x = left + rand() * (right - left), z = positionZ(rand() * length);
    const patch = tileNoise((x + z * 0.37) / 775, z / 775, 137, 119);
    if (rand() > 0.09 + 0.83 * smooth(patch, 0.26, 0.66)) continue;
    if (!clearsCedarPeak(x, z, 0)) continue;
    const s = 0.43 + rand() * (maxGrassScale - 0.43);
    const tuft: Instance = [x, 0.008, z, s, s * (0.95 + rand() * 0.41), s, rand() * 6.28,
      grassTints[Math.floor(rand() * grassTints.length)]];
    if (!excluded(x, z, s * grassRadius)) blades.push(tuft);
    if (i % 6 !== 0) continue;
    const h = 0.15 + rand() * 0.19, bearing = rand() * Math.PI * 2;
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

  // Sample small patches separately so the stream of ground-cover positions stays reproducible.
  if (density > 1) for (const [x, , z, scale, , , angle] of blades) {
    if (Math.sin(x * 13 + z * 7) < 0.74 || scale > 0.72 || nearFlower(x, z, grassRadius)) continue;
    clovers.push([x, 0.013, z, 1, 0.84, 1, angle, scale > 0.56 ? 0xb1c45b : 0x87a446]);
  }
  const grass = blades.filter(([x, , z, scale]) => !nearFlower(x, z, scale * grassRadius));
  if (extraGrass) {
    const [west, east, from, to] = extraGrass, seed = random(57912);
    const tufts: Instance[] = [];
    for (let i = 0; i < 180; i++) {
      const x = west + seed() * (east - west), z = from + seed() * (to - from);
      const edge = Math.min(x - west, east - x, z - from, to - z);
      if (seed() > smooth(edge, 0, 1.35)) continue;
      const s = 0.43 + seed() * 0.49, footprint = s * grassRadius;
      if (excluded(x, z, footprint) || nearFlower(x, z, footprint)) continue;
      if (grass.some(([gx, , gz]) => (x - gx) ** 2 + (z - gz) ** 2 < 0.25 ** 2)) continue;
      tufts.push([x, 0.008, z, s, s * (0.77 + seed() * 0.32), s, seed() * 6.28, grassTints[i % grassTints.length]]);
    }
    grass.unshift(...tufts);
  }
  const batches = [
    instances(root, grassGeometry, grass, grassMaterial),
    instances(root, flowerStem, stems),
    instances(root, blossom, flowerCenters),
    instances(root, blossom, petals),
    ...(clovers.length ? [instances(root, clover, clovers)] : []),
  ];
  const names = ['grass-tufts', 'wildflower-stems', 'wildflower-centers', 'wildflower-petals', 'meadow-clover'];
  return batches.map((mesh, i) => {
    mesh.name = names[i];
    return { mesh, capacity: mesh.count, partsPerPlant: mesh.name === 'wildflower-petals' ? 5 : 1 };
  });
}

export const horizonColor = 0xf3dbbb;
export const valleyHaze = 0x96b4a3;
const skyMaterial = new ShaderMaterial({
  side: BackSide, depthWrite: false, depthTest: false, toneMapped: false,
  uniforms: {
    horizon: { value: new Color(horizonColor) }, zenith: { value: new Color(0x87c9d5) },
    sunlight: { value: new Color(0xffdfac) }, hills: { value: new Color(0xb3c8b7) },
    foothills: { value: new Color(valleyHaze) },
  },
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
    uniform vec3 zenith, sunlight, hills, foothills;
    varying vec3 direction;
    void main() {
      vec3 ray = normalize(direction);
      vec3 sky = mix(horizon, zenith, smoothstep(-0.03, 0.49, ray.y));
      float glow = pow(max(0.0, dot(ray, normalize(vec3(-0.68, 0.32, 0.51)))), 9.0);
      sky = mix(sky, sunlight, glow * 0.65);
      // Closed silhouettes in direction space stay on the horizon as the meadow streams.
      float a = atan(ray.x, ray.z);
      float farRidge = 0.102 + 0.044 * sin(3.0*a + 0.8) + 0.023 * cos(8.0*a) + 0.012 * sin(14.0*a);
      float nearRidge = 0.048 + 0.023 * sin(5.0*a - 0.7) + 0.016 * cos(9.0*a);
      sky = mix(hills, sky, smoothstep(farRidge - 0.003, farRidge + 0.003, ray.y));
      sky = mix(foothills, sky, smoothstep(nearRidge - 0.003, nearRidge + 0.003, ray.y));
      gl_FragColor = vec4(sky, 1.0);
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

  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, x = Math.cos(a) * 56, z = Math.sin(a) * 61 - 15, y = 8.5 + rand() * 9;
    const profile = [0.28, 0.75, 1.0, 0.66, 0.34];
    for (const [j, lift] of profile.entries()) {
      const spread = (j - 2) * 2.75;
      clouds.push([x + Math.sin(a) * spread, y + lift * 0.62, z - Math.cos(a) * spread,
        2.5 + rand() * 1.15, 0.50 + lift * 1.92, 1.7 + rand() * 0.9, a - Math.PI / 2, 0xfff5e8]);
    }
  }
  instances(root, cloudPuff, clouds, cloudMaterial);
}

const shadowGeometry = new PlaneGeometry(2, 2);
const shadowMaterial = new MeshBasicMaterial({
  color: 0x455754, alphaMap: softMask, transparent: true, opacity: 0.43,
  depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
});
export function shadow(x: number, z: number, sx: number, sz: number) {
  const mesh = new Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.02, z); mesh.scale.set(sx, sz, 1);
  return mesh;
}
const shadeGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const dappleMaterial = new MeshBasicMaterial({
  color: 0x496b63, alphaMap: canopyShadow, transparent: true, opacity: 0.45, depthWrite: false,
});

const shorelineMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.meadow });
const waterUniforms = UniformsUtils.merge([UniformsLib.fog, {
  riverNorth: { value: water.north }, riverSouth: { value: water.south },
  deep: { value: new Color(0x368a91) }, shallow: { value: new Color(0x88c7ae) },
  crest: { value: new Color(0xc8e6d3) }, foam: { value: new Color(0xfff2d4) },
  reflection: { value: new Color(0xaccfc7) },
  flow: { value: 0 }, detail: { value: 0 }, ripples: { value: null },
}]);
waterUniforms.ripples.value = surfaces.water;
const waterMaterial = new ShaderMaterial({
  uniforms: waterUniforms, fog: true, clipping: true,
  vertexShader: `
    #include <clipping_planes_pars_vertex>
    #include <fog_pars_vertex>
    varying vec3 waterPosition;
    void main() {
      waterPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      #include <fog_vertex>
    }
  `,
  fragmentShader: `
    #include <clipping_planes_pars_fragment>
    #include <fog_pars_fragment>
    uniform float riverNorth, riverSouth, flow, detail;
    uniform vec3 deep, shallow, crest, foam, reflection;
    uniform sampler2D ripples;
    varying vec3 waterPosition;
    void main() {
      #include <clipping_planes_fragment>
      vec2 bank = waterPosition.xz;
      float edge = min(bank.y - riverNorth, riverSouth - bank.y);
      vec3 brush = texture2D(ripples, (bank - vec2(flow, 0.0)) / vec2(11.5, 6.7)).rgb;
      float shallows = 1.0 - smoothstep(0.16, 3.4, edge + (brush.r - 0.73) * 1.7);
      vec3 tint = mix(deep * (0.71 + 0.43 * brush.r), shallow, shallows);
      float grazing = 1.0 - max(0.0, normalize(cameraPosition - waterPosition).y);
      tint = mix(tint, reflection, grazing * grazing * (0.17 + 0.18 * brush.r));
      tint = mix(tint, crest, brush.g * (0.28 + 0.13 * shallows));
      if (detail > 0.0) {
        vec3 ripplesSmall = texture2D(ripples, (bank + vec2(flow * 0.5, 1.4)) / vec2(5.75, 3.35)).rgb;
        tint = mix(tint, crest, ripplesSmall.g * 0.12);
        tint = mix(tint, foam, brush.b * ripplesSmall.r * 0.46);
      }
      float lip = 0.20 + 0.10 * sin(bank.x * 1.5) + 0.10 * brush.r;
      float bankDistance = edge - lip;
      float width = fwidth(bankDistance);
      float wash = 1.0 - smoothstep(0.020, 0.12 + width, abs(bankDistance));
      tint = mix(tint, foam, wash * (0.24 + 0.42 * smoothstep(0.62, 0.88, brush.r)));
      gl_FragColor = vec4(tint, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      ${radialFog('length(cameraPosition - waterPosition)')}
    }
  `,
});

export function updateEnvironment(time: number, effects: boolean) {
  waterUniforms.flow.value = effects ? (time * 0.53) % 11.5 : 0;
  waterUniforms.detail.value = Number(effects);
  breeze.value.set((time * 1.56) % (2 * Math.PI), effects ? grassMotion : 0);
}

const bankSand = new Color(0xe4c18c), wetSand = new Color(0x9d8e74);
function addBank(root: Group, left: number, right: number, bank: number, intoRiver: number) {
  const width = right - left, steps = Math.ceil(width / 2);
  const points: number[] = [], uv: number[] = [], tones: number[] = [], triangles: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = left + i / steps * width;
    const bevel = 0.15 + 0.068 * Math.sin(x * 0.91) + 0.032 * Math.sin(x * 2.13);
    points.push(x, 0, bank, x, water.surface * 0.48, bank + intoRiver * bevel,
      x, water.surface - 0.024, bank + intoRiver * (bevel + 0.14));
    const u = x * meadowScale;
    uv.push(u, bank * meadowScale, u, (bank + intoRiver * bevel) * meadowScale,
      u, (bank + intoRiver * (bevel + 0.14)) * meadowScale);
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
  const reeds: Instance[] = [], heads: Instance[] = [], pads: Instance[] = [];
  const rand = random(8107);
  for (const side of [-1, 1]) {
    const bank = side > 0 ? water.north : water.south;
    for (let x = left + 3; x < right - 2; x += 4 + rand() * 6) {
      if (Math.abs(x) < 3.6) continue;
      for (let i = 0; i < 7; i++) {
        const rx = x + rand() * 1.4, rz = bank + side * (0.32 + rand() * 0.55);
        const h = 0.64 + rand() * 0.52, angle = rand() * 6.28;
        reeds.push([rx, water.surface + h / 2, rz, 0.018, h, 0.018, angle, 0x889768]);
        heads.push([rx, water.surface + h, rz, 0.045, 0.14, 0.045, angle, 0xb47c50]);
        if (i % 2 === 0) {
          const size = 0.12 + rand() * 0.16;
          pads.push([rx, water.surface + 0.014 + i * 0.001, rz + side * (0.55 + rand()), size, 1, size, angle, i % 4 ? 0x92b792 : 0x77a991]);
        }
      }
    }
  }
  instances(root, flowerStem, reeds);
  instances(root, shapes.leaf, heads);
  instances(root, new CircleGeometry(1, 13, 0.18, 5.94).rotateX(-Math.PI / 2), pads);
  const points: number[] = [], tones: number[] = [], triangles: number[] = [];
  const rings = new Map<string, { start: number; end: number; opacity: number }>();
  const pearl = new Color(0xe7f5ee), wash = new Color(0x96dce5);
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
      const bright = 0.29 + 0.43 * (0.5 + 0.5 * Math.sin(i * 0.97 + cz));
      tones.push(wash.r, wash.g, wash.b, 0.23, pearl.r, pearl.g, pearl.b, bright, wash.r, wash.g, wash.b, 0);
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
  trunkPositions.setX(i, trunkPositions.getX(i) * flare + y * 0.22 + 0.10 * Math.cos(y * Math.PI));
  trunkPositions.setZ(i, trunkPositions.getZ(i) * flare + 0.23 * y * y - 0.0575);
}
smoothWrappedNormals(treeTrunk, 2, 7);
function forkedTrunk(spread: number, rise: number) {
  const sections = [treeTrunk.toNonIndexed()];
  for (const [i, angle] of [0, 2.67].entries()) {
    const branch = new CylinderGeometry(0.10, 0.35, 1, 7, 3, true);
    const vertices = branch.getAttribute('position');
    const start = 0.14 + i * 0.045;
    for (let vertex = 0; vertex < vertices.count; vertex++) {
      const t = vertices.getY(vertex) + 0.5;
      const y = start + t * rise;
      const outward = spread * t ** 1.44;
      vertices.setXYZ(vertex, vertices.getX(vertex) + y * 0.22 + 0.10 * Math.cos(y * Math.PI) + Math.cos(angle) * outward, y,
        vertices.getZ(vertex) - Math.sin(angle) * outward + 0.23 * y * y - 0.0575);
    }
    smoothWrappedNormals(branch, 3, 7);
    sections.push(branch.toNonIndexed());
    branch.dispose();
  }
  const geometry = mergeGeometries(sections)!;
  sections.forEach(section => section.dispose());
  return geometry;
}
const broadleafTrunk = forkedTrunk(3.2, 0.34);
const birchTrunk = forkedTrunk(3.05, 0.35);
function broadleafCrown(sides: number, rings: number) {
  return sculptSphere(sides, rings, (x, y, z) => {
    const scallop = Math.cos(5 * Math.atan2(z, x) + y * 2) * (1 - y * y);
    const swell = 1 + scallop * 0.11 + 0.07 * Math.cos(z * 5 - x * 3) - y * 0.07;
    return [x * swell + y * 0.09, y * (0.97 + 0.06 * x) + scallop * 0.08, z * swell];
  });
}
const treeLeaves = broadleafCrown(12, 6), wildLeaves = broadleafCrown(8, 4);
const cloudPuff = new SphereGeometry(1, 9, 5);
const cloudMaterial = new MeshLambertMaterial({ emissive: 0xc3d2e8, emissiveIntensity: 0.31, fog: false });
const pineCrown = new LatheGeometry([
  new Vector2(0, -0.45), new Vector2(0.68, -0.52), new Vector2(1, -0.35),
  new Vector2(0.90, -0.12), new Vector2(0.58, 0.26), new Vector2(0.23, 0.71), new Vector2(0, 0.91),
], 10);
const pinePositions = pineCrown.getAttribute('position');
for (let i = 0; i < pinePositions.count; i++) {
  const x = pinePositions.getX(i), y = pinePositions.getY(i), z = pinePositions.getZ(i);
  const radius = Math.hypot(x, z);
  const twist = Math.sin(Math.atan2(z, x) * 3 + y * 2);
  const skirt = Math.cos(Math.atan2(z, x) * 5) * radius;
  pinePositions.setXYZ(i, x * (1 + twist * 0.08) + y * 0.13, y + radius * (0.08 * twist + 0.06 * x) - skirt * 0.11, z);
}
smoothWrappedNormals(pineCrown, 6, 10);
const shrubCrown = sculptSphere(8, 4, (x, y, z) =>
  [x * (1 + 0.1 * y) + 0.2 * y, Math.max(y, -0.53) + 0.13 * x, z * (1 + x * 0.16)]);
function forestMaterial(map: Texture, leaves = false) {
  const material = new MeshLambertMaterial({ vertexColors: leaves, map, alphaHash: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.forestHaze = { value: new Color(0xa6baab) };
    // The outer scenery ring extends at least 96 units from the player.
    const fragment = leaves ? foliageBounce(shader.fragmentShader) : shader.fragmentShader;
    shader.fragmentShader = ('uniform vec3 forestHaze;\n' + fragment).replace('#include <alphahash_fragment>', `
      float forestDistance = length(vViewPosition);
      diffuseColor.a *= 1.0 - smoothstep(68.0, 82.0, forestDistance);
      #include <alphahash_fragment>
    `).replace('#include <fog_fragment>', `
      #include <fog_fragment>
      vec3 forestMist = linearToOutputTexel(vec4(forestHaze, 1.0)).rgb;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, forestMist, smoothstep(46.0, 76.0, forestDistance) * 0.74);
    `);
  };
  return material;
}
const foliageMaterial = forestMaterial(surfaces.canopy, true);
const barkMaterial = forestMaterial(surfaces.bark);
const birchMaterial = forestMaterial(surfaces.birch);
for (const geometry of [treeLeaves, wildLeaves, pineCrown, shrubCrown]) {
  projectSurface(geometry);
  const positions = geometry.getAttribute('position');
  const tones = new Float32Array(positions.count * 3);
  const underside = new Color(0xb4c9c4), crown = new Color(0xfff4cd);
  for (let i = 0; i < positions.count; i++) {
    const height = positions.getY(i), wash = 0.08 * Math.sin(positions.getX(i) * 5 + positions.getZ(i) * 4);
    color.copy(underside).lerp(crown, smooth(height + wash, -0.78, 0.67)).toArray(tones, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(tones, 3));
}
const shrubRadius = horizontalRadius(shrubCrown);
const crownColors = {
  oak: [0xabbd76, 0x7ca26f, 0xa1b574, 0x90ad73],
  birch: [0xd6c97b, 0xafb570, 0xccbf78, 0xb9be83],
  cherry: [0xf3b6af, 0xd895a7, 0xf3c4b8, 0xe7a6ab],
  pine: [0x528876, 0x71a284, 0x8eb58c],
} as const;

export function forestTrees(root: Group, trees: readonly Point[], rand: () => number, wild: boolean, addTrunk: AddTrunk,
  excluded: VegetationExclusion, shade?: GroundCoverBatch[]) {
  if (!trees.length) return [];
  const trunks: Instance[] = [], birches: Instance[] = [], pines: Instance[] = [], crowns: Instance[] = [];
  const conifers: Instance[] = [], bushes: Instance[] = [];
  const contacts: Instance[] = [], dapples: Instance[] = [];
  for (const [x, z] of trees) {
    const kindRoll = rand(), angle = rand() * Math.PI * 2;
    const kind = kindRoll < (wild ? 0.46 : 0.30) ? 'pine' : kindRoll < 0.59 ? 'birch'
      : kindRoll < (wild ? 0.63 : 0.72) ? 'cherry' : 'oak';
    const scale = (wild ? 0.91 + rand() * 0.65 : 0.84 + rand() * 0.38) * 1.18;
    const height = (kind === 'birch' ? 4.48 : 3.75) * scale;
    const width = (kind === 'birch' ? 0.225 : 0.34) * scale;
    const trunkClear = !excluded(x, z, width * 1.10);
    if (trunkClear) addTrunk(x, z, width * 0.93, height);
    if (shade && trunkClear) {
      contacts.push([x, 0.019, z, scale * 1.10, 1, scale * 0.82, -0.5, 0xffffff]);
      const sx = x + 1.50 * scale, sz = z - 1.21 * scale;
      const reach = 2.95 * scale;
      if (sz - reach > water.south || sz + reach < water.north) {
        dapples.push([sx, 0.017, sz, reach, 1, 2.22 * scale, -0.46, 0xffffff]);
      }
    }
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
        const size = (i === 0 ? 1.51 : 1.14 + i * 0.047) * scale;
        if (trunkClear) crowns.push([x + Math.cos(bearing) * (spread + crownLean), height + lift * scale, z + Math.sin(bearing) * spread,
          size * slender, size * (kind === 'birch' ? 0.97 : 0.84), size * slender * 0.93, bearing, colors[i]]);
      }
    }
    if (rand() > 0.25) {
      const dx = Math.sin(angle) * 0.87, dz = Math.cos(angle) * 0.87;
      const cluster: Instance[] = [[x + dx, 0.20, z + dz, 0.62, 0.40, 0.50, angle, 0x83aa51],
        [x + dx * 1.2 + dz * 0.42, 0.15, z + dz * 1.2 - dx * 0.42, 0.45, 0.30, 0.38, angle + 1, 0x9db657]];
      for (const shrub of cluster) if (!excluded(shrub[0], shrub[2], shrubRadius * Math.max(shrub[3], shrub[5]))) bushes.push(shrub);
    }
  }
  const stems = new Group(), canopies = new Group();
  stems.name = 'forest-stems'; canopies.name = 'forest-canopies';
  root.add(stems, canopies);
  if (trunks.length) instances(stems, broadleafTrunk, trunks, barkMaterial).name = 'tree-trunks';
  if (pines.length) instances(stems, treeTrunk, pines, barkMaterial).name = 'pine-trunks';
  if (birches.length) instances(stems, birchTrunk, birches, birchMaterial).name = 'birch-trunks';
  if (crowns.length) instances(canopies, wild ? wildLeaves : treeLeaves, crowns, foliageMaterial).name = 'tree-crowns';
  if (conifers.length) instances(canopies, pineCrown, conifers, foliageMaterial).name = 'pine-crowns';
  if (bushes.length) instances(root, shrubCrown, bushes, foliageMaterial).name = 'forest-shrubs';
  if (contacts.length) instances(root, shadeGeometry, contacts, shadowMaterial).name = 'tree-shadows';
  if (shade && dapples.length) {
    const mesh = instances(root, shadeGeometry, dapples, dappleMaterial);
    mesh.name = 'canopy-shadows';
    shade.push({ mesh, capacity: mesh.count, partsPerPlant: 1, effectsOnly: true });
  }
  stems.userData.cameraBounds = new Box3().setFromObject(stems);
  canopies.userData.cameraBounds = new Box3().setFromObject(canopies);
  return [stems, canopies];
}
