import { AdditiveBlending, BufferAttribute, Color, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Object3D, PlaneGeometry, PointLight, Vector2 } from 'three';
import { caveBackZ, caveCreatureHeight, caveCreatureRadius, caveCreatures, caveCrystals, caveOpeningWidth, caveOpeningX, caveOpeningZ, caveRoomHeight, caveWallX, caveX } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { CaveBloom } from './CaveBloom';
import { CavePortal } from './CavePortal';
import { cavePassageWalls } from './CavePassage';
import { bake } from './Batch';
import { joint, part } from './Models';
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
  color: 0xff85da, alphaMap: softMask, transparent: true, opacity: 0.42, depthWrite: false, blending: AdditiveBlending,
});

function caveFloor(west: number, east: number, middle: number, length: number) {
  const geometry = new PlaneGeometry(east - west, length, 9, 44).rotateX(-Math.PI / 2);
  geometry.translate((west + east) / 2, 0, middle);
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const colors = new Float32Array(position.count * 3);
  const slate = new Color(0x5d586f), shale = new Color(0x7f6a82), exit = new Color(0xb394ac);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) - caveX, z = position.getZ(i);
    const pools = tileNoise((x + z * 0.31) / 30, z / 45, 7, 9);
    const rim = smooth(Math.abs(x), 2.4, 6.1);
    const spill = 1 - smooth(Math.hypot(x + 5.3, z - caveOpeningZ), 0.9, 8.5);
    tint.copy(slate).lerp(shale, pools * (0.91 - rim * 0.4)).lerp(exit, spill * 0.79);
    tint.toArray(colors, i * 3);
    uv.setXY(i, (x + z * 0.19) / 5.2, z / 6.2);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone }));
}

export class Cave {
  readonly root = new Group();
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
    this.root.visible = false;
    const rock = joint(this.root, 'limestone');
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => {
      part(rock, 'box', tint, x, y, z, w, h, d, surfaces.stone);
      physics.box(x, y, z, w, h, d);
    };
    const front = 10.7, length = front - caveBackZ + 1.3, middle = (front + caveBackZ) / 2;
    const westFloor = caveOpeningX - 0.65, eastFloor = caveX + 6.75, wallHeight = caveRoomHeight + 0.14;
    physics.box((westFloor + eastFloor) / 2, -0.28, middle, eastFloor - westFloor, 0.56, length);
    this.root.add(caveFloor(westFloor, eastFloor, middle, length));
    box(caveX, caveRoomHeight + 0.37, middle, 17.0, 0.74, length, 0x414665);
    box(caveX, wallHeight / 2, front, 15, wallHeight, 1.2, 0x475371);
    box(caveX, wallHeight / 2, caveBackZ, 14.6, wallHeight, 1.2, 0x625e7d);
    const halfWall = 1.05;
    const wall = (x: number, from: number, to: number, tint: number) =>
      box(x, wallHeight / 2, (from + to) / 2, halfWall * 2, wallHeight, to - from + 0.06, tint);
    wall(2 * caveX - caveWallX + halfWall, caveBackZ, front, 0x475170);
    wall(caveWallX - halfWall, caveBackZ, caveOpeningZ - caveOpeningWidth / 2, 0x575070);
    wall(caveWallX - halfWall, caveOpeningZ + caveOpeningWidth / 2, front, 0x535475);
    for (let i = 0; i < 36; i++) {
      const z = 7 - i * 1.55;
      const x = caveX + (i % 2 ? -1 : 1) * (3.05 + Math.sin(i * 0.76) * 0.74);
      part(rock, 'rock', i % 3 ? 0x65617f : 0x535b78, x, -0.020, z,
        0.62 + (i % 3) * 0.16, 0.068, 0.37, surfaces.stone).rotation.y = i * 1.46;
    }
    bake(rock);
    const passage = cavePassageWalls(physics);
    this.root.add(passage);
    for (const obstacle of [rock, passage, this.portal.mesh]) cameraObstacles.add(obstacle);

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
      this.shard.scale.set(radius * 1.61, 1, radius * 1.54);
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
