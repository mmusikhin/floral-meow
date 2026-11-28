import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/core/PhysicsWorld';
import { OrbitCamera } from '../../src/player/OrbitCamera';
import { PlayerVisual } from '../../src/player/PlayerVisual';
import { PlayerController } from '../../src/player/PlayerController';
import { World } from '../../src/world/World';
import { QuestLog, fresh } from '../../src/systems/Progress';
import type { Point } from '../../src/content/types';
import { stoneOutline, stoneTopScale } from '../../src/content/stoneShapes';
import { caveCreatures, caveEntry, caveExit, caveGates, caveMouth, caveX, forestPosition } from '../../src/content/cave';
import { Fishing, castDuration, reelDuration } from '../../src/systems/Fishing';
import { FishingVisual } from '../../src/world/FishingVisual';
import { CaveChallenge } from '../../src/systems/CaveChallenge';
import { clearsCedarPeak, insideSummitOpening, ledges, summit } from '../../src/content/mountain';
import { nearestTarget } from '../../src/systems/Interaction';
import { glade, gladeEntry, mountain, npcs, quests, river, water, worldBounds } from '../../src/content/world';
import { cameraConfig, movement, STEP, tripDuration, tripTiming } from '../../src/game/GameConfig';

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
      world.streamAt(player.position.x, player.position.z);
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
    world.swing(position, 0, Math.PI);
    expect(plant.phase).toBe('stunned');
    const stepPlants = (facing?: number) => world.updatePlants(STEP, position, player.height, true, facing);
    for (let i = 0; i < 479; i++) expect(stepPlants()).toBe(false);
    expect(plant.phase).toBe('stunned');
    expect(stepPlants()).toBe(false);
    expect(plant.phase).toBe('idle');
    for (let i = 0; i < 72; i++) expect(stepPlants(Math.PI)).toBe(false);
    expect(plant.phase).toBe('recover');
    world.resetPlants();
    let bitten = false;
    for (let i = 0; i < 72 && !bitten; i++) bitten = stepPlants(0);
    expect(bitten).toBe(true);
    world.resetPlants();
    for (let i = 0; i < 72; i++) expect(stepPlants(Math.PI * 0.69)).toBe(false);
    expect(plant.phase).toBe('recover');
    world.resetPlants();
    bitten = false;
    for (let i = 0; i < 72 && !bitten; i++) bitten = stepPlants(Math.PI * 1.31);
    expect(bitten).toBe(true);
  });

  it('blocks walking through the stem of a snapflower', () => {
    const [x, z] = world.plants[0].at;
    spawn(x, z + 2.25);
    for (let i = 0; i < 70; i++) step(0, 1);
    expect(player.position.z - z).toBeGreaterThan(0.40);
    expect(player.position.z - z).toBeLessThan(0.62);
    for (let i = 0; i < 24; i++) step(1);
    expect(player.position.x - x).toBeGreaterThan(0.9);
  });

  it('blocks walking through either NPC without blocking access to their side', () => {
    for (const npc of npcs) {
      const [x, z] = npc.at;
      spawn(x, z + 2);
      for (let i = 0; i < 70; i++) step(0, 1);
      expect(player.position.z - z).toBeGreaterThan(0.59);
      expect(player.position.z - z).toBeLessThan(0.8);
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

  it('lifts the rod on retrieval and sends a hooked fish above the water on the line', () => {
    const avatar = new PlayerVisual(), visual = new FishingVisual();
    const fishing = new Fishing(() => 0.05);
    const rod = avatar.root.getObjectByName('fishing-rod')!;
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
    expect(caught.visible).toBe(true);
    expect(caught.position.y).toBeGreaterThan(water.surface + 0.65);

    fishing.step(reelDuration);
    render();
    expect(rod.rotation.x).toBe(0);
    expect(visual.root.visible).toBe(false);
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

  it('rests on the ground for one second after tripping before standing up', () => {
    spawn(-6, -4.74);
    for (let i = 0; i < 60 && !player.blocked; i++) step(0, 1);
    expect(player.state).toBe('tripping');
    const visual = new PlayerVisual();
    const pose = () => {
      visual.update(player, STEP, 0, 1, true, false);
      return visual.root.getObjectByName('cat')!.rotation.x;
    };
    idle(Math.ceil(tripTiming.fall / STEP) + 1);
    const down = pose();
    expect(down).toBeGreaterThan(1);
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

  it('falls past the lip of a stone and a raised bed without the capsule riding the edge', () => {
    const stone = river.obstacles.find(obstacle => obstacle.look === 'stone');
    if (stone?.look !== 'stone') throw new Error('Crossing stone missing');
    const outline = stoneOutline(stone);
    const edge = Math.max(...outline.flatMap(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      return az * bz < 0 ? [(ax + (bx - ax) * az / (az - bz)) * stoneTopScale] : [];
    }));
    const bed: Point = [glade.npcs[0].at[0] - 2.4 + 2.2, glade.npcs[0].at[1] + 3];
    for (const [x, y, z] of [
      [stone.at[0] + edge + 0.055, stone.size[1], stone.at[1]],
      [bed[0] + 0.055, 0.34, bed[1]],
    ]) {
      player.teleport(x, z, 0, y + player.height + 0.06);
      idle(12);
      expect(player.position.y - player.height).toBeLessThan(y - 0.18);
      expect(player.position.x).toBeCloseTo(x, 2);
    }
    spawn(3.267, -38.224, 0.47);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeCloseTo(0.47, 1);

    spawn(bed[0] - 0.23, bed[1], 0.34);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeCloseTo(0.34, 1);
  });

  it('cannot stand above Finch or on the invisible corner of a boulder', () => {
    const [npcX, npcZ] = river.npcs[0].at;
    player.teleport(npcX, npcZ, 0, player.height + 1.30);
    idle(24);
    expect(player.position.y - player.height).toBeLessThan(0.30);
    const rock = river.obstacles.find(obstacle => obstacle.id === 'far-rock')!;
    spawn(rock.at[0] + 1.19, rock.at[1] + 0.96, rock.size[1]);
    idle(36);
    expect(player.grounded).toBe(true);
    expect(player.position.y - player.height).toBeLessThan(0.09);
  });

  it('lands on each stone in both directions without touching water', () => {
    const stones = river.obstacles.filter(entry => entry.look === 'stone');
    expect(water.south - water.north).toBeCloseTo(33.4);
    expect(stones).toHaveLength(22);
    expect(new Set(stones.flatMap(stone => stone.look === 'stone' ? [stone.shape] : [])).size).toBe(4);
    const xValues = stones.map(stone => stone.at[0]);
    expect(Math.max(...xValues) - Math.min(...xValues)).toBeGreaterThan(14);
    const gaps = stones.slice(1).map(({ at }, i) => Math.hypot(at[0] - stones[i].at[0], at[1] - stones[i].at[1]));
    expect(Math.min(...gaps)).toBeGreaterThan(2.3);
    expect(Math.max(...gaps)).toBeGreaterThan(3.0);
    const widths = stones.map(stone => stone.size[0]);
    expect(Math.min(...widths)).toBeLessThan(1);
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
    for (const { at } of stones) jumpTo(...at);
    jumpTo(0, water.north - 0.8);
    for (const { at } of [...stones].reverse()) jumpTo(...at);
    jumpTo(0, water.south + 0.85);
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
    const approach: Point = [32.65, 4.2];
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
          const launch = [previous.at[0] + dx / distance * 0.69, previous.at[1] + dz / distance * 0.69] as const;
          for (let tick = 0; tick < 85; tick++) {
            const x = launch[0] - player.position.x, z = launch[1] - player.position.z;
            if (Math.hypot(x, z) < 0.21) break;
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
    expect(ledges.length).toBe(13);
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
    expect(x - player.position.x).toBeLessThan(0.90);
    for (let tick = 0; tick < 38; tick++) step(0, 1);
    expect(z - player.position.z).toBeGreaterThan(1.60);
    world.setCave(false, false);
  });

  it('makes the cave route weave through the gates and allows a careful walk to the exit', () => {
    world.setCave(true, true);
    player.teleport(...caveEntry.at, caveEntry.facing);
    const challenge = new CaveChallenge();
    for (let tick = 0; tick < 290; tick++) step(0, 1);
    expect(player.position.z).toBeGreaterThan(caveGates[0].z);
    player.teleport(...caveEntry.at, caveEntry.facing);
    const route: Point[] = caveGates.flatMap(({ left, right, z }) => {
      const x = caveX + (left + right) / 2;
      return [[x, z + 1.57], [x, z - 1.58]] as const;
    });
    route.push(caveExit);
    let escaped = false;
    for (const [x, z] of route) {
      const remaining = () => Math.hypot(x - player.position.x, z - player.position.z);
      for (let tick = 0; tick < 740 && remaining() > 0.30 && !escaped; tick++) {
        const heading = Math.atan2(x - player.position.x, player.position.z - z);
        step(0, challenge.warning ? 0 : 1, heading);
        const event = challenge.step(STEP, player.position.x, player.position.z, player.position.y - player.height);
        expect(event, `near ${x},${z}`).not.toBe('wake');
        escaped = event === 'exit';
      }
      if (!escaped) expect(remaining(), `near cave waypoint ${x},${z}`).toBeLessThanOrEqual(0.30);
    }
    expect(escaped).toBe(true);
    const landing = forestPosition(player.position.x, player.position.z);
    world.setCave(false, true);
    spawn(...landing);
    expect(player.grounded).toBe(true);
    for (let tick = 0; tick < 60; tick++) step(0, 1, Math.PI);
    expect(player.grounded).toBe(true);
    expect(player.position.z).toBeGreaterThan(caveMouth.at[1] + 2);
    spawn(...caveMouth.at);
    expect(player.grounded).toBe(true);
    world.setCave(false, false);
  });

  it('moves collision with the rocks framing the exterior cave doorway', () => {
    const [x, z] = caveMouth.at;
    const approach = (atX: number) => {
      spawn(atX, z + 1.30);
      for (let tick = 0; tick < 48; tick++) step(0, 1);
      return player.position.z;
    };
    try {
      world.setCave(false, false);
      expect(approach(x)).toBeGreaterThan(z - 0.85);
      world.setCave(false, true);
      expect(approach(x - 1.76)).toBeGreaterThan(z - 0.85);
      expect(approach(x)).toBeLessThan(z - 1.2);
      expect(player.grounded).toBe(true);
    } finally { world.setCave(false, false); }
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
