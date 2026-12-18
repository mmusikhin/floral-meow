import RAPIER from '@dimforge/rapier3d-compat';
import { Box3, BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/core/PhysicsWorld';
import { OrbitCamera } from '../../src/player/OrbitCamera';
import { PlayerVisual } from '../../src/player/PlayerVisual';
import { PlayerController, swingDuration } from '../../src/player/PlayerController';
import { World } from '../../src/world/World';
import { QuestLog, fresh } from '../../src/systems/Progress';
import type { Point } from '../../src/content/types';
import { stoneOutline, stoneTopScale } from '../../src/content/stoneShapes';
import { caveCreatures, caveEntry, caveMouth, caveRoomHeight, caveX, forestOpening, forestOutward, forestPosition, forestRecessDepth } from '../../src/content/cave';
import { Fishing, castDuration, reelDuration } from '../../src/systems/Fishing';
import { FishingVisual } from '../../src/world/FishingVisual';
import { CaveChallenge } from '../../src/systems/CaveChallenge';
import { clearsCedarPeak, insideSummitOpening, ledges, mountainLaunch, summit, terraceOutline } from '../../src/content/mountain';
import { nearestTarget } from '../../src/systems/Interaction';
import { checkpoints, flowers as questFlowers, glade, gladeEntry, mountain, npcs, pipGarden, quests, river, water, worldBounds } from '../../src/content/world';
import { cameraConfig, movement, STEP, tripDuration, tripTiming } from '../../src/game/GameConfig';
import { caveRoute } from '../shared/caveRoute';

describe('world collision and platforming', () => {
  let physics: PhysicsWorld, player: PlayerController, world: World;
  beforeAll(async () => {
    physics = await PhysicsWorld.create();
    world = new World(physics);
    player = new PlayerController(physics);
  });
  function step(x = 0, z = 0, yaw = 0, jump = false, sprint = false) { player.update(STEP, x, z, yaw, jump, sprint); }
  function idle(ticks = 12) { for (let i = 0; i < ticks; i++) step(); }
  function spawn(x: number, z: number, groundY = 0) {
    world.streamAt(x, z);
    player.teleport(x, z, Math.PI, groundY + player.height + movement.skin + 0.04);
    idle();
  }
  const isWet = () => world.inWater(player.position, player.height);

  it('streams solid ground across the authored boundary and keeps the chunk count bounded', () => {
    spawn(worldBounds[1] - 1.2, -2.2);
    for (let i = 0; i < 130; i++) {
      step(1);
      world.streamAt(player.position.x, player.position.z, false);
      world.loadNextChunk();
    }
    expect(player.position.x).toBeGreaterThan(worldBounds[1] + 4);
    expect(player.grounded).toBe(true);
    for (const x of [160, 385, -290]) {
      spawn(x, 30);
      expect(player.grounded).toBe(true);
      expect(world.loadedChunks).toBeLessThanOrEqual(25);
    }
  });

  it('streams deterministic grass and flowers on dry ground well beyond the authored map', () => {
    world.setQuality('medium');
    world.streamAt(200, -30);
    const tile = () => world.scene.getObjectByName('wilderness-6:1');
    const patch = () => {
      const grass = tile()?.getObjectByName('grass-tufts');
      const flowers = tile()?.getObjectByName('wildflower-petals');
      expect(grass).toBeInstanceOf(InstancedMesh);
      expect(flowers).toBeInstanceOf(InstancedMesh);
      return [grass as InstancedMesh, flowers as InstancedMesh];
    };
    const matrix = new Matrix4();
    const [grass, flowers] = patch();
    const treeMeshes = world.scene.getObjectByName('wilderness-6:3')!.children
      .filter(mesh => world.cameraObstacles.has(mesh));
    expect(treeMeshes).toHaveLength(2);
    const originalCounts = [grass.count, flowers.count];
    expect(grass.count).toBeGreaterThan(0);
    expect(flowers.count).toBeGreaterThan(0);
    for (const mesh of [grass, flowers]) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const z = matrix.elements[14];
        expect(z < water.north || z > water.south).toBe(true);
      }
    }
    grass.getMatrixAt(0, matrix);
    const original = matrix.elements.slice();
    world.streamAt(500, 200);
    expect(tile()).toBeUndefined();
    expect(treeMeshes.some(mesh => world.cameraObstacles.has(mesh))).toBe(false);
    world.streamAt(200, -30);
    const regenerated = patch();
    expect(regenerated.map(mesh => mesh.count)).toEqual(originalCounts);
    regenerated[0].getMatrixAt(0, matrix);
    expect(matrix.elements).toEqual(original);
    world.setQuality('low');
    expect(regenerated[0].count).toBeLessThan(originalCounts[0]);
    expect(regenerated[1].count % 5).toBe(0);
  });

  it('keeps trunks and the full crown radius out of Cedar Peak', () => {
    const matrix = new Matrix4(), center = new Vector3(), scale = new Vector3();
    let crowns = 0;
    world.scene.traverse(mesh => {
      if (!(mesh instanceof InstancedMesh) || (mesh.name !== 'tree-trunks' && mesh.name !== 'tree-crowns')) return;
      if (mesh.name === 'tree-crowns') crowns += mesh.count;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        center.setFromMatrixPosition(matrix);
        scale.setFromMatrixScale(matrix);
        expect(clearsCedarPeak(center.x, center.z, Math.max(scale.x, scale.z))).toBe(true);
      }
    });
    expect(crowns).toBeGreaterThan(50);
  });

  it('keeps the rendered trails, resting stones and flowers clear of ground vegetation', () => {
    world.setQuality('high');
    try {
      const root = world.scene.getObjectByName('trail')!.parent!;
      const matrix = new Matrix4();
      const center = new Vector3(), scale = new Vector3();
      const kinds = ['grass-tufts', 'wildflower-stems', 'wildflower-petals', 'wildflower-centers', 'forest-shrubs'];
      const cover = root.children.flatMap(mesh => {
        if (!(mesh instanceof InstancedMesh) || !kinds.includes(mesh.name)) return [];
        const vertices = mesh.geometry.getAttribute('position');
        const spread = Math.max(...Array.from({ length: vertices.count }, (_, i) => Math.hypot(vertices.getX(i), vertices.getZ(i))));
        return Array.from({ length: mesh.count }, (_, i) => {
          mesh.getMatrixAt(i, matrix);
          center.setFromMatrixPosition(matrix); scale.setFromMatrixScale(matrix);
          return { x: center.x, z: center.z, reach: spread * Math.max(scale.x, scale.z), kind: mesh.name };
        });
      });
      const overlaps = (plant: typeof cover[number], x: number, z: number, radius: number) =>
        (plant.x - x) ** 2 + (plant.z - z) ** 2 < (plant.reach + radius - 0.0001) ** 2;
      expect(cover.length).toBeGreaterThan(500);
      for (const { at: [x, z], elevation, radius } of checkpoints) {
        if (!elevation && radius > 0) expect(cover.find(plant => overlaps(plant, x, z, 0.74))).toBeUndefined();
      }
      for (const { at: [x, z], elevation } of questFlowers) {
        if (!elevation) expect(cover.find(plant => overlaps(plant, x, z, 0.53))).toBeUndefined();
      }
      const grass = cover.filter(plant => plant.kind === 'grass-tufts');
      const wildflowers = cover.filter(plant => plant.kind === 'wildflower-stems');
      expect(wildflowers.length).toBeGreaterThan(20);
      expect(wildflowers.find(flower => grass.some(plant => overlaps(plant, flower.x, flower.z, 0.123)))).toBeUndefined();
      for (const trail of root.children) {
        if (!(trail instanceof Mesh) || trail.name !== 'trail') continue;
        const points = trail.geometry.getAttribute('position');
        for (let i = 0; i < points.count; i++) {
          expect(cover.find(plant => overlaps(plant, points.getX(i), points.getZ(i), 0)), `trail at ${points.getX(i)},${points.getZ(i)}`).toBeUndefined();
        }
      }
    } finally { world.setQuality('medium'); }
  });

  it('walks across the southern edge of the authored meadow without falling into a seam', () => {
    spawn(0, worldBounds[3] - 0.8);
    for (let tick = 0; tick < 50; tick++) {
      step(0, 1, Math.PI);
      world.streamAt(player.position.x, player.position.z);
      expect(player.grounded).toBe(true);
    }
    expect(player.position.z).toBeGreaterThan(worldBounds[3] + 1.8);
  });

  it('continues the river in the generated world without a dry route around it', () => {
    spawn(130, water.south + 1.2);
    let wet = false;
    for (let i = 0; i < 80; i++) {
      step(0, 1);
      if (isWet()) { wet = true; break; }
    }
    expect(wet).toBe(true);
  });

  it('keeps distant scenery in place while adding and removing nearby terrain collisions', () => {
    world.streamAt(200, -30);
    const distant = world.scene.getObjectByName('wilderness-6:5');
    expect(distant).toBeDefined();
    expect(physics.hasFooting(200, 0, 81, player.collider)).toBe(false);
    world.streamAt(200, 5);
    physics.world.step();
    expect(world.scene.getObjectByName('wilderness-6:5')).toBe(distant);
    expect(physics.hasFooting(200, 0, 81, player.collider)).toBe(true);
    world.streamAt(200, -30);
    physics.world.step();
    expect(world.scene.getObjectByName('wilderness-6:5')).toBe(distant);
    expect(physics.hasFooting(200, 0, 81, player.collider)).toBe(false);
  });

  it('lets a deliberate sprint route gather all ten glade flowers and escape', () => {
    world.streamAt(...gladeEntry.at);
    player.teleport(...gladeEntry.at, Math.PI / 2);
    world.resetPlants();
    const route: (Point | number)[] = [[21.65, -16.9], 0, [21.05, -23], [24.5, -23], 1, 2,
      [32.4, -16.45], [35.6, -17.5], 3, 4, 5, 6, 7, 8, [61.9, -17.6], [63.15, -16.6], [64.65, -15.8], 9,
      [63.30, -12.95], [63.65, -10.6], [64.5, -6.3], [59.2, -5.2], [49, -5.7], [43, -7], [36.9, -8.2],
      [27, -7.5], [22, -10], gladeEntry.at];
    const log = new QuestLog({ ...fresh(), completed: ['yellow-flowers'], active: 'blue-flowers' });
    const tick = (target: Point, speed: number) => {
      const { x, z } = player.position;
      step(0, speed, Math.atan2(target[0] - x, z - target[1]), false, true);
      expect(world.updatePlants(STEP, player.position, player.height, player.vulnerable),
        `bitten at ${x.toFixed(2)}, ${z.toFixed(2)} while heading to ${target}`).toBe(false);
    };
    for (const goal of route) {
      const flower = typeof goal === 'number' ? glade.flowers[goal] : undefined;
      const target = typeof goal === 'number' ? glade.flowers[goal].at : goal;
      const left = () => Math.hypot(target[0] - player.position.x, target[1] - player.position.z);
      const range = flower ? 0.99 : 0.32;
      for (let i = 0; i < 390 && left() >= range; i++) tick(target, 1);
      expect(left()).toBeLessThan(range);
      if (flower) {
        expect(log.gather(flower.id)).toBe(true);
        player.interact();
        for (let i = 0; i < 16; i++) tick(target, 0);
      }
    }
    expect(log.deliver(quests[1], 'pip')).toBe(true);
  });

  it('allows a sword hit to disarm a plant for eight seconds and a shield to block only covered angles', () => {
    world.resetPlants();
    const plant = world.plants[0];
    const [x, z] = plant.at;
    const position = new Vector3(x, 0.60, z + 1.55);
    expect(world.swing(position, 0, Math.PI)).toBe(true);
    expect(plant.phase).toBe('stunned');
    const sounds: string[] = [];
    const stepPlants = (facing?: number) => world.updatePlants(STEP, position, player.height, true, facing, sound => sounds.push(sound));
    for (let i = 0; i < 479; i++) expect(stepPlants()).toBe(false);
    expect(plant.phase).toBe('stunned');
    expect(stepPlants()).toBe(false);
    expect(plant.phase).toBe('idle');
    for (let i = 0; i < 72 && !plant.deflected; i++) expect(stepPlants(Math.PI)).toBe(false);
    expect(plant.phase).toBe('recover');
    expect(plant.deflected).toBe(true);
    const contact = plant.pose.forward;
    expect(contact).toBeGreaterThan(0.35);
    expect(contact).toBeLessThan(0.55);
    expect(stepPlants(Math.PI)).toBe(false);
    expect(plant.pose.forward).toBeLessThan(contact);
    expect(sounds.slice(0, 3)).toEqual(['warning', 'lunge', 'shield']);
    world.resetPlants();
    let bitten = false;
    for (let i = 0; i < 72 && !bitten; i++) bitten = stepPlants(0);
    expect(bitten).toBe(true);
    world.resetPlants();
    for (let i = 0; i < 72; i++) expect(stepPlants(Math.PI / 2)).toBe(false);
    expect(plant.phase).toBe('recover');
    expect(plant.deflected).toBe(true);
    world.resetPlants();
    bitten = false;
    for (let i = 0; i < 72 && !bitten; i++) bitten = stepPlants(Math.PI * 0.45);
    expect(bitten).toBe(true);
    world.resetPlants();
    bitten = false;
    for (let i = 0; i < 72 && !bitten; i++) bitten = stepPlants(Math.PI * 1.31);
    expect(bitten).toBe(true);
  });

  it('blocks walking through the stem of a snapflower', () => {
    world.resetPlants();
    const [x, z] = world.plants[0].at;
    spawn(x, z + 2.25);
    for (let i = 0; i < 70; i++) step(0, 1);
    expect(player.position.z - z).toBeGreaterThan(0.64);
    expect(player.position.z - z).toBeLessThan(1.05);
    for (let i = 0; i < 24; i++) step(1);
    expect(player.position.x - x).toBeGreaterThan(0.9);
  });

  it('blocks walking through the extended head of a recovering snapflower', () => {
    world.resetPlants();
    const plant = world.plants[0], [x, z] = plant.at;
    const bait = new Vector3(x, player.height, z + 2.2);
    for (let i = 0; i < 80 && plant.phase !== 'recover'; i++) world.updatePlants(STEP, bait, player.height, true);
    expect(plant.phase).toBe('recover');
    spawn(x - 1.55, z + plant.pose.forward);
    for (let i = 0; i < 25; i++) {
      step(1);
      world.updatePlants(STEP, player.position, player.height, false);
    }
    expect(plant.pose.forward).toBeGreaterThan(1.7);
    expect(player.position.x).toBeLessThan(x - 0.85);
    world.resetPlants();
  });

  it('blocks walking through either NPC without blocking access to their side', () => {
    for (const npc of npcs) {
      const [x, z] = npc.at;
      spawn(x, z + 2);
      for (let i = 0; i < 70; i++) step(0, 1);
      expect(player.position.z - z).toBeGreaterThan(0.86);
      expect(player.position.z - z).toBeLessThan(1.08);
      for (let i = 0; i < 24; i++) step(1);
      expect(player.position.x - x).toBeGreaterThan(0.9);
    }
  });

  it('makes an NPC recoil away from a hit and recover on its original spot', () => {
    const [x, z] = river.npcs[0].at;
    const npc = world.scene.getObjectByName('finch')!;
    const pose = npc.getObjectByName('pose')!, head = pose.getObjectByName('head')!;
    const at = pose.getWorldPosition(new Vector3());
    world.swing(new Vector3(x, 0.55, z + 1.3), 0, Math.PI);
    world.update(0.12, 0.12);
    expect(pose.getWorldPosition(new Vector3()).z).toBeLessThan(at.z - 0.08);
    expect(Math.abs(head.rotation.x)).toBeGreaterThan(0.12);
    expect(npc.position.z).toBe(z);
    world.update(0.55, 0.67);
    expect(pose.getWorldPosition(new Vector3()).distanceTo(at)).toBeLessThan(0.001);
  });

  it('stops the kitten at Pip’s raised beds and watering can while keeping the trail open', () => {
    const garden = world.scene.getObjectByName('pip-garden')!;
    const [first, second] = garden.children.filter(child => child.name === 'raised-bed');
    const can = garden.getObjectByName('watering-can')!;
    for (const bed of [first, second]) {
      const soil = bed.getObjectByName('bed-soil') as Mesh;
      soil.geometry.computeBoundingBox();
      const bounds = soil.geometry.boundingBox!;
      expect(bounds.max.x).toBeCloseTo(2.08);
      expect(bounds.max.z).toBeCloseTo(0.68);
      expect(bounds.max.y - bounds.min.y).toBeCloseTo(0);
    }
    for (const object of [first, second, can]) {
      const { x, z } = object.getWorldPosition(new Vector3());
      spawn(x, z + 1.55);
      for (let tick = 0; tick < 45; tick++) step(0, 1);
      const clearance = player.position.z - z;
      expect(clearance, object.name).toBeGreaterThan(object === can ? 0.38 : 1.02);
      expect(clearance, object.name).toBeLessThan(1.22);
    }
    const [, z] = glade.npcs[0].at;
    spawn(8, z);
    for (let tick = 0; tick < 75; tick++) step(1);
    expect(player.position.x).toBeGreaterThan(12);
    expect(player.grounded).toBe(true);
  });

  it('normalizes diagonal movement and applies a single jump on a single press', () => {
    spawn(0, 10);
    for (let i = 0; i < 36; i++) step(1, 1);
    expect(Math.hypot(player.velocity.x, player.velocity.z)).toBeCloseTo(movement.speed, 2);
    spawn(0, 10);
    step(0, 0, 0, true);
    expect(player.state).toBe('jumping');
    idle(85);
    expect(player.state).toBe('idle');
    expect(player.grounded).toBe(true);
  });

  it('stops immediately for dialogue and restores the avatar at full size after a respawn', () => {
    spawn(0, 4);
    for (let i = 0; i < 15; i++) step(0, 1);
    expect(player.state).toBe('moving');
    player.halt();
    expect(player.state).toBe('idle');
    expect(player.position.toArray()).toEqual(player.previous.toArray());
    expect(player.velocity.length()).toBe(0);
    const visual = new PlayerVisual();
    const model = visual.root.getObjectByName('cat')!;
    player.eaten();
    idle(20);
    visual.update(player, STEP, 0, 1, true, false);
    expect(model.scale.x).toBeLessThan(0.2);
    player.respawn();
    visual.update(player, STEP, 0, 1, true, false);
    expect(model.scale.x).toBe(1);
    player.drown();
    idle(20);
    player.respawn();
    visual.update(player, STEP, 0, 1, true, false);
    expect(model.scale.x).toBe(1);
    expect(model.position.y).toBe(0);
  });

  it('jumps higher once per landing with the frog and bounces repeatedly with the pogo stick', () => {
    spawn(0, 8);
    const floor = player.position.y;
    step(0, 0, 0, true);
    for (let i = 0; i < 20; i++) step();
    const usual = player.position.y - floor;
    spawn(0, 8);
    player.update(STEP, 0, 0, 0, true, false, 'frog');
    const impulse = player.velocity.y;
    let peak = 0;
    for (let i = 0; i < 85; i++) {
      player.update(STEP, 0, 0, 0, i === 4, false, 'frog');
      peak = Math.max(peak, player.position.y - floor);
      if (i === 4) expect(player.velocity.y).toBeLessThan(impulse);
    }
    expect(peak).toBeGreaterThan(usual * 1.65);
    expect(player.grounded).toBe(true);
    let jumps = 0;
    for (let i = 0; i < 90; i++) {
      const before = player.state as string;
      player.update(STEP, 1, 0, 0, false, false, 'pogo');
      if (before !== 'jumping' && (player.state as string) === 'jumping') jumps++;
    }
    expect(jumps).toBeGreaterThanOrEqual(2);
    expect(player.velocity.x).toBeGreaterThan(movement.speed);
  });

  it('keeps the kitten’s paws on the pogo grips and pedals while bouncing', () => {
    spawn(0, 8);
    const visual = new PlayerVisual();
    const cat = visual.root.getObjectByName('cat')!;
    const pogo = visual.root.getObjectByName('pogo')!;
    const paws = cat.children.filter(child => child.name === 'paw');
    const bounds = new Box3();
    for (let tick = 0; tick < 40; tick++) {
      player.update(STEP, 0, 0, 0, false, false, 'pogo');
      visual.update(player, STEP, tick * STEP, 0.5, true, false, 'pogo');
      visual.root.updateMatrixWorld(true);
      expect(pogo.visible).toBe(true);
      for (const [i, side] of [-1, 1].entries()) {
        const grip = pogo.localToWorld(new Vector3(side * 0.29, 0.72, 0));
        bounds.setFromObject(paws[i * 2 + 1], true);
        expect(bounds.distanceToPoint(grip)).toBeLessThan(0.008);
        const pedal = pogo.localToWorld(new Vector3(side * 0.18, 0.188, 0));
        expect(bounds.setFromObject(paws[i * 2], true).min.y).toBeCloseTo(pedal.y, 2);
      }
    }
  });

  it('shows the frog only once the rider is seated, on the first step in open space', () => {
    spawn(0, 7);
    const visual = new PlayerVisual();
    const frog = visual.root.getObjectByName('frog')!;
    visual.update(player, STEP, 0, 0, true, false, 'frog');
    expect(frog.visible).toBe(false);
    player.update(STEP, 0, 0, 0, false, false, 'frog');
    visual.update(player, STEP, STEP, 0, true, false, 'frog');
    expect(frog.visible).toBe(true);
    expect(visual.root.getObjectByName('cat')!.position.y).toBeCloseTo(0.43);
  });

  it('cycles the frog’s feet while moving on the ground and tucks them for a jump', () => {
    spawn(0, 7);
    const visual = new PlayerVisual();
    const legs = visual.root.getObjectByName('frog')!.children.filter(leg => leg.name === 'front-leg');
    const swings: number[] = [];
    for (let tick = 0; tick < 60; tick++) {
      player.update(STEP, 0, 1, Math.PI, false, false, 'frog');
      visual.update(player, STEP, tick * STEP, 1, true, false, 'frog');
      swings.push(legs[0].rotation.x);
    }
    expect(Math.min(...swings)).toBeLessThan(-0.4);
    expect(Math.max(...swings)).toBeGreaterThan(0.4);
    expect(legs[0].rotation.x).toBeCloseTo(-legs[1].rotation.x);
    player.update(STEP, 0, 1, Math.PI, true, false, 'frog');
    visual.update(player, STEP, 1, 1, true, false, 'frog');
    expect(legs[0].rotation.x).toBeCloseTo(legs[1].rotation.x);
    expect(visual.root.getObjectByName('cat')!.position.y).toBeGreaterThan(0.35);
  });

  it('scales both camera axes without changing wheel zoom', () => {
    const slow = new OrbitCamera(new Set()), normal = new OrbitCamera(new Set());
    const point = new Vector3(0, 0.55, 0);
    for (const camera of [slow, normal]) camera.reset(point, Math.PI);
    slow.input(120, -60, 2, 0.5);
    normal.input(60, -30, 2);
    for (const camera of [slow, normal]) camera.update(point, STEP);
    expect(slow.yaw).toBeCloseTo(60 * cameraConfig.sensitivity);
    expect(slow.camera.position.distanceTo(normal.camera.position)).toBeLessThan(0.00001);
  });

  it('retracts for the edge of an instanced crown and damps back to the chosen zoom', () => {
    const crown = new InstancedMesh(new BoxGeometry(0.60, 1.10, 0.8), new MeshBasicMaterial(), 1);
    crown.setMatrixAt(0, new Matrix4().makeTranslation(0.47, 1.05, 3.10));
    crown.updateMatrixWorld(true);
    const obstacles = new Set([crown]);
    const camera = new OrbitCamera(obstacles), point = new Vector3(0, 0.55, 0);
    camera.reset(point, Math.PI, 0);
    expect(camera.camera.position.z).toBeCloseTo(2.48);
    camera.input(0, 0, 2);
    obstacles.delete(crown);
    camera.update(point, STEP);
    expect(camera.camera.position.z).toBeGreaterThan(2.48);
    expect(camera.camera.position.z).toBeLessThan(4);
    for (let tick = 0; tick < 110; tick++) camera.update(point, STEP);
    expect(camera.camera.position.z).toBeCloseTo(cameraConfig.distance + 1.06, 2);
    obstacles.add(crown);
    camera.update(point, STEP);
    expect(camera.camera.position.z).toBeCloseTo(2.48);
    crown.geometry.dispose();
    crown.material.dispose();
    crown.dispose();
  });

  it('shows the selected flower in the kitten’s paw and clears it on an empty slot', () => {
    const visual = new PlayerVisual(), held = visual.root.getObjectByName('held-flower')!;
    visual.update(player, STEP, 0, 1, true, false, null, null, 'pink');
    expect(held.visible).toBe(true);
    expect(held.getObjectByName('pink')!.visible).toBe(true);
    expect(held.getObjectByName('yellow')!.visible).toBe(false);
    visual.update(player, STEP, 0, 1, true, false, null, null);
    expect(held.visible).toBe(false);
  });

  it('draws the fishing rod back, swings forward and lowers it after release', () => {
    const visual = new PlayerVisual(), rod = visual.root.getObjectByName('fishing-rod')!;
    const update = (cast: number | null) => visual.update(player, STEP, 0, 1, true, false, 'rod', null, undefined, cast);
    update(0.28);
    expect(rod.rotation.x).toBeLessThan(-0.8);
    update(0.59);
    expect(rod.rotation.x).toBeGreaterThan(0.7);
    update(null);
    expect(rod.rotation.x).toBe(0);
  });

  it('slashes across the front of the kitten with the guard and blade clear of its body', () => {
    spawn(0, 5);
    const visual = new PlayerVisual();
    const sword = visual.root.getObjectByName('sword')!;
    const cat = visual.root.getObjectByName('cat')!, head = cat.getObjectByName('head')!;
    const point = new Vector3();
    const bladeTip = () => cat.worldToLocal(sword.localToWorld(point.set(0, 0.87, 0)));
    visual.update(player, STEP, 0, 1, true, false, 'sword', 'bow');
    const restingTip = bladeTip().clone();
    expect(restingTip.y).toBeGreaterThan(0.94);
    expect(player.trySwing()).toBe(true);
    expect(player.trySwing()).toBe(false);
    visual.update(player, 0, 0, 1, true, false, 'sword', 'bow');
    expect(bladeTip().distanceTo(restingTip)).toBeGreaterThan(0.14);
    expect(bladeTip().z).toBeGreaterThan(0.70);
    let forward = 0, left = 0, right = 0;
    for (let i = 0; i <= 18; i++) {
      player.attackTimer = swingDuration * (1 - i / 18);
      visual.update(player, STEP, i * STEP, 1, true, false, 'sword', 'bow');
      visual.root.updateWorldMatrix(true, true);
      expect(sword.parent?.name).toBe('sword-grip');
      const tip = bladeTip();
      forward = Math.max(forward, tip.z); left = Math.min(left, tip.x); right = Math.max(right, tip.x);
      sword.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const vertices = object.geometry.getAttribute('position');
        for (let j = 0; j < vertices.count; j++) {
          point.fromBufferAttribute(vertices, j).applyMatrix4(object.matrix);
          if (point.y < 0.118) continue;
          sword.localToWorld(point);
          const relativeHead = head.worldToLocal(point.clone());
          expect(Math.hypot(relativeHead.x / 0.53, relativeHead.y / 0.40, relativeHead.z / 0.43)).toBeGreaterThan(1);
          const relativeBody = cat.worldToLocal(point);
          expect(Math.hypot(relativeBody.x / 0.32, (relativeBody.y - 0.41) / 0.39, relativeBody.z / 0.28),
            `swing frame ${i} at ${relativeBody.toArray()}`).toBeGreaterThan(1);
        }
      });
    }
    expect(forward).toBeGreaterThan(1);
    expect(left).toBeLessThan(-0.95);
    expect(right).toBeGreaterThan(0.3);
    player.attackTimer = 0;
  });

  it('lifts the rod on retrieval and sends a hooked fish above the water on the line', () => {
    const avatar = new PlayerVisual(), visual = new FishingVisual();
    const fishing = new Fishing(() => 0.05);
    const rod = avatar.root.getObjectByName('fishing-rod')!;
    const crank = rod.getObjectByName('reel-crank')!;
    const caught = visual.root.getObjectByName('hooked-fish')!;
    spawn(0, -25.55);
    const render = () => {
      avatar.update(player, STEP, 0, 1, true, false, 'rod', null, undefined, null, fishing.reelProgress);
      visual.update(fishing, avatar.rodTip(new Vector3()), 0);
    };

    fishing.cast([0, -25.55], [0, water.south - 2]);
    fishing.step(castDuration + 2);
    fishing.reel();
    fishing.step(reelDuration * 0.35);
    render();
    expect(rod.rotation.x).toBeLessThan(-0.8);
    expect(crank.rotation.x).toBeGreaterThan(Math.PI);
    expect(caught.visible).toBe(true);
    expect(caught.position.y).toBeGreaterThan(water.surface + 0.65);

    fishing.step(reelDuration);
    render();
    expect(rod.rotation.x).toBe(0);
    expect(visual.root.visible).toBe(false);
    expect(crank.rotation.x).toBe(0);
    const tip = avatar.rodTip(new Vector3());
    visual.update(fishing, tip, 0, true);
    expect(visual.root.visible).toBe(true);
    expect(visual.root.getObjectByName('fishing-float')!.position.y).toBeLessThan(tip.y);
    expect(caught.visible).toBe(false);
  });

  it('turns to the right with the mouse and clamps pitch to the expanded range', () => {
    const camera = new OrbitCamera(world.cameraObstacles), point = new Vector3(0, 5, 13), heading = new Vector3();
    camera.reset(point, Math.PI);
    camera.input(100, 0, 0);
    camera.update(point, 0, true);
    expect(camera.camera.getWorldDirection(heading).x).toBeGreaterThan(0);
    camera.input(-200, -10000, 0);
    camera.update(point, 0, true);
    camera.camera.getWorldDirection(heading);
    expect(heading.x).toBeLessThan(0);
    expect(heading.y).toBeCloseTo(-Math.sin(cameraConfig.minPitch));
    camera.input(0, 10000, 0);
    camera.update(point, 0, true);
    expect(camera.camera.getWorldDirection(heading).y).toBeCloseTo(-Math.sin(cameraConfig.maxPitch));
  });

  it('accelerates on the ground while sprint is held and slows when released', () => {
    spawn(0, 10);
    for (let i = 0; i < 36; i++) step(0, 1, 0, false, true);
    expect(player.velocity.z).toBeCloseTo(-movement.speed * movement.sprintMultiplier, 2);
    for (let i = 0; i < 36; i++) step(0, 1);
    expect(player.velocity.z).toBeCloseTo(-movement.speed, 2);
  });

  it('keeps walking and sprinting continuously on the flat meadow', () => {
    for (const sprint of [false, true]) {
      spawn(0, 4);
      const speed = movement.speed * (sprint ? movement.sprintMultiplier : 1);
      for (let i = 0; i < Math.ceil(16 / (speed * STEP)); i++) {
        const before = player.position.z;
        step(0, 1, 0, false, sprint);
        expect(player.grounded).toBe(true);
        if (i > 22) expect(before - player.position.z).toBeGreaterThan(speed * STEP * 0.85);
      }
      const contactsPerSecond = (player.steps - player.previousSteps) / STEP;
      expect(contactsPerSecond).toBeCloseTo(sprint ? 5.01 : 3.84, 1);
    }
  });

  it('rests on the ground for one second after tripping before standing up', () => {
    spawn(-6, -4.74);
    for (let i = 0; i < 60 && !player.blocked; i++) step(0, 1);
    expect(player.state).toBe('tripping');
    const visual = new PlayerVisual();
    const rod = visual.root.getObjectByName('fishing-rod')!;
    const pose = () => {
      visual.update(player, STEP, 0, 1, true, false, 'rod');
      return visual.root.getObjectByName('cat')!.rotation.x;
    };
    for (let i = 0; i <= Math.ceil(tripTiming.fall / STEP); i++) {
      step();
      pose();
    }
    const down = pose();
    expect(down).toBeCloseTo(Math.PI / 2);
    expect(new Box3().setFromObject(visual.root.getObjectByName('body')!, true).min.y).toBeCloseTo(0.005, 2);
    expect(rod.visible).toBe(false);
    const restSteps = Math.floor(1 / STEP) - 2;
    for (let i = 0; i < restSteps; i++) step(0, 1, 0, i === 0, true);
    expect(player.grounded).toBe(true);
    expect(player.state).toBe('tripping');
    expect(pose()).toBeCloseTo(down);
    idle(Math.round(0.125 / STEP));
    expect(pose()).toBeGreaterThan(0);
    expect(pose()).toBeLessThan(down);
    idle(Math.ceil(tripDuration / STEP) - Math.round(player.transition / STEP) + 1);
    expect(player.state).toBe('idle');
    expect(pose()).toBe(0);
    expect(rod.visible).toBe(true);
  });

  it('trips on a low obstacle once while pushing against it, and clears it with a jump', () => {
    spawn(-6, -4.74);
    let trips = 0;
    for (let i = 0; i < 300; i++) {
      const previous = player.state;
      step(0, 1);
      if (previous !== 'tripping' && player.state === 'tripping') trips++;
    }
    expect(trips).toBe(1);
    spawn(-6, -4.74);
    for (let i = 0; i < 54; i++) step(0, 1, 0, i === 6);
    expect(player.position.z).toBeLessThan(-6.7);
    expect(player.state).not.toBe('tripping');
  });

  it('rests at the surface beneath the body when only the feet are still on a ledge', () => {
    const room = new PhysicsWorld();
    room.box(0, -0.5, 0, 10, 1, 10, 'ground');
    room.box(0, 0.19, 0, 2, 0.38, 0.82);
    room.box(0, 0.48, -0.55, 1, 0.20, 0.18, 'trip');
    const kitten = new PlayerController(room), visual = new PlayerVisual();
    kitten.teleport(0, 0.32, Math.PI, kitten.height + 0.445);
    for (let i = 0; i < 12; i++) kitten.update(STEP, 0, 0, 0, false);
    for (let i = 0; i < 20 && !kitten.blocked; i++) kitten.update(STEP, 0, 1, 0, false);
    expect(kitten.state).toBe('tripping');
    for (let i = 0; i < 28; i++) kitten.update(STEP, 0, 0, 0, false);
    visual.update(kitten, STEP, 0, 1, true, false);
    visual.root.updateMatrixWorld(true);
    const body = visual.root.getObjectByName('cat')!;
    const bounds = new Box3();
    expect(kitten.position.y - kitten.height).toBeGreaterThan(0.35);
    expect(body.rotation.x).toBeGreaterThan(1);
    expect(bounds.setFromObject(body.getObjectByName('body')!, true).min.y).toBeCloseTo(0.005, 2);
    const head = body.getObjectByName('head')!.children.find(child => child instanceof Mesh)!;
    expect(bounds.setFromObject(head, true).min.y).toBeGreaterThan(0.02);
    const vertices = head.geometry.getAttribute('position');
    const point = new Vector3(), muzzle = new Vector3(0, Infinity, 0);
    for (let i = 0; i < vertices.count; i++) {
      head.localToWorld(point.fromBufferAttribute(vertices, i));
      if (point.y < muzzle.y) muzzle.copy(point);
    }
    room.box(muzzle.x, 0.10, muzzle.z, 0.40, 0.20, 0.38, 'trip');
    room.world.step();
    expect(kitten.restSurface(muzzle.x, kitten.position.y - kitten.height, muzzle.z)).toBeCloseTo(0.20);
    visual.update(kitten, STEP, 0, 1, true, false);
    visual.root.updateMatrixWorld(true);
    expect(bounds.setFromObject(body.getObjectByName('body')!, true).min.y).toBeCloseTo(0.005, 2);
    expect(bounds.setFromObject(head, true).min.y).toBeGreaterThanOrEqual(0.20);
  });

  it('finishes the fall while jumping into a bed with movement still held against it', () => {
    const [x, z] = glade.npcs[0].at;
    spawn(x - 2.4, z + 1.6);
    for (let i = 0; i < 40; i++) step(0, 1, Math.PI);
    step(0, 1, Math.PI, true);
    expect(player.state).toBe('jumping');
    for (let i = 0; i < 72; i++) step(0, 1, Math.PI);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeLessThan(0.055);
  });

  it('steps off the end of the glade log and settles on the grass', () => {
    const log = glade.obstacles.find(obstacle => obstacle.id === 'glen-log')!;
    const [x, z] = log.at;
    spawn(x + log.size[0] * 0.35, z, log.size[1]);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeGreaterThan(0.45);
    expect(world.footstepSurface(player.position, player.height, player.collider)).toBe('wood');
    for (let i = 0; i < 13; i++) step(1);
    idle(40);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeLessThan(0.055);
    expect(player.state).toBe('idle');
    expect(world.footstepSurface(player.position, player.height, player.collider)).toBe('turf');
  });

  it('falls past a stone or raised bed when the entire paw footprint misses the lip', () => {
    const stone = river.obstacles.find(obstacle => obstacle.look === 'stone');
    if (stone?.look !== 'stone') throw new Error('Crossing stone missing');
    const outline = stoneOutline(stone);
    const edge = Math.max(...outline.flatMap(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      return az * bz < 0 ? [(ax + (bx - ax) * az / (az - bz)) * stoneTopScale] : [];
    }));
    const [bedX, bedZ] = pipGarden.beds[0];
    const bed: Point = [bedX + pipGarden.width / 2, bedZ];
    for (const [x, y, z] of [
      [stone.at[0] + edge + 0.18, stone.size[1], stone.at[1]],
      [bed[0] + 0.18, 0.34, bed[1]],
    ]) {
      player.teleport(x, z, 0, y + player.height + 0.06);
      idle(28);
      expect(player.position.y - player.height).toBeLessThan(y - 0.18);
      expect(player.position.x).toBeGreaterThan(x);
    }
    const shelf = river.obstacles.find(obstacle => obstacle.id === 'stone-10')!;
    spawn(shelf.at[0] - 0.523, shelf.at[1] + 0.106, shelf.size[1]);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeCloseTo(0.47, 1);

    spawn(bed[0] - 0.23, bed[1], 0.34);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeCloseTo(0.34, 1);
  });

  it('settles near a stone rim or falls past it without a sideways kick, on foot and on the frog', () => {
    const stone = river.obstacles.find(obstacle => obstacle.id === 'stone-10');
    if (stone?.look !== 'stone') throw new Error('Crossing stone missing');
    const [[ax, az], [bx, bz]] = stoneOutline(stone);
    const rimX = (ax + bx) * stoneTopScale / 2, rimZ = (az + bz) * stoneTopScale / 2;
    const length = Math.hypot(bx - ax, bz - az);
    for (const gear of [null, 'frog'] as const) {
      for (const [offset, lands] of [[0.01, true], [0.06, true], [0.12, true], [0.19, false]] as const) {
        const x = stone.at[0] + rimX + (bz - az) / length * offset;
        const z = stone.at[1] + rimZ - (bx - ax) / length * offset;
        player.teleport(x, z, 0, player.height + stone.size[1] + 0.65);
        let landed = false;
        for (let tick = 0; tick < 42; tick++) {
          player.update(STEP, 0, 0, 0, false, false, gear);
          expect(player.position.y - player.previous.y).toBeLessThan(0.005);
          expect(Math.hypot(player.position.x - player.previous.x, player.position.z - player.previous.z)).toBeLessThan(0.05);
          if (landed) expect(player.grounded).toBe(true);
          landed ||= player.grounded;
        }
        expect(landed).toBe(lands);
        if (lands) expect(Math.hypot(player.position.x - x, player.position.z - z)).toBeLessThan(0.015);
        else expect(player.position.y - player.height).toBeLessThan(stone.size[1] - 0.18);
      }
    }
  });

  const crossing = river.obstacles.filter(entry => entry.look === 'stone');
  it('lands a short jump with only the front paws over the lip of a stone or a mountain shelf', () => {
    const shelf = ledges[0], inward = Math.PI + shelf.angle!;
    for (const [target, height, dx, dz, range, hold, gear] of [
      [crossing[0].at, crossing[0].size[1], 0, -1, 2.79, 30, null],
      [shelf.at, shelf.elevation, Math.sin(inward), Math.cos(inward), 4.19, 41, 'frog'],
    ] as const) {
      const yaw = Math.atan2(dx, -dz);
      spawn(target[0] - dx * range, target[1] - dz * range);
      for (let tick = 0; tick < 60; tick++) {
        player.update(STEP, 0, tick < hold ? 1 : 0, yaw, tick === 0, false, gear);
        if (tick === 0) expect(player.state).toBe('jumping');
        if (player.grounded) break;
      }
      expect(player.grounded).toBe(true);
      expect(player.position.y - player.height).toBeCloseTo(height + movement.skin, 2);
      // The centre is still outside the top. Landing must not pull the player onto it.
      expect(physics.restSurface(player.position.x, height, player.position.z, player.collider) ?? -1).toBeLessThan(height - 0.05);
      for (let tick = 0; tick < 120; tick++) {
        player.update(STEP, 0, 0, yaw, false, false, gear);
        expect(player.grounded).toBe(true);
        expect(player.position.y - player.height).toBeCloseTo(height + movement.skin, 2);
      }
      player.update(STEP, 0, 1, yaw, true, false, gear);
      expect(player.state).toBe('jumping');
    }
  });

  it('holds the exposed edges of every Cedar Peak ledge on foot and on the frog', () => {
    for (const ledge of ledges) {
      const rim = terraceOutline(ledge, true);
      for (const i of [2, 3, 4]) {
        const [ax, az] = rim[i], [bx, bz] = rim[i + 1];
        const length = Math.hypot(ax - bx, az - bz);
        const x = (ax + bx) / 2 + (bz - az) / length * 0.115;
        const z = (az + bz) / 2 - (bx - ax) / length * 0.115;
        for (const gear of [null, 'frog'] as const) {
          player.teleport(x, z, Math.atan2(az - bz, bx - ax), player.height + ledge.elevation + 0.65);
          for (let tick = 0; tick < 68; tick++) player.update(STEP, 0, 0, 0, false, false, gear);
          expect(player.grounded).toBe(true);
          expect(player.position.y - player.height).toBeCloseTo(ledge.elevation + movement.skin, 2);
          expect(Math.hypot(player.position.x - x, player.position.z - z)).toBeLessThan(0.01);
        }
      }
    }
  });

  it.each(npcs)('returns to the ground while holding forward into $id during a jump', npc => {
    const [x, z] = npc.at;
    for (const [yaw, distance] of [[0, 1.4], [Math.PI / 2, 1.9], [Math.PI, 1.4], [0.68, 2.4]]) {
      spawn(x - Math.sin(yaw) * distance, z + Math.cos(yaw) * distance);
      step(0, 1, yaw, true);
      expect(player.state).toBe('jumping');
      for (let i = 0; i < 75; i++) {
        step(0, 1, yaw);
        if (player.grounded) expect(player.position.y - player.height).toBeLessThan(0.08);
      }
      expect(player.grounded).toBe(true);
      expect(player.position.y - player.height).toBeCloseTo(movement.skin, 2);
    }
  });

  it.each(crossing)('brakes on the rim of $id but lets the player walk or jump off', stone => {
    const outline = stoneOutline(stone);
    for (const [i, [ax, az]] of outline.entries()) {
      const [bx, bz] = outline[(i + 1) % outline.length];
      const dx = (ax + bx) / 2, dz = (az + bz) / 2;
      const yaw = Math.atan2(dx, -dz);
      const x = stone.at[0] + dx * stoneTopScale, z = stone.at[1] + dz * stoneTopScale;
      player.teleport(x, z, yaw, stone.size[1] + player.height + 0.1);
      idle(12);
      expect(player.grounded, 'landing on edge ' + i).toBe(true);
      const rest = player.position.clone();
      idle(60);
      expect(player.position.distanceTo(rest), 'resting on edge ' + i).toBeLessThan(0.001);
      // Releasing the key just inside the rim should brake on the stone.
      spawn(x - Math.sin(yaw) * 0.04, z + Math.cos(yaw) * 0.04, stone.size[1]);
      player.velocity.set(Math.sin(yaw) * movement.speed, 0, -Math.cos(yaw) * movement.speed);
      idle(45);
      expect(player.grounded, 'braking on edge ' + i).toBe(true);
      if (i % 2 === 0) {
        step(0, 1, yaw, true);
        expect(player.state).toBe('jumping');
      } else {
        for (let j = 0; j < 12 && player.grounded; j++) step(0, 1, yaw);
        expect(player.state).toBe('falling');
      }
    }
  });

  it('cannot stand above Finch or on the invisible corner of a boulder', () => {
    const [npcX, npcZ] = river.npcs[0].at;
    player.teleport(npcX, npcZ, 0, player.height + 1.72);
    idle(72);
    expect(player.position.y - player.height).toBeLessThan(0.30);
    const rock = river.obstacles.find(obstacle => obstacle.id === 'far-rock')!;
    spawn(rock.at[0] + 1.19, rock.at[1] + 0.96, rock.size[1]);
    idle(36);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeLessThan(0.09);
  });

  it('stops the kitten’s head at a shelf that the foot capsule can pass below', () => {
    const room = new PhysicsWorld();
    room.box(0, -0.5, 0, 10, 1, 10, 'ground');
    room.box(0, 1.35, -1.5, 1.2, 0.7, 0.6);
    const kitten = new PlayerController(room);
    kitten.teleport(0, 0, Math.PI);
    for (let i = 0; i < 85; i++) kitten.update(STEP, 0, 1, 0, false);
    expect(kitten.position.z).toBeGreaterThan(-0.76);
    expect(kitten.position.z).toBeLessThan(-0.64);
    expect(kitten.grounded).toBe(true);
    for (let i = 0; i < 45; i++) kitten.update(STEP, 1, 0, 0, false);
    expect(kitten.position.x).toBeGreaterThan(1.4);
  });

  it('keeps the frog rider’s head below the actual Cedar Peak overhang', () => {
    const [x, z] = ledges[0].at;
    const towardPeak = Math.atan2(summit.at[0] - x, z - summit.at[1]);
    spawn(x - 2.7 * Math.sin(towardPeak), z + 2.7 * Math.cos(towardPeak));
    const head = new RAPIER.Capsule(0.05, 0.50), rotation = { x: 0, y: 0, z: 0, w: 1 };
    for (let i = 0; i < 90; i++) {
      player.update(STEP, 0, 1, towardPeak, i === 15, false, 'frog');
      const { x, y, z } = player.position;
      const origin = { x, y: y - player.height + 1.045 + player.riderLift, z };
      physics.world.intersectionsWithShape(origin, rotation, head, collider => {
        expect(collider.contactShape(head, origin, rotation, 0)?.distance ?? 0).toBeGreaterThan(-0.013);
        return true;
      }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, player.body);
    }
    expect(player.riderLift).toBeCloseTo(0.43);
    expect(player.grounded).toBe(true);
  });

  it('checks the taller head when equipping the frog while standing under a low roof', () => {
    const room = new PhysicsWorld();
    room.box(0, -0.5, 0, 10, 1, 10, 'ground');
    room.box(0, 1.97, 0, 1.8, 0.3, 1.8);
    const kitten = new PlayerController(room);
    kitten.teleport(0, 0, 0);
    for (let i = 0; i < 28; i++) kitten.update(STEP, 0, 0, 0, false, false, 'frog');
    expect(kitten.riderLift).toBeGreaterThan(0.1);
    expect(kitten.riderLift).toBeLessThan(0.24);
    for (let i = 0; i < 45; i++) kitten.update(STEP, 1, 0, 0, false, false, 'frog');
    expect(kitten.position.x).toBeGreaterThan(2.2);
    expect(kitten.riderLift).toBeCloseTo(0.43);
  });

  it('releases the mounted kitten when the cliff and a ledge catch it from opposite sides', () => {
    const cases = [[2, 1.1, -1.15, 0], [4, 0, 0, 0.75], [9, -0.65, -1.15, 0], [11, 0, 0.5, 0]] as const;
    for (const [index, sideways, advance, approach] of cases) {
      const ledge = ledges[index], angle = ledge.angle ?? 0;
      const x = ledge.at[0] + Math.sin(angle) * advance + Math.cos(angle) * sideways;
      const z = ledge.at[1] + Math.cos(angle) * advance - Math.sin(angle) * sideways;
      const inward = Math.atan2(summit.at[0] - x, summit.at[1] - z), facing = inward + approach;
      player.teleport(x, z, facing, ledge.elevation + player.height + 0.067);
      for (let tick = 0; tick < 11; tick++) player.update(STEP, 0, 0, 0, false, false, 'frog');
      expect(player.grounded, `starting ledge ${index + 1}`).toBe(true);
      for (let tick = 0; tick < 250; tick++) {
        const goingDown = !player.grounded && player.velocity.y < 0;
        const before = player.position.y;
        player.update(STEP, 0, tick < 130 ? 1 : 0, tick < 65 ? Math.PI - facing : Math.PI + inward,
          tick === 0 || tick === 75, false, 'frog');
        if (goingDown) expect(player.position.y - before).toBeLessThan(0.006);
      }
      expect(player.grounded, `resting after the ledge ${index + 1} attempt`).toBe(true);
    }
  });

  it('slides past Cedar Peak rims without bouncing back and forth on the frog', () => {
    for (const [index, angle, hold] of [[0, 0.6, 98], [1, 0.9, 29], [11, 1.6, 29]] as const) {
      const { at: [x, z], elevation } = ledges[index];
      const facing = Math.atan2(summit.at[0] - x, summit.at[1] - z) + angle;
      player.teleport(x, z, facing, elevation + player.height + 0.067);
      for (let i = 0; i < 11; i++) player.update(STEP, 0, 0, 0, false, false, 'frog');
      expect(player.grounded).toBe(true);
      const last = new Vector3(), delta = new Vector3();
      for (let i = 0; i < 240; i++) {
        const falling = !player.grounded && player.velocity.y < -0.6;
        player.update(STEP, 0, i < hold ? 1 : 0, Math.PI - facing, i === 0, false, 'frog');
        delta.subVectors(player.position, player.previous);
        if (falling && !player.grounded) {
          expect(delta.x * last.x + delta.z * last.z).toBeGreaterThan(-0.00045);
          expect(delta.distanceTo(last)).toBeLessThan(0.11);
        }
        last.copy(delta);
      }
      expect(player.grounded).toBe(true);
    }
  });

  it('clears blocked landings between Cedar Peak ledges on the pogo stick and on foot', () => {
    const routes = [
      ['pogo', 1, -1.05, 0, 0.7], ['pogo', 1, 0, -1.08, 0.7],
      ['pogo', 7, -1.05, -1.08, 0.7], ['pogo', 8, 0, -1.08, 0], ['pogo', 13, -1.05, 0.55, -1.35],
      [null, 4, 0, 0, 1.35], [null, 8, 0, -1.08, 0], [null, 9, -1.05, 0, -0.7],
    ] as const;
    for (const [gear, index, sideways, advance, skew] of routes) {
      const ledge = ledges[index], angle = ledge.angle ?? 0;
      const x = ledge.at[0] + Math.sin(angle) * advance + Math.cos(angle) * sideways;
      const z = ledge.at[1] + Math.cos(angle) * advance - Math.sin(angle) * sideways;
      const inward = Math.atan2(summit.at[0] - x, summit.at[1] - z);
      player.teleport(x, z, inward + skew, ledge.elevation + player.height + 0.067);
      idle(10);
      expect(player.grounded, `starting ledge ${index + 1}`).toBe(true);
      for (let tick = 0; tick < 64; tick++) player.update(STEP, 0, 1, Math.PI - inward - skew, tick === 0, false, gear);
      for (let tick = 0; tick < 46; tick++) player.update(STEP, 0, 1, Math.PI + inward, tick === 10, false, gear);
      let still = 0;
      for (let tick = 0; tick < 140; tick++) {
        const goingDown = !player.grounded && player.velocity.y < 0;
        const before = player.position.y;
        player.update(STEP, 0, 0, 0, false, false, gear);
        if (goingDown) expect(player.position.y - before).toBeLessThan(0.006);
        still = !player.grounded && player.position.distanceToSquared(player.previous) < 0.000025 ? still + 1 : 0;
        expect(still, `${gear ?? 'on foot'} near ledge ${index + 1}`).toBeLessThan(45);
      }
    }
  });

  it('keeps the capsule and head outside a solid boulder while falling past its side', () => {
    const room = new PhysicsWorld();
    room.box(0, -0.5, 0, 10, 1, 10, 'ground');
    const boulder = room.box(0, 0.72, 0, 1.4, 1.44, 1.4);
    const kitten = new PlayerController(room), head = new RAPIER.Ball(0.46);
    const rotation = { x: 0, y: 0, z: 0, w: 1 };
    kitten.teleport(0.28, 0, Math.PI / 2, 1.44 + kitten.height + 0.06);
    for (let i = 0; i < 75; i++) {
      kitten.update(STEP, i > 10 && i < 32 ? 1 : 0, 0, 0, false);
      const { x, y, z } = kitten.position;
      expect(boulder.contactCollider(kitten.collider, 0)?.distance ?? 0).toBeGreaterThan(-0.014);
      const crown = boulder.contactShape(head, { x, y: y - kitten.height + 1.04, z }, rotation, 0);
      expect(crown?.distance ?? 0).toBeGreaterThan(-0.014);
    }
    expect(kitten.grounded).toBe(true);
    expect(kitten.position.y - kitten.height).toBeLessThan(0.08);
  });

  it('leaves room for the frog’s nose and prevents the mount from rotating through a wall', () => {
    const room = new PhysicsWorld();
    room.box(0, -0.5, 0, 10, 1, 10, 'ground');
    room.box(0, 0.30, -2, 1.15, 0.6, 1);
    const kitten = new PlayerController(room);
    kitten.teleport(0, 0, Math.PI);
    for (let i = 0; i < 60; i++) kitten.update(STEP, 0, 1, 0, false);
    expect(kitten.position.z).toBeLessThan(-1.04);
    for (let i = 0; i < 8; i++) kitten.update(STEP, 0, 0, 0, false, false, 'frog');
    expect(kitten.position.z).toBeGreaterThan(-0.83);
    for (let i = 0; i < 50; i++) kitten.update(STEP, 0, 1, 0, false, false, 'frog');
    expect(kitten.position.z).toBeGreaterThan(-0.83);
    expect(kitten.position.z).toBeLessThan(-0.7);
    for (let i = 0; i < 45; i++) kitten.update(STEP, 1, 0, 0, false, false, 'frog');
    expect(kitten.position.x).toBeGreaterThan(1.35);
    expect(kitten.grounded).toBe(true);
  });

  it('sinks beside a river stone without moving the head through the rock', () => {
    const room = new PhysicsWorld();
    const stone = room.box(0, 0, 0, 1, 0.56, 1);
    const kitten = new PlayerController(room), head = new RAPIER.Ball(0.46);
    const rotation = { x: 0, y: 0, z: 0, w: 1 };
    kitten.teleport(0.82, 0, Math.PI, kitten.height - 0.15);
    kitten.drown();
    const start = kitten.position.y;
    for (let i = 0; i < 30; i++) {
      kitten.update(STEP, 0, 0, 0, false);
      const { x, y, z } = kitten.position;
      const contact = stone.contactShape(head, { x, y: y - kitten.height + 1.04, z }, rotation, 0);
      expect(contact?.distance ?? 0).toBeGreaterThan(-0.014);
    }
    expect(kitten.position.y).toBeLessThan(start - 0.15);
    expect(kitten.state).toBe('drowning');
  });

  it('lands on each stone in both directions without touching water', () => {
    const stones = river.obstacles.filter(entry => entry.look === 'stone');
    expect(water.south - water.north).toBeCloseTo(33.4);
    expect(stones).toHaveLength(12);
    expect(new Set(stones.flatMap(stone => stone.look === 'stone' ? [stone.shape] : [])).size).toBe(4);
    expect(stones.every(stone => Math.abs(stone.at[0]) <= 0.5)).toBe(true);
    const gaps = stones.slice(1).map(({ at }, i) => Math.hypot(at[0] - stones[i].at[0], at[1] - stones[i].at[1]));
    expect(Math.min(...gaps)).toBeGreaterThan(2.5);
    expect(Math.max(...gaps)).toBeLessThan(2.75);
    const widths = stones.map(stone => stone.size[0]);
    expect(Math.min(...widths)).toBeGreaterThan(1.4);
    expect(Math.max(...widths)).toBeGreaterThan(2.6);
    function jumpTo(x: number, z: number) {
      for (let tick = 0; tick < 67; tick++) {
        const dx = x - player.position.x, dz = z - player.position.z;
        const remaining = Math.hypot(dx, dz);
        step(0, remaining > 0.37 ? 1 : 0, Math.atan2(dx, -dz), tick === 0);
        expect(isWet(), 'water while jumping to ' + [x, z] + ' at tick ' + tick).toBe(false);
      }
      expect(player.grounded, `landing at ${x},${z} from ${player.position.toArray()}`).toBe(true);
      expect(Math.hypot(x - player.position.x, z - player.position.z)).toBeLessThan(0.53);
    }
    spawn(0, water.south + 0.72);
    // The slight bends leave a straight route from the centre of either bank.
    for (const { at } of stones) jumpTo(0, at[1]);
    jumpTo(0, water.north - 0.8);
    for (const { at } of [...stones].reverse()) jumpTo(0, at[1]);
    jumpTo(0, water.south + 0.85);
  });

  it('carries the kitten with a small stone through drowning, then brings it back with its ripple', () => {
    const room = new PhysicsWorld(), riverWorld = new World(room);
    const kitten = new PlayerController(room, riverWorld.moveRiverStones.bind(riverWorld));
    const stones = river.obstacles.filter(obstacle => obstacle.look === 'stone');
    const stone = stones[1];
    const model = riverWorld.scene.getObjectByName(stone.id)!;
    const foam = riverWorld.scene.getObjectByName('river-stone-ripples') as Mesh;
    const alpha = foam.geometry.getAttribute('color'), index = stoneOutline(stones[0]).length * 3;
    const visibleRipple = alpha.getW(index);
    const advance = (jump = false) => {
      kitten.update(STEP, 0, 0, 0, jump);
      riverWorld.renderRiverStones(1);
    };
    const land = () => {
      kitten.teleport(stone.at[0], stone.at[1], 0, kitten.height + stone.size[1] + 0.12);
      for (let i = 0; i < 32 && !kitten.grounded; i++) advance();
      expect(kitten.grounded).toBe(true);
    };
    // The stone and player must agree on support even with only the front paws aboard.
    const [[ax, az], [bx, bz]] = stoneOutline(stone);
    const length = Math.hypot(ax - bx, az - bz);
    const x = stone.at[0] + (ax + bx) * stoneTopScale / 2 + (bz - az) / length * 0.11;
    const z = stone.at[1] + (az + bz) * stoneTopScale / 2 - (bx - ax) / length * 0.11;
    kitten.teleport(x, z, 0, kitten.height + stone.size[1] + 0.2);
    for (let i = 0; i < 36; i++) advance();
    expect(riverWorld.onSinkingStone).toBe(true);
    expect(Math.hypot(kitten.position.x - x, kitten.position.z - z)).toBeLessThan(0.01);
    expect(kitten.position.y - kitten.height - model.position.y).toBeCloseTo(stone.size[1] + movement.skin, 2);
    riverWorld.reset();
    land();
    for (let i = 0; i < 48; i++) advance();
    expect(kitten.grounded).toBe(true);
    expect(model.position.y).toBeLessThan(-0.14);
    expect(kitten.position.y - kitten.height - stone.size[1] - model.position.y).toBeCloseTo(movement.skin, 2);
    const depth = model.position.y;
    advance(true);
    expect(kitten.state).toBe('jumping');
    expect(model.position.y).toBeGreaterThan(depth);
    kitten.teleport(0, 8, 0);
    for (let i = 0; i < 80; i++) advance();
    expect(model.position.y).toBeCloseTo(0);

    land();
    let ticks = 1;
    let beforeSurface = model.position.y;
    while (!riverWorld.inWater(kitten.position, kitten.height) && ticks < 130) {
      beforeSurface = model.position.y;
      advance();
      ticks++;
    }
    expect(ticks).toBe(60);
    expect(stone.size[1] + model.position.y).toBeLessThan(water.surface);
    expect(alpha.getW(index)).toBe(0);
    kitten.drown();
    const surfaceStep = beforeSurface - model.position.y;
    const heightAboveStone = kitten.position.y - model.position.y;
    for (let i = 0; i < 10; i++) {
      const previousStoneY = model.position.y;
      advance();
      expect(Math.abs(previousStoneY - model.position.y - surfaceStep)).toBeLessThan(0.00012);
      expect(kitten.position.y - model.position.y).toBeCloseTo(heightAboveStone, 4);
    }
    expect(alpha.getW(index)).toBe(0);
    kitten.teleport(0, 8, 0);
    for (let i = 0; i < 90; i++) advance();
    expect(model.position.y).toBeCloseTo(0);
    expect(alpha.getW(index)).toBeCloseTo(visibleRipple);

    kitten.teleport(stone.at[0] + 0.21, stone.at[1], 0, kitten.height + stone.size[1] + 0.12);
    for (let i = 0; i < 20; i++) advance();
    for (let i = 0; i < 12 && kitten.position.x > stone.at[0] + 0.09; i++) {
      kitten.update(STEP, -1, 0, 0, false);
      expect(kitten.grounded).toBe(true);
    }
    expect(kitten.position.x).toBeLessThan(stone.at[0] + 0.10);
    riverWorld.reset();
    expect(riverWorld.onSinkingStone).toBe(false);
    expect(model.position.y).toBe(0);
    expect(alpha.getW(index)).toBeCloseTo(visibleRipple);

    const area = (entry: typeof stone) => {
      const outline = stoneOutline(entry);
      return Math.abs(outline.reduce((sum, [x, z], i) => {
        const [nextX, nextZ] = outline[(i + 1) % outline.length];
        return sum + x * nextZ - z * nextX;
      }, 0));
    };
    const moving = new Set([...stones].sort((a, b) => area(a) - area(b)).slice(0, 4).map(entry => entry.id));
    expect(stones.filter(entry => moving.has(entry.id)).map(entry => entry.id)).toEqual(['stone-2', 'stone-5', 'stone-8', 'stone-11']);
    for (const entry of stones) {
      const mesh = riverWorld.scene.getObjectByName(entry.id)!;
      kitten.teleport(entry.at[0], entry.at[1], 0, kitten.height + entry.size[1] + 0.12);
      for (let i = 0; i < 25; i++) advance();
      expect(mesh.position.y < -0.01, entry.id).toBe(moving.has(entry.id));
    }
  });

  it('keeps its footing when movement stops at the first landing on the raised shelf', () => {
    const shelf = river.obstacles.find(obstacle => obstacle.id === 'stone-10')!;
    const [x, z] = shelf.at;
    const approach = crossing[8];
    for (const offset of [0.166, 0.103]) {
      spawn(approach.at[0], approach.at[1] + offset, approach.size[1]);
      let airborne = false;
      for (let tick = 0; tick < 67; tick++) {
        step(0, 1, Math.atan2(x - player.position.x, player.position.z - z), tick === 0);
        expect(isWet()).toBe(false);
        if (airborne && player.grounded) break;
        airborne ||= !player.grounded;
      }
      expect(airborne && player.grounded).toBe(true);
      for (let tick = 0; tick < 32; tick++) {
        step();
        expect(player.grounded).toBe(true);
        expect(player.position.y - player.height).toBeCloseTo(shelf.size[1], 1);
      }
    }
  });

  it('requires a jump for each crossing gap even with a running start', () => {
    const route = [
      { at: [0, water.south + 0.72] as Point, height: 0 },
      ...river.obstacles.filter(entry => entry.look === 'stone').map(stone => ({ at: stone.at, height: stone.size[1] })),
      { at: [0, water.north - 0.8] as Point, height: 0 },
    ];
    const safeGaps: string[] = [];
    for (let i = 1; i < route.length; i++) {
      for (const [from, to] of [[i - 1, i], [i, i - 1]]) {
        for (const sprint of [false, true]) {
          const start = route[from], goal = route[to];
          spawn(...start.at, start.height);
          const yaw = Math.atan2(goal.at[0] - start.at[0], start.at[1] - goal.at[1]);
          const speed = movement.speed * (sprint ? movement.sprintMultiplier : 1);
          player.velocity.set(Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
          for (let tick = 0; tick < 115; tick++) {
            step(0, 1, yaw, false, sprint);
            if (isWet()) break;
            const { x, y, z } = player.position;
            if (player.grounded && Math.hypot(goal.at[0] - x, goal.at[1] - z) < 0.48
              && Math.abs(y - player.height - goal.height) < 0.09) {
              safeGaps.push(`${from} to ${to} (${sprint ? 'sprint' : 'walk'})`);
              break;
            }
          }
        }
      }
    }
    expect(safeGaps).toEqual([]);
  });

  it('requires Pip’s gear at the rock wall and lets both gifts reach the summit', () => {
    const approach: Point = mountainLaunch;
    spawn(...approach);
    let height = 0;
    for (let tick = 0; tick < 125; tick++) {
      step(0, 1, Math.PI / 2, tick === 0 || tick === 54);
      height = Math.max(height, player.position.y - player.height);
    }
    expect(height).toBeLessThan(1.5);
    spawn(67.5, 9.15);
    for (let tick = 0; tick < 240; tick++) {
      step(0, 1, -Math.PI / 2, player.grounded);
      expect(player.position.y - player.height).toBeLessThan(1.5);
    }
    for (const item of ['frog', 'pogo'] as const) {
      spawn(...approach);
      for (const [index, { at, elevation }] of [...ledges, summit].entries()) {
        const previous = ledges[index - 1];
        if (previous) {
          const dx = at[0] - previous.at[0], dz = at[1] - previous.at[1], distance = Math.hypot(dx, dz);
          // Move to the outer edge where the climb doubles back under a higher ledge.
          const aroundOverhang = index === 5 || index === 7 || index === 11;
          const lead = aroundOverhang ? 0.55 : 0.20, outward = aroundOverhang ? 0.53 : 0;
          const angle = previous.angle ?? 0;
          const launch = [previous.at[0] + dx / distance * lead + Math.sin(angle) * outward,
            previous.at[1] + dz / distance * lead + Math.cos(angle) * outward] as const;
          for (let tick = 0; tick < 85; tick++) {
            const x = launch[0] - player.position.x, z = launch[1] - player.position.z;
            if (Math.hypot(x, z) < (aroundOverhang ? 0.10 : 0.21)) break;
            step(0, 1, Math.atan2(x, -z));
          }
          idle(13);
          expect(player.grounded, `${item} takeoff at shelf ${index}`).toBe(true);
          expect(player.position.y - player.height).toBeCloseTo(previous.elevation, 1);
        }
        const { x, z } = player.position;
        const from = [x, z, player.position.y - player.height].map(n => n.toFixed(2));
        let landed = false;
        for (let tick = 0; tick < 240; tick++) {
          const dx = at[0] - player.position.x, dz = at[1] - player.position.z;
          const range = Math.hypot(dx, dz);
          player.update(STEP, 0, range > (item === 'pogo' ? 0.83 : 0.38) ? 1 : 0,
            Math.atan2(dx, -dz), tick === 0 || (tick % 81 === 0 && player.grounded), false, item);
          if (player.grounded && range < 1.60 && Math.abs(player.position.y - player.height - elevation) < 0.12) {
            landed = true;
            if (item === 'frog') idle(12);
            break;
          }
        }
        const atEnd = [player.position.x, player.position.z, player.position.y - player.height].map(n => n.toFixed(2));
        expect(landed, `${item} shelf ${index + 1}: from ${from}, ended ${atEnd}`).toBe(true);
      }
    }
    expect(ledges.length).toBe(15);
    const turns = ledges.slice(1).map((ledge, i) => Math.sign(ledge.angle! - ledges[i].angle!));
    expect(turns.filter((turn, i) => i > 0 && turns[i - 1] !== turn)).toHaveLength(4);
    const gaps = ledges.slice(1).map(({ at }, i) => Math.hypot(at[0] - ledges[i].at[0], at[1] - ledges[i].at[1]));
    expect(Math.min(...gaps)).toBeLessThan(2.4);
    expect(Math.max(...gaps)).toBeGreaterThan(4);
    expect(mountain.flowers.every(flower => flower.elevation === summit.elevation)).toBe(true);
    for (const { at, reach = 0 } of mountain.flowers) {
      expect(reach).toBeGreaterThan(0);
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI / 12;
        expect(insideSummitOpening(at[0] + reach * Math.cos(angle), at[1] + reach * Math.sin(angle))).toBe(true);
      }
    }
    const peakFlower = mountain.flowers.at(-1)!;
    const log = new QuestLog({ ...fresh(), active: 'pink-flowers', completed: ['yellow-flowers', 'blue-flowers'] });
    expect(nearestTarget(...peakFlower.at, 0, 0, log)).toBeUndefined();
    expect(nearestTarget(...peakFlower.at, summit.elevation, 0, log)?.data.id).toBe(peakFlower.id);
  });

  it('cannot chain frog or pogo jumps against the cliff above the base of Cedar Peak', () => {
    const x = 50.9, z = 19.75;
    spawn(52, 26);
    const rockHeight = world.groundBelow(new Vector3(x, 20, z), player.collider);
    expect(rockHeight).toBeGreaterThan(7);
    expect(rockHeight).toBeLessThan(15);
    for (const gear of ['frog', 'pogo'] as const) {
      player.teleport(x, z + 0.40, Math.PI, rockHeight + player.height + 0.65);
      let highest = player.position.y - player.height;
      for (let tick = 0; tick < 300; tick++) {
        player.update(STEP, 0, 1, 0, tick % 8 === 0, false, gear);
        highest = Math.max(highest, player.position.y - player.height);
      }
      expect(highest).toBeLessThan(rockHeight + 1.0);
      expect(player.position.y - player.height).toBeLessThan(2.5);
    }
  });

  it('blocks walking through the rooted cave flowers', () => {
    const [x, z] = caveCreatures[0];
    world.setCave(true, true);
    spawn(x - 1.75, z);
    for (let tick = 0; tick < 60; tick++) step(1);
    expect(x - player.position.x).toBeGreaterThan(0.65);
    expect(x - player.position.x).toBeLessThan(1.06);
    for (let tick = 0; tick < 38; tick++) step(0, 1);
    expect(z - player.position.z).toBeGreaterThan(1.60);
    world.setCave(false, false);
  });

  it('keeps the model in contact with the cave floor from impact through the rise', () => {
    world.setCave(true, true);
    try {
      const avatar = new PlayerVisual();
      const contact = avatar.root.getObjectByName('cat')!.children
        .filter(child => ['body', 'head', 'paw'].includes(child.name))
        .flatMap(group => group.children.filter(child => child instanceof Mesh));
      const bounds = new Box3();
      player.teleport(...caveEntry.at, caveEntry.facing, player.height + 2.415);
      player.dropProne(5.6);
      let contactFrames = 0;
      let risingFrames = 0;
      for (let tick = 0; tick < 180; tick++) {
        step();
        avatar.update(player, STEP, tick * STEP, 0.5, true, false);
        if (!player.recoveringFromDrop) continue;
        avatar.root.updateMatrixWorld(true);
        const lowest = Math.min(...contact.map(mesh => bounds.setFromObject(mesh, true).min.y));
        expect(lowest, `pose at ${player.transition.toFixed(2)} seconds`).toBeGreaterThanOrEqual(-0.006);
        expect(lowest, `pose at ${player.transition.toFixed(2)} seconds`).toBeLessThan(0.038);
        contactFrames++;
        if (player.transition > tripTiming.fall + tripTiming.rest) risingFrames++;
      }
      expect(contactFrames).toBeGreaterThan(95);
      expect(risingFrames).toBeGreaterThan(40);
      expect(player.state).toBe('idle');
    } finally { world.setCave(false, false); }
  });

  it('starts a cave attack when a real fall reaches a sleeping flower', () => {
    world.setCave(true, true);
    const [x, z] = caveCreatures[0], challenge = new CaveChallenge();
    player.teleport(x, z, 0, player.height + 1.57);
    let attacked = false;
    try {
      for (let tick = 0; tick < 36 && !attacked; tick++) {
        const before = player.state;
        step();
        const descending = before === 'falling' || player.velocity.y < 0 && !player.grounded;
        const { x, y, z } = player.position;
        attacked = challenge.step(STEP, x, z, y - player.height, descending) === 'attack';
      }
      expect(attacked).toBe(true);
      expect(challenge.attacker).toBe(0);
    } finally {
      world.setCave(false, true);
    }
  });

  it('leaves the corridor open and lets the kitten weave and jump to the cave exit', () => {
    world.setCave(true, true);
    player.teleport(...caveEntry.at, caveEntry.facing);
    const challenge = new CaveChallenge();
    for (let tick = 0; tick < 290; tick++) step(0, 1);
    expect(player.position.z).toBeLessThan(-12);
    player.teleport(...caveEntry.at, caveEntry.facing);
    let escaped = false;
    for (const { at: [x, z], jump } of caveRoute) {
      const remaining = () => Math.hypot(x - player.position.x, z - player.position.z);
      for (let tick = 0; tick < 740 && remaining() > 0.13 && !escaped; tick++) {
        const heading = Math.atan2(x - player.position.x, player.position.z - z);
        const before = player.state;
        step(0, 1, heading, jump && tick === 0);
        const descending = before === 'falling' || player.velocity.y < 0 && !player.grounded;
        const event = challenge.step(STEP, player.position.x, player.position.z, player.position.y - player.height, descending);
        expect(event, `near ${x},${z} at ${player.position.toArray()}`).not.toBe('attack');
        escaped = event === 'exit';
      }
      if (!escaped) expect(remaining(), `near cave waypoint ${x},${z}`).toBeLessThanOrEqual(0.13);
    }
    expect(escaped).toBe(true);
    const landing = forestPosition(player.position.x, player.position.z);
    world.setCave(false, true);
    spawn(...landing);
    expect(player.grounded).toBe(true);
    const [outX, outZ] = forestOutward;
    for (let tick = 0; tick < 60; tick++) step(0, 1, Math.atan2(outX, -outZ));
    expect(player.grounded).toBe(true);
    expect((player.position.x - caveMouth.at[0]) * outX + (player.position.z - caveMouth.at[1]) * outZ).toBeGreaterThan(2);
    spawn(...caveMouth.at);
    expect(player.grounded).toBe(true);
    world.setCave(false, false);
  });

  it('makes a jump necessary across each crystal band in the extended cave', () => {
    for (const z of [-5.24, -16.31, -23.43, -33.90, -41.10]) {
      for (let dx = -5.18; dx <= 5.18; dx += 0.04) {
        const cave = new CaveChallenge();
        expect(cave.step(STEP, caveX + dx, z, 0), `band at ${dx},${z}`).toBe('attack');
      }
    }
  });

  it('blocks the cat at a cave rock protruding from the wall', () => {
    world.setCave(true, true);
    try {
      const z = 4.48;
      spawn(caveX + 3.8, z);
      for (let i = 0; i < 50; i++) step(1);
      expect(player.position.x - caveX).toBeGreaterThan(4.0);
      expect(player.position.x - caveX).toBeLessThan(4.97);
      expect(player.position.y - player.height).toBeLessThan(0.12);
    } finally { world.setCave(false, false); }
  });

  it('keeps solid rock at the sides of the carved doorway and removes the seal when the cave opens', () => {
    const [x, z] = caveMouth.at;
    const [outX, outZ] = forestOutward;
    const approach = (side: number) => {
      spawn(x + outX * 1.30 + outZ * side, z + outZ * 1.30 - outX * side);
      for (let tick = 0; tick < 48; tick++) step(0, 1, Math.atan2(-outX, outZ));
      return (player.position.x - x) * outX + (player.position.z - z) * outZ;
    };
    try {
      world.setCave(false, false);
      expect(approach(0)).toBeGreaterThan(-0.85);
      world.setCave(false, true);
      expect(approach(1.76)).toBeGreaterThan(-0.85);
      expect(approach(0)).toBeLessThan(-1.2);
      expect(player.grounded).toBe(true);
    } finally { world.setCave(false, false); }
  });

  it('preserves the stone pattern on both the rim and the slabs as the summit fractures', () => {
    const floor = world.scene.getObjectByName('summit-floor')!;
    const slabs = world.scene.getObjectByName('summit-cap')!;
    const sample = (offset: number) => {
      const origin = new Vector3(summit.at[0] + offset, summit.elevation + 1, summit.at[1] + 0.17);
      return new Raycaster(origin, new Vector3(0, -1, 0)).intersectObjects(slabs.visible ? [floor, slabs] : [floor], true)[0];
    };
    try {
      world.setCave(false, false);
      world.scene.updateMatrixWorld(true);
      const centre = sample(0.35), rim = sample(3.2);
      expect(centre.object).toBe(floor);
      expect(rim.object).toBe(floor);
      world.setCave(false, true);
      world.update(STEP, 0.06, 0.06);
      world.scene.updateMatrixWorld(true);
      const fragment = sample(0.35);
      expect(fragment.object).not.toBe(floor);
      expect(fragment.uv!.distanceTo(centre.uv!)).toBeLessThan(0.0001);
      const original = (floor as Mesh).material as MeshLambertMaterial;
      const material = (fragment.object as Mesh).material as MeshLambertMaterial;
      expect(material.map).toBe(original.map);
      expect(material.color.equals(original.color)).toBe(true);
      world.setCave(false, true);
      expect(sample(0.35)).toBeUndefined();
      expect(sample(3.2).uv!.distanceTo(rim.uv!)).toBeLessThan(0.0001);
    } finally { world.setCave(false, false); }
  });

  it('uses the mountain itself to hide the cave aperture from Hazel and leaves the opening visible from the slope', () => {
    world.setCave(false, true);
    try {
      const rock = world.scene.getObjectByName('layered-cedar-peak')!;
      const aperture = world.scene.getObjectByName('cave-aperture')!;
      const target = aperture.getWorldPosition(new Vector3());
      target.y = 1.13;
      const [x, z] = mountain.npcs[0].at;
      const nearest = (from: Vector3) => new Raycaster(from, target.clone().sub(from).normalize(), 0, from.distanceTo(target) + 0.02)
        .intersectObjects([rock, aperture], false)[0]?.object;
      for (const [dx, dz] of [[0, 0], [4, 0], [0, 5], [-5, 1], [3, -4]]) {
        expect(nearest(new Vector3(x + dx, 2.65, z + dz))).toBe(rock);
      }
      const [outX, outZ] = forestOutward;
      expect(nearest(new Vector3(caveMouth.at[0] + outX * 3, 1.13, caveMouth.at[1] + outZ * 3))).toBe(aperture);
    } finally { world.setCave(false, false); }
  });

  it('keeps the orbit camera in front of the cave recess when looking back from the doorway', () => {
    world.setCave(false, true);
    const camera = new OrbitCamera(world.cameraObstacles);
    const [x, z] = forestOpening, [dx, dz] = forestOutward;
    try {
      for (const depth of [0.75, -0.7, -1.5]) {
        const playerPoint = new Vector3(x + dx * depth, 0.58, z + dz * depth);
        camera.reset(playerPoint, 0, 0.05);
        const yaw = Math.atan2(dx, -dz);
        for (const turn of [-0.24, 0, 0.24]) {
          camera.yaw = yaw + turn;
          camera.update(playerPoint, STEP, true);
          const cameraAt = camera.camera.position;
          expect((cameraAt.x - x) * dx + (cameraAt.z - z) * dz).toBeGreaterThan(-forestRecessDepth + 0.09);
        }
      }
    } finally { world.setCave(false, false); }
  });

  it('has clear headroom up to the raised cave ceiling', () => {
    const [x, z] = caveEntry.at;
    const ray = new RAPIER.Ray({ x, y: 2, z }, { x: 0, y: 1, z: 0 });
    world.setCave(true, true);
    try {
      physics.world.step();
      const hit = physics.world.castRay(ray, 9, false);
      expect(hit?.timeOfImpact).toBeCloseTo(caveRoomHeight - 2, 2);
    } finally { world.setCave(false, false); }
  });

  it('isolates cave physics and camera obstacles from streamed outdoor terrain at the same coordinates', () => {
    const [x, z] = caveEntry.at;
    const ceiling = new RAPIER.Ray({ x, y: 2, z }, { x: 0, y: 1, z: 0 });
    const ground = new RAPIER.Ray({ x: x + 12, y: 1, z }, { x: 0, y: -1, z: 0 });
    const outdoorFixture = physics.box(x + 11, 0.5, z, 0.5, 1, 0.5);
    const [plantX, plantZ] = caveCreatures[0];
    const plant = new RAPIER.Ray({ x: plantX, y: 1.25, z: plantZ }, { x: 0, y: -1, z: 0 });
    const cast = (ray: RAPIER.Ray, reach: number) => physics.world.castRay(ray, reach, false, undefined, undefined, player.collider);
    world.streamAt(x, z);
    physics.world.step();
    const outside = world.cameraObstacles;
    const terrain = cast(ground, 1.5)?.collider;
    expect(terrain && physics.flatGroundHeight(terrain)).toBe(0);
    expect(cast(ceiling, 9)).toBeNull();
    expect(cast(plant, 0.5)).toBeNull();
    world.setCave(true, true);
    try {
      physics.world.step();
      expect(cast(ceiling, 9)?.timeOfImpact).toBeCloseTo(caveRoomHeight - 2);
      expect(cast(plant, 0.5)?.timeOfImpact).toBeCloseTo(0.29);
      expect(cast(ground, 1.5)).toBeNull();
      expect(outdoorFixture.isEnabled()).toBe(false);
      expect(world.cameraObstacles.size).toBeGreaterThan(0);
      expect([...world.cameraObstacles].some(obstacle => outside.has(obstacle))).toBe(false);
    } finally { world.setCave(false, false); }
    world.streamAt(x, z);
    physics.world.step();
    expect(cast(ground, 1.5)?.timeOfImpact).toBeCloseTo(1);
    expect(cast(ceiling, 9)).toBeNull();
    expect(outdoorFixture.isEnabled()).toBe(true);
    physics.remove(outdoorFixture);
    expect(world.cameraObstacles).toBe(outside);
  });

  it('detects water on either side of the crossing only after the player falls', () => {
    for (const side of [-1, 1]) {
      spawn(side * 3.5, water.south + 1.1);
      expect(isWet()).toBe(false);
      let wet = false;
      for (let i = 0; i < 70; i++) {
        step(0, 1);
        if (isWet()) { wet = true; break; }
      }
      expect(wet).toBe(true);
    }
  });
});
