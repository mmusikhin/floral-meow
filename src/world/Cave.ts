import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Object3D, PlaneGeometry, PointLight, Vector2 } from 'three';
import { caveBackZ, caveCreatureHeight, caveCreatureRadius, caveCreatures, caveCrystals, caveEndDepth, caveFrontZ,
  caveOpeningWidth, caveOpeningX, caveOpeningZ, caveRoomHeight, caveWallX, caveX } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { RegionGroup } from './RegionGroup';
import { CaveBloom } from './CaveBloom';
import { CavePortal } from './CavePortal';
import { cavePassageWalls } from './CavePassage';
import { bake } from './Batch';
import { joint, part } from './Models';
import { transformedVertices } from './SurfaceGeometry';
import { smooth, softMask, surfaces, tileNoise } from './Textures';

const crystalShape = new LatheGeometry([
  new Vector2(0.73, -1), new Vector2(1, 0.30), new Vector2(0, 1),
], 6).toNonIndexed();
crystalShape.computeVertexNormals();
const vertices = crystalShape.getAttribute('position'), normals = crystalShape.getAttribute('normal');
const crystalColors = new Float32Array(vertices.count * 3);
const violet = new Color(0xa743c9), pink = new Color(0xffa7ec), frost = new Color(0xfff0fb), tint = new Color();
for (let i = 0; i < vertices.count; i++) {
  const y = vertices.getY(i), facet = 0.5 + 0.5 * normals.getX(i);
  tint.copy(violet).lerp(pink, smooth(y, -0.75, 0.35) * (0.50 + 0.48 * facet));
  if (normals.getY(i) > 0) tint.lerp(frost, 0.49 + 0.45 * smooth(y, 0.30, 1));
  tint.toArray(crystalColors, i * 3);
}
crystalShape.setAttribute('color', new BufferAttribute(crystalColors, 3));
const crystalMaterials = [0xe29edd, 0xffdcf6].map((color, i) => {
  const material = new MeshLambertMaterial({ color, vertexColors: true, emissive: 0xfaa3e0, emissiveIntensity: 0.55 + i * 0.25 });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance *= vColor.rgb;
    `);
  };
  return material;
});
const glowGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const glowMaterial = new MeshBasicMaterial({
  color: 0xff85da, alphaMap: softMask, transparent: true, opacity: 0.30, depthWrite: false, blending: AdditiveBlending,
});

const coolStone = new Color(0x61778a), amberStone = new Color(0xad8564), shadowStone = new Color(0x384556);
const rockMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.caveStone, side: DoubleSide, flatShading: true });
const apertureMin = caveOpeningZ - caveOpeningWidth / 2, apertureMax = caveOpeningZ + caveOpeningWidth / 2;

function warmPool(x: number, z: number) {
  return Math.max(
    1 - smooth(Math.hypot(x + 5.3, z - caveOpeningZ), 0.75, 8.8),
    0.79 * (1 - smooth(Math.hypot(x - 2.5, (z - 4.3) * 0.56), 0.9, 6.1)),
    0.64 * (1 - smooth(Math.hypot(x + 4, (z + 28) * 0.76), 0.3, 5.9)),
  );
}

function stoneSurface(positions: number[], uv: number[], colors: number[], indices: number[], name: string) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const wall = new Mesh(geometry, rockMaterial);
  wall.name = name;
  wall.userData.cameraBounds = new Box3().setFromObject(wall);
  return wall;
}

function caveEnd(z: number, inward: number) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const columns = 15, rows = 11;
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const seed = col * 2.67 + row * 1.51 + inward * 0.74;
    const x = (col / columns - 0.5) * 11.6 + Math.sin(seed) * 0.22;
    const baseY = (row / rows) * (caveRoomHeight + 0.4) - 0.10;
    const y = baseY + Math.sin(seed + 0.74) * 0.24 * smooth(baseY, 0, 1.15);
    const spine = Math.sin(x * 1.52 + y * 0.67 + inward) * Math.cos(y * 1.3 - x * 0.47);
    const rim = smooth(Math.abs(x - 0.23 * y), 2.0, 5.2);
    const relief = (0.25 + 0.39 * rim + 0.31 * spine) * (0.23 + 0.77 * smooth(y, 0.6, 3.2));
    positions.push(caveX + x, y, z + inward * (0.06 + relief));
    uv.push((x + y * 0.36) / 4.1, (y - x * 0.16 + spine * 0.28) / 3.7);
    tint.copy(coolStone).lerp(amberStone, warmPool(x, z) * 0.84);
    tint.lerp(shadowStone, 0.22 + 0.12 * spine + 0.22 * smooth(y, 0.7, 6.5));
    colors.push(tint.r, tint.g, tint.b);
    if (!row || !col) continue;
    const b = row * (columns + 1) + col, a = b - columns - 1;
    if ((row + col) % 2) indices.push(a - 1, a, b, a - 1, b, b - 1);
    else indices.push(a - 1, a, b - 1, a, b, b - 1);
  }
  return stoneSurface(positions, uv, colors, indices, 'vault-end-wall');
}

function archSection(stations: number[]) {
  // Near-vertical at paw height, with a tighter silhouette in the upper half.
  const profile = [[-5.39, -0.07], [-5.37, 1.32], [-5.29, 2.66], [-4.84, 3.80], [-3.95, 4.86],
    [-2.57, 5.69], [-1.22, 6.39], [0.27, 6.89], [1.73, 6.22], [3.05, 5.51], [4.23, 4.53],
    [5.06, 3.66], [5.31, 2.63], [5.38, 1.27], [5.40, -0.07]];
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const [row, z] of stations.entries()) {
    for (const [i, [x, y]] of profile.entries()) {
      const sway = Math.sin(z * 0.64 + i * 1.36), fold = Math.sin(z * 0.28 + i * 2.07);
      const above = smooth(y, 1.65, 5.5);
      const gap = z >= apertureMin && z <= apertureMax;
      const vx = x + (gap && i <= 2 ? 0 : (sway * 0.26 + fold * 0.33) * above);
      const vy = y + (sway * 0.29 + fold * 0.39) * above;
      positions.push(caveX + vx, vy, z);
      uv.push((z + vx * 0.38) / 4.7, (i * 1.15 + z * 0.23 + sway * 0.33) / 5.1);
      tint.copy(coolStone).lerp(amberStone, warmPool(vx, z) * (1 - above * 0.45));
      tint.lerp(shadowStone, 0.10 + 0.22 * (1 - sway) / 2 + above * 0.28);
      colors.push(tint.r, tint.g, tint.b);
      if (row === 0 || i === 0 || (i <= 3 && gap && stations[row - 1] >= apertureMin)) continue;
      const b = row * profile.length + i, a = b - profile.length;
      if ((row + i) % 2) indices.push(a - 1, a, b, a - 1, b, b - 1);
      else indices.push(a - 1, a, b - 1, a, b, b - 1);
    }
  }
  return stoneSurface(positions, uv, colors, indices, 'vault-section');
}

function caveFloor(west: number, east: number, middle: number, length: number) {
  const geometry = new PlaneGeometry(east - west, length, 15, 75).rotateX(-Math.PI / 2);
  geometry.translate((west + east) / 2, 0, middle);
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const colors = new Float32Array(position.count * 3);
  const slate = new Color(0x566272), shale = new Color(0x7c7880), warm = new Color(0xb99068);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) - caveX, z = position.getZ(i);
    const pools = tileNoise((x + z * 0.31) / 30, z / 45, 7, 9);
    const rim = smooth(Math.abs(x), 2.4, 6.1);
    tint.copy(slate).lerp(shale, pools * (0.9 - rim * 0.4)).lerp(warm, warmPool(x, z) * (0.69 + pools * 0.31));
    tint.toArray(colors, i * 3);
    uv.setXY(i, (x + z * 0.25) / 3.2, (z + x * 0.19) / 4.1);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, map: surfaces.caveStone }));
}

export class Cave {
  readonly root = new RegionGroup();
  readonly portal = new CavePortal();
  private readonly creatures: CaveBloom[] = [];
  private readonly mainCrystals = new InstancedMesh(crystalShape, crystalMaterials[1], caveCrystals.length);
  private readonly sideCrystals = new InstancedMesh(crystalShape, crystalMaterials[0], caveCrystals.length * 2);
  private readonly halos = new InstancedMesh(glowGeometry, glowMaterial, caveCrystals.length);
  private readonly crystalTransform = new Object3D();
  private readonly shard = new Object3D();
  private readonly shardMatrix = new Matrix4();
  private struckCrystal = -1;

  constructor(physics: PhysicsWorld, cameraObstacles: Set<Object3D>) {
    this.root.name = 'hush-cave';
    const front = caveFrontZ, length = front - caveBackZ + 1.3, middle = (front + caveBackZ) / 2;
    const westFloor = caveOpeningX - 0.65, eastFloor = caveX + 6.75, wallHeight = caveRoomHeight + 0.14;
    physics.box((westFloor + eastFloor) / 2, -0.28, middle, eastFloor - westFloor, 0.56, length);
    this.root.add(caveFloor(westFloor, eastFloor, middle, length));
    physics.box(caveX, caveRoomHeight + 0.37, middle, 17.0, 0.74, length);
    physics.box(caveX, wallHeight / 2, front, 15, wallHeight, caveEndDepth);
    physics.box(caveX, wallHeight / 2, caveBackZ, 14.6, wallHeight, caveEndDepth);
    const halfWall = 1.05;
    const wall = (x: number, from: number, to: number) =>
      physics.box(x, wallHeight / 2, (from + to) / 2, halfWall * 2, wallHeight, to - from + 0.06);
    wall(2 * caveX - caveWallX + halfWall, caveBackZ, front);
    wall(caveWallX - halfWall, caveBackZ, apertureMin);
    wall(caveWallX - halfWall, apertureMax, front);
    const stations = [caveBackZ, apertureMin, apertureMax, front,
      ...Array.from({ length: 40 }, (_, i) => caveBackZ + 0.94 + i * 1.49)].sort((a, b) => a - b);
    const vault = joint(this.root, 'shale-vault');
    for (const [end, inward] of [[front, -1], [caveBackZ, 1]]) {
      const rock = caveEnd(end + inward * caveEndDepth / 2, inward);
      vault.add(rock);
      cameraObstacles.add(rock);
    }
    for (let i = 0; i < stations.length - 1; i += 9) {
      const wall = archSection(stations.slice(i, i + 10));
      vault.add(wall);
      cameraObstacles.add(wall);
    }

    const deposits = joint(this.root, 'cave-rubble');
    const rockTransform = new Matrix4();
    const solidRock = (rock: Mesh) => {
      rock.updateMatrix();
      const { x, y, z } = rock.position;
      rockTransform.copy(rock.matrix).setPosition(0, y, 0);
      physics.propBody(x, z, transformedVertices(rock.geometry, rockTransform));
    };
    const fungi = joint(this.root, 'cave-fungi');
    const overhangs = joint(this.root, 'vault-overhangs');
    for (let i = 0; i < 18; i++) {
      const z = 8.6 - i * 3.21, x = Math.sin(i * 2.37) * 2.08;
      const spur = part(overhangs, 'rock', i % 3 ? 0x516273 : 0x576a7a, caveX + x, 6.54 - Math.abs(x) * 0.19, z,
        0.36 + 0.16 * (i % 3), 0.49 + i % 5 * 0.10, 0.43 + i % 4 * 0.10, surfaces.caveStone);
      spur.rotation.set(0.18, i * 0.78, Math.sin(i * 1.49) * 0.29);
    }
    bake(overhangs);
    overhangs.userData.cameraBounds = new Box3().setFromObject(overhangs);
    cameraObstacles.add(overhangs);
    for (const side of [-1, 1]) for (let i = 0; i < 31; i++) {
      const z = front - 0.8 - i * 1.93 + Math.sin(i * 2.1 + side) * 0.44;
      if (side < 0 && Math.abs(z - caveOpeningZ) < 3.7) continue;
      const warm = warmPool(side * 5, z);
      const color = tint.copy(coolStone).lerp(amberStone, warm).getHex();
      const ledge = part(deposits, 'rock', color, caveX + side * 5.39, 0.26, z,
        0.30 + 0.27 * Math.abs(Math.sin(i * 2)), 0.38 + 0.44 * Math.abs(Math.cos(i * 1.71)), 0.70 + i % 4 * 0.11, surfaces.caveStone);
      ledge.rotation.set(i * 0.27, i * 0.73, side * 0.23);
      solidRock(ledge);
      const shard = part(deposits, 'rock', color, caveX + side * (4.72 + Math.sin(i) * 0.23), 0.022, z + 0.72,
        0.16 + i % 4 * 0.063, 0.062, 0.13 + i % 3 * 0.073, surfaces.caveStone);
      shard.rotation.y = i * 1.46;
      solidRock(shard);
      if (i % 5 !== (side > 0 ? 2 : 1)) continue;
      for (let j = 0; j < 3; j++) {
        const size = 0.20 + j * 0.10;
        const x = caveX + side * (5.12 - j * 0.14), y = 0.21 + j * 0.21;
        part(fungi, 'cylinder', 0x9aa78d, x, y / 2, z + j * 0.30, 0.043, y, 0.045);
        part(fungi, 'leaf', 0x86bcb0, x, y, z + j * 0.30, size, size * 0.48, size * 0.85);
        part(fungi, 'leaf', 0xdbc799, x, y - size * 0.16, z + j * 0.30, size * 0.9, size * 0.21, size * 0.76);
      }
    }
    bake(deposits); bake(fungi);
    const passage = cavePassageWalls(physics);
    this.root.add(passage);
    for (const obstacle of [passage, this.portal.mesh]) cameraObstacles.add(obstacle);

    const daylight = new PointLight(0xffdbbd, 23, 15, 1.8);
    daylight.position.set(caveOpeningX - 0.2, 2.3, caveOpeningZ);
    this.root.add(this.portal.mesh, daylight);
    const spill = new Mesh(new PlaneGeometry(6.2, 4.3),
      new MeshBasicMaterial({ color: 0xffe5ae, alphaMap: softMask, transparent: true, opacity: 0.30, depthWrite: false }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(caveWallX + 0.8, 0.027, caveOpeningZ);
    this.root.add(spill);
    this.mainCrystals.name = 'crystal-traps';
    this.sideCrystals.name = 'crystal-shards';
    caveCrystals.forEach(({ at: [x, z], radius }, i) => {
      this.setCrystal(i, 0);
      this.shard.position.set(x, 0.008, z);
      this.shard.rotation.set(0, 0, 0);
      this.shard.scale.set(radius * 0.96, 1, radius * 0.92);
      this.shard.updateMatrix();
      this.halos.setMatrixAt(i, this.shard.matrix);
    });
    this.halos.name = 'crystal-floor-glow';
    this.root.add(this.halos, this.mainCrystals, this.sideCrystals);
    caveCreatures.forEach((at, index) => {
      physics.characterBody(at[0], at[1], caveCreatureRadius, caveCreatureHeight);
      this.creatures.push(new CaveBloom(this.root, at, index, Math.atan2(caveX - at[0], 1.4)));
    });
    this.update(0);
  }

  setEffects(enabled: boolean) { this.halos.visible = enabled; }

  update(time: number, challenge?: CaveChallenge) {
    this.creatures.forEach(creature => creature.update(time, challenge));
    const hit = challenge?.touchedCrystal ?? -1;
    if (this.struckCrystal !== hit && this.struckCrystal !== -1) this.setCrystal(this.struckCrystal, 0);
    this.struckCrystal = hit;
    if (hit !== -1) this.setCrystal(hit, Math.sin(time * 38) * 0.13 * (1 - challenge!.lungeAmount));
  }

  private setCrystal(i: number, tilt: number) {
    const { at: [x, z], radius, height } = caveCrystals[i];
    this.crystalTransform.position.set(x, 0, z);
    this.crystalTransform.rotation.set(tilt, i * 1.787, 0);
    this.crystalTransform.updateMatrix();
    for (const side of [-1, 0, 1]) {
      const main = side === 0, size = height * (main ? 1 : 0.54), width = radius * (main ? 0.50 : 0.33);
      this.shard.position.set(side * radius * 0.49, size * 0.48, Math.abs(side) * radius * 0.22);
      this.shard.scale.set(width, size * 0.5, width);
      this.shard.rotation.set(side * 0.10, side * 1.2, -side * 0.23);
      this.shard.updateMatrix();
      this.shardMatrix.multiplyMatrices(this.crystalTransform.matrix, this.shard.matrix);
      if (main) this.mainCrystals.setMatrixAt(i, this.shardMatrix);
      else this.sideCrystals.setMatrixAt(i * 2 + Number(side > 0), this.shardMatrix);
    }
    this.mainCrystals.instanceMatrix.needsUpdate = true;
    this.sideCrystals.instanceMatrix.needsUpdate = true;
  }
}
