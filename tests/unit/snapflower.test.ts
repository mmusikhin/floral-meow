import { expect, it } from 'vitest';
import { glade, hungryPlants } from '../../src/content/world';
import { STEP } from '../../src/game/GameConfig';
import { Snapflower, snapflower } from '../../src/systems/Snapflower';

function prime() {
  const plant = new Snapflower({ at: [0, 0], facing: 0 });
  plant.step(STEP, 0, 0, 2.4, true);
  for (let i = 0; plant.phase === 'windup'; i++) {
    expect(i).toBeLessThan(60);
    expect(plant.step(STEP, 0, 0, 2.4, true)).toBe(false);
  }
  expect(plant.phase).toBe('bite');
  return plant;
}

it('gives the first flower a single guard before overlapping ranges later', () => {
  const guards = ([x, z]: readonly [number, number]) => hungryPlants
    .filter(plant => Math.hypot(x - plant.at[0], z - plant.at[1]) < ('notice' in plant ? plant.notice : snapflower.notice)).length;
  expect(guards(glade.flowers[0].at)).toBe(1);
  expect(guards(glade.flowers[8].at)).toBe(2);
  expect(guards(glade.flowers[9].at)).toBe(3);
});

it('crouches and commits to one direction before lunging', () => {
  const plant = new Snapflower({ at: [0, 0], facing: 0 });
  plant.step(STEP, 0, 0, 2.4, true);
  for (let i = 0; i < 27; i++) plant.step(STEP, 0, 0, 2.4, true);
  expect(plant.pose.height).toBeLessThan(1.2);
  expect(plant.pose.warning).toBeGreaterThan(0.5);
  const heading = plant.facing;
  while (plant.phase === 'windup') plant.step(STEP, 2.4, 0, 0, true);
  expect(plant.facing).toBe(heading);
});

it('catches a stationary kitten during the bite and recovers for three seconds', () => {
  const plant = prime();
  let hit = false;
  while (plant.phase === 'bite') hit = plant.step(STEP, 0, 0, 2.4, true) || hit;
  expect(hit).toBe(true);
  expect(plant.phase).toBe('recover');
  const frames = Math.round(snapflower.recovery / STEP);
  for (let i = 0; i < frames - 1; i++) {
    expect(plant.step(STEP, 0, 0, 2.4, true)).toBe(false);
    expect(plant.phase).toBe('recover');
  }
  plant.step(STEP, 0, 0, 2.4, true);
  expect(plant.phase).toBe('idle');
});

it('misses if the kitten sidesteps or jumps clear of the lunge', () => {
  for (const [x, feet] of [[1.3, 0], [0, 1.03]]) {
    const plant = prime();
    while (plant.phase === 'bite') expect(plant.step(STEP, x, feet, 2.4, true)).toBe(false);
  }
});
