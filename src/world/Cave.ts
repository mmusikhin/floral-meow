import { Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Vector2 } from 'three';
import type { Object3D } from 'three';
import { caveCreatures, caveGates, caveX, twigs } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { CaveBloom } from './CaveBloom';
import { CavePortal } from './CavePortal';
import { bake } from './Batch';
import { joint, paint, part } from './Models';
import { softMask, surfaces } from './Textures';

const crystalShape = new LatheGeometry([
  new Vector2(0, -1), new Vector2(0.72, -0.94), new Vector2(1, 0.34), new Vector2(0, 1),
], 5).toNonIndexed();
crystalShape.computeVertexNormals();

export class Cave {
  readonly root = new Group();
  readonly portal = new CavePortal();
  private readonly creatures: CaveBloom[] = [];
  private readonly branches: Group[] = [];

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
    for (const [i, gate] of caveGates.entries()) {
      const { z, left, right } = gate;
      for (const [from, to] of [[-6.3, left], [right, 6.3]]) {
        const width = to - from, x = caveX + (from + to) / 2;
        box(x, 1.30, z, width, 2.60, 0.95, rockTint[i]);
        const shelf = part(rock, 'rock', rockTint[(i + 1) % 4], x, 2.29, z - 0.04,
          width * 0.51, 0.65, 0.62, surfaces.stone);
        shelf.rotation.y = (i % 2 ? -1 : 1) * 0.09;
      }
    }
    for (let i = 0; i < 21; i++) {
      const z = 7 - i * 1.55;
      const x = caveX + Math.sin(i * 0.76) * 2;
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
    const glow = joint(this.root, 'crystals');
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1, x = caveX + side * (4.24 + (i % 3) * 0.2);
      const z = 5 - i * 3.0;
      for (let j = 0; j < 3; j++) {
        const tint = i % 4 === 1 ? (j % 2 ? 0xc6b0e1 : 0xa792ce) : (j % 2 ? 0xb1e2d8 : 0x79c4c6);
        const crystal = new Mesh(crystalShape, paint(tint));
        crystal.position.set(x + j * 0.14, 0.27 + j * 0.09, z + j * 0.20);
        crystal.scale.set(0.15 + j * 0.02, 0.33 + j * 0.1, 0.16);
        glow.add(crystal);
        crystal.rotation.set(0.2 + j * 0.19, i * 0.92, side * 0.3);
      }
    }
    bake(glow);

    twigs.forEach(([x, z], i) => {
      const twig = joint(this.root, 'dry-twig-' + i, x, 0.04, z);
      twig.rotation.y = i * 1.787;
      part(twig, 'cylinder', 0xb59369, 0, 0, 0, 0.035, 1.05, 0.038, surfaces.wood).rotation.z = Math.PI / 2;
      part(twig, 'cylinder', 0xe0bc89, -0.20, 0, 0.13, 0.022, 0.46, 0.022, surfaces.wood)
        .rotation.set(0.71, 0, Math.PI / 2);
      part(twig, 'cylinder', 0x937556, 0.24, 0.009, -0.095, 0.027, 0.45, 0.027, surfaces.wood)
        .rotation.set(-0.63, 0, Math.PI / 2);
      bake(twig);
      this.branches.push(twig);
    });
    caveCreatures.forEach((at, index) => {
      physics.characterBody(at[0], at[1], 0.45, 0.96);
      this.creatures.push(new CaveBloom(this.root, at, index, Math.atan2(caveX - at[0], 1.4)));
    });
    this.update(0);
  }

  update(time: number, challenge?: CaveChallenge) {
    this.creatures.forEach(creature => creature.update(time, challenge));
    this.branches.forEach((branch, i) => {
      branch.rotation.x = challenge?.touching.has(i) ? -0.1 + Math.sin(time * 18) * 0.035 : 0;
    });
  }
}
