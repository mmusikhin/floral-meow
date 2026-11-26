import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../../src/core/PhysicsWorld';
import { OrbitCamera } from '../../src/player/OrbitCamera';
import { PlayerVisual } from '../../src/player/PlayerVisual';
import { PlayerController } from '../../src/player/PlayerController';
import { World } from '../../src/world/World';
import { gate, river, water } from '../../src/content/world';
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
    player.teleport(x, z, Math.PI, groundY + player.height + movement.skin + 0.04);
    idle();
  }
  const isWet = () => world.inWater(player.collider, player.position, player.height);

  it('blocks the closed gate even when jumping and opens the same physical passage', () => {
    spawn(0, gate.z + 2);
    for (let i = 0; i < 90; i++) step(0, 1, 0, i === 12 || i === 54);
    expect(player.position.z).toBeGreaterThan(gate.z + 0.35);
    world.gateOpen(true);
    for (let i = 0; i < 90; i++) step(0, 1);
    expect(player.position.z).toBeLessThan(gate.z - 3);
    world.gateOpen(false);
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

  it('turns to the right with the mouse and clamps pitch to the expanded range', () => {
    const camera = new OrbitCamera(physics), point = new Vector3(0, 5, 13), heading = new Vector3();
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

  it('rests on the ground for 1.5 seconds after tripping before standing up', () => {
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
    const restSteps = Math.floor(1.5 / STEP) - 2;
    for (let i = 0; i < restSteps; i++) step(0, 1, 0, i === 0, true);
    expect(player.grounded).toBe(true);
    expect(player.state).toBe('tripping');
    expect(pose()).toBeCloseTo(down);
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

  it('lands on each stone in both directions without touching water', () => {
    const stones = river.obstacles.filter(entry => entry.look === 'stone');
    function jumpTo(x: number, z: number) {
      for (let tick = 0; tick < 67; tick++) {
        const dx = x - player.position.x, dz = z - player.position.z;
        const remaining = Math.hypot(dx, dz);
        step(0, remaining > 0.37 ? 1 : 0, Math.atan2(dx, -dz), tick === 0);
        expect(isWet(), 'water while jumping to ' + [x, z] + ' at tick ' + tick).toBe(false);
      }
      expect(player.grounded).toBe(true);
      expect(Math.hypot(x - player.position.x, z - player.position.z)).toBeLessThan(0.53);
    }
    spawn(0, water.south + 0.72);
    for (const { at } of stones) jumpTo(...at);
    jumpTo(0, water.north - 0.8);
    for (const { at } of [...stones].reverse()) jumpTo(...at);
    jumpTo(0, water.south + 0.85);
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
