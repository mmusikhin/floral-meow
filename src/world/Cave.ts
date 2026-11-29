import { Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, PointLight, Vector2 } from 'three';
import { caveBackZ, caveCreatureHeight, caveCreatureRadius, caveCreatures, caveCrystals, caveOpeningWidth, caveOpeningX, caveOpeningZ, caveRoomHeight, caveWallX, caveX } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { CaveBloom } from './CaveBloom';
import { CavePortal } from './CavePortal';
import { cavePassageWalls } from './CavePassage';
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
    const front = 10.7, length = front - caveBackZ + 1.3, middle = (front + caveBackZ) / 2;
    const westFloor = caveOpeningX - 0.65, eastFloor = caveX + 6.75, wallHeight = caveRoomHeight + 0.14;
    box((westFloor + eastFloor) / 2, -0.28, middle, eastFloor - westFloor, 0.56, length, 0x7d8182);
    box(caveX, caveRoomHeight + 0.37, middle, 17.0, 0.74, length, 0x4d5a70);
    box(caveX, wallHeight / 2, front, 15, wallHeight, 1.2, 0x647389);
    box(caveX, wallHeight / 2, caveBackZ, 14.6, wallHeight, 1.2, 0x617083);
    for (const side of [-1, 1]) {
      for (let row = 0, high = front; high > caveBackZ; row++, high -= 5.3) {
        const low = Math.max(caveBackZ, high - 5.3);
        const atDoor = side < 0 && low < caveOpeningZ + 3 && high > caveOpeningZ - 3;
        const x = caveX + side * (6.45 + (atDoor ? 0 : Math.sin(row * 2.8 + side) * 0.32));
        const ranges = side < 0 ? [[low, Math.min(high, caveOpeningZ - caveOpeningWidth / 2)],
          [Math.max(low, caveOpeningZ + caveOpeningWidth / 2), high]] : [[low, high]];
        for (const [from, to] of ranges) {
          if (to <= from) continue;
          const z = (from + to) / 2;
          box(x, wallHeight / 2, z, 2.1, wallHeight, to - from + 0.06, rockTint[row % 4]);
          if (atDoor) continue;
          const bulge = part(rock, 'leaf', rockTint[(row + 2) % 4], x - side * 0.55, 2.26, z + 0.24,
            1.46, 2.8, 3.2, surfaces.stone);
          bulge.rotation.set(row * 0.13, row * 0.81, side * 0.15);
        }
      }
    }
    for (let i = 0; i < 36; i++) {
      const z = 7 - i * 1.55;
      const x = caveX + (i % 2 ? -1 : 1) * (3.05 + Math.sin(i * 0.76) * 0.74);
      part(rock, 'rock', 0x888b8b, x, -0.028, z, 0.62 + (i % 3) * 0.16, 0.039, 0.37, surfaces.stone).rotation.y = i * 1.46;
    }
    bake(rock);
    const passage = cavePassageWalls(physics);
    this.root.add(passage);
    for (const obstacle of [rock, passage, this.portal.mesh]) cameraObstacles.add(obstacle);

    const daylight = new PointLight(0xffe8c6, 16, 13.5, 1.8);
    daylight.position.set(caveOpeningX - 0.2, 2.3, caveOpeningZ);
    this.root.add(this.portal.mesh, daylight);
    const spill = new Mesh(new PlaneGeometry(6.2, 4.3),
      new MeshBasicMaterial({ color: 0xffe5ae, alphaMap: softMask, transparent: true, opacity: 0.30, depthWrite: false }));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(caveWallX + 0.8, 0.027, caveOpeningZ);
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
