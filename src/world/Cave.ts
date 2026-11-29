import { Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, PointLight, Vector2 } from 'three';
import { caveCreatureHeight, caveCreatureRadius, caveCreatures, caveCrystals, caveX } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { CaveBloom } from './CaveBloom';
import { CavePortal } from './CavePortal';
import { bake } from './Batch';
import { joint, part } from './Models';
import { softMask, surfaces } from './Textures';

const crystalShape = new LatheGeometry([
  new Vector2(0, -1), new Vector2(0.64, -1), new Vector2(1, 0.34), new Vector2(0, 1),
], 5).toNonIndexed();
crystalShape.computeVertexNormals();
const crystalMaterials = [
  new MeshLambertMaterial({ color: 0xc08ddd, emissive: 0x9259ad, emissiveIntensity: 0.64 }),
  new MeshLambertMaterial({ color: 0xecd0f7, emissive: 0x9a65b7, emissiveIntensity: 0.58 }),
];

export class Cave {
  readonly root = new Group();
  readonly portal = new CavePortal();
  private readonly creatures: CaveBloom[] = [];
  private readonly mainCrystals = new InstancedMesh(crystalShape, crystalMaterials[1], caveCrystals.length);
  private readonly sideCrystals = new InstancedMesh(crystalShape, crystalMaterials[0], caveCrystals.length * 2);
  private readonly crystalTransform = new Object3D();
  private readonly shard = new Object3D();
  private readonly shardMatrix = new Matrix4();
  private struckCrystal = -1;

  constructor(physics: PhysicsWorld, cameraObstacles: Set<Object3D>) {
    this.root.name = 'hush-cave';
    this.root.visible = false;
    const rock = joint(this.root, 'limestone');
    const rockTint = [0x647486, 0x657483, 0x77788b, 0x5c7385];
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number) => {
      part(rock, 'box', tint, x, y, z, w, h, d, surfaces.stone);
      physics.box(x, y, z, w, h, d);
    };
    box(caveX, -0.28, -10.6, 13.5, 0.56, 43.2, 0x7d8182);
    box(caveX, 5.37, -10.6, 14.6, 0.75, 43.2, 0x4d5a70);
    box(caveX, 2.62, 10.7, 15, 5.3, 1.2, 0x647389);
    for (const side of [-1, 1]) {
      for (let row = 0; row < 8; row++) {
        const z = 7.45 - row * 5.3;
        const x = caveX + side * (6.45 + Math.sin(row * 2.8 + side) * 0.32);
        box(x, 2.45, z, 2.1, 5.01, 5.38, rockTint[row % 4]);
        const bulge = part(rock, 'leaf', rockTint[(row + 2) % 4], x - side * 0.55, 2.26, z + 0.24,
          1.46, 2.8, 3.2, surfaces.stone);
        bulge.rotation.set(row * 0.13, row * 0.81, side * 0.15);
        part(rock, 'rock', 0x68758a, caveX + side * (2.1 + 0.23 * (row % 4)),
          4.64, z - 0.45, 0.6 + row % 3 * 0.22, 1.08, 0.52, surfaces.stone).rotation.y = row * 1.07;
      }
      box(caveX + side * 4.12, 2.5, -30.15, 5.30, 5, 1.4, 0x6d7984);
      for (let i = 0; i < 3; i++) {
        part(rock, 'rock', rockTint[i], caveX + side * (1.75 + i * 0.23), 0.6 + i * 0.83, -29.7,
          0.88, 0.81, 0.83, surfaces.stone).rotation.y = side * (0.2 + i);
      }
    }
    box(caveX, 4.1, -30.12, 3.01, 1.82, 1.4, 0x778491);
    part(rock, 'rock', 0x7e8891, caveX - 1.13, 2.93, -29.43, 0.84, 0.69, 0.71, surfaces.stone)
      .rotation.set(0.16, 0.7, 0.36);
    part(rock, 'rock', 0x829096, caveX + 0.97, 3.03, -29.54, 0.83, 0.67, 0.73, surfaces.stone)
      .rotation.set(0.2, -0.4, -0.47);
    for (let i = 0; i < 21; i++) {
      const z = 7 - i * 1.55;
      const x = caveX + (i % 2 ? -1 : 1) * (3.05 + Math.sin(i * 0.76) * 0.74);
      part(rock, 'rock', 0x888b8b, x, -0.028, z, 0.62 + (i % 3) * 0.16, 0.039, 0.37, surfaces.stone).rotation.y = i * 1.46;
    }
    bake(rock);
    cameraObstacles.add(rock);

    const daylight = new PointLight(0xffe8c6, 16, 13.5, 1.8);
    daylight.position.set(caveX, 2.3, -30.5);
    this.root.add(this.portal.mesh, daylight);
    const spill = new Mesh(new PlaneGeometry(4.3, 6.2),
      new MeshBasicMaterial({ color: 0xffe5ae, alphaMap: softMask, transparent: true, opacity: 0.30, depthWrite: false }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(caveX, 0.027, -28.73);
    this.root.add(spill);
    this.mainCrystals.name = 'crystal-traps';
    this.sideCrystals.name = 'crystal-shards';
    caveCrystals.forEach((_, i) => this.setCrystal(i, 0));
    this.root.add(this.mainCrystals, this.sideCrystals);
    caveCreatures.forEach((at, index) => {
      physics.characterBody(at[0], at[1], caveCreatureRadius, caveCreatureHeight);
      this.creatures.push(new CaveBloom(this.root, at, index, Math.atan2(caveX - at[0], 1.4)));
    });
    this.update(0);
  }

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
