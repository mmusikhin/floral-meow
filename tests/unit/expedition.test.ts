import { describe, expect, it } from 'vitest';
import { caveCreatures, caveCrystals, caveEntry, caveExit, caveOpeningX, caveOpeningZ, forestOpening, forestOutward, forestPosition } from '../../src/content/cave';
import { fish } from '../../src/content/fish';
import { river, water } from '../../src/content/world';
import { summit } from '../../src/content/mountain';
import { mountainWind, riverAmbience } from '../../src/core/Audio';
import { CaveChallenge } from '../../src/systems/CaveChallenge';
import { Fishing, castDuration, findCastTarget, reelDuration } from '../../src/systems/Fishing';

it('plays the river loudest above the water, quieter on both banks and silently in the cave', () => {
  const overWater = (water.north + water.south) / 2;
  expect(riverAmbience(overWater, false)).toBe(1);
  expect(riverAmbience(overWater, true)).toBe(0);
  for (const [edge, outward] of [[water.north, -1], [water.south, 1]]) {
    const near = riverAmbience(edge + outward * 2, false);
    const far = riverAmbience(edge + outward * 10, false);
    expect(near).toBeLessThan(1);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(riverAmbience(edge + outward * 25, false)).toBe(0);
  }
});

it('brings in mountain wind progressively and reaches full level at the summit', () => {
  expect(mountainWind(0)).toBe(0);
  expect(mountainWind(6)).toBeGreaterThan(0);
  expect(mountainWind(6)).toBeLessThan(mountainWind(12));
  expect(mountainWind(12)).toBeLessThan(mountainWind(18));
  expect(mountainWind(summit.elevation)).toBe(1);
});

it('aims a cast along the kitten’s heading on stones and from the bank', () => {
  const stone = river.obstacles.find(entry => entry.id === 'stone-3')!.at;
  for (const side of [-1, 1]) {
    const cast = findCastTarget(stone, side * Math.PI / 2)!;
    expect(cast[0]).toBeCloseTo(stone[0] + side * 2.4);
    expect(cast[1]).toBeCloseTo(stone[1]);
  }

  const bank = [22, -26] as const;
  const facing = Math.PI - Math.atan(0.4);
  const target = findCastTarget(bank, facing)!;
  expect(Math.atan2(target[0] - bank[0], target[1] - bank[1])).toBeCloseTo(facing);
  expect(findCastTarget(bank, Math.PI / 2)![1]).toBeLessThan(bank[1]);
});

describe('Hush Cave', () => {
  it('recognizes the full doorway even during a jump and maps it to the forest', () => {
    const cave = new CaveChallenge();
    expect(cave.step(1 / 60, caveOpeningX + 0.02, caveOpeningZ + 1.08, 0)).toBeUndefined();
    expect(cave.step(1 / 60, caveOpeningX - 0.02, caveOpeningZ + 1.08, 1.82)).toBe('exit');
    const [x, z] = forestPosition(caveOpeningX - 0.02, caveOpeningZ + 1.08);
    const dx = x - forestOpening[0], dz = z - forestOpening[1];
    expect(dx * forestOutward[0] + dz * forestOutward[1]).toBeCloseTo(0.02);
    expect(dx * forestOutward[1] - dz * forestOutward[0]).toBeCloseTo(1.08);
  });
  it('attacks on the first crystal contact and lets the player jump clear of it', () => {
    const cave = new CaveChallenge();
    const at = (point: readonly [number, number], feet = 0, dt = 1 / 60) => cave.step(dt, ...point, feet);
    const crystal = caveCrystals[0];
    expect(at(crystal.at, crystal.height + 0.12)).toBeUndefined();
    expect(at([crystal.at[0] + crystal.radius + 0.15, crystal.at[1]])).toBeUndefined();
    expect(at(crystal.at, crystal.height)).toBe('attack');
    expect(cave.attacker).toBe(0);
    expect(cave.touchedCrystal).toBe(0);
    expect(at(caveExit, 0, 0.51)).toBe('eaten');
    cave.reset();
    expect(cave.attacker).toBe(-1);
    expect(at(caveEntry.at, 0, 3.15)).toBeUndefined();
    expect(cave.attack).toBe(0);
    expect(at(caveExit)).toBe('exit');
  });

  it('retaliates against a sword strike and a landing but allows a quiet approach', () => {
    const cave = new CaveChallenge(), [x, z] = caveCreatures[0];
    expect(cave.step(1 / 60, x, z + 0.74, 0)).toBeUndefined();
    expect(cave.step(1 / 60, x, z + 0.74, 0, false, 0)).toBeUndefined();
    expect(cave.step(1 / 60, x, z + 1.2, 0, false, Math.PI)).toBe('attack');
    expect(cave.touchedCrystal).toBe(-1);
    cave.reset();
    expect(cave.step(1 / 60, x, z, 1.55, true)).toBeUndefined();
    expect(cave.step(1 / 60, x, z, 1.02, true)).toBe('attack');
  });
});

describe('fishing', () => {
  it('can bite soon after a cast or leave the float waiting for several seconds', () => {
    const quick = new Fishing(() => 0);
    const slow = new Fishing(() => 0.99);
    for (const rod of [quick, slow]) {
      rod.cast([0, 0], [0, -4]);
      expect(rod.step(castDuration)).toBe('landed');
    }
    expect(quick.step(1.3)).toBe('bite');
    expect(slow.step(6)).toBeUndefined();
    expect(slow.phase).toBe('waiting');
    expect(slow.step(0.6)).toBe('bite');
  });

  it('requires waiting for a bite and reeling before the float rises', () => {
    const [bank, water] = [[0, 0], [0, -4]] as const;
    const fishing = new Fishing(() => 0.05);
    fishing.cast(bank, water);
    expect(fishing.phase).toBe('casting');
    expect(fishing.step(castDuration / 2)).toBeUndefined();
    expect(fishing.castProgress).toBeCloseTo(0.5);
    expect(fishing.reel()).toBeUndefined();
    expect(fishing.step(castDuration / 2)).toBe('landed');
    expect(fishing.castProgress).toBeNull();
    expect(fishing.phase).toBe('waiting');
    expect(fishing.step(2)).toBe('bite');
    expect(fishing.step(1.31)).toBe('missed');
    expect(fishing.phase).toBe('reeling');
    expect(fishing.reel()).toBeUndefined();
    expect(fishing.step(reelDuration)).toBe('retrieved');
    fishing.cast(bank, water);
    expect(fishing.step(castDuration)).toBe('landed');
    expect(fishing.reel()).toBeUndefined();
    expect(fishing.phase).toBe('reeling');
    expect(fishing.hooked).toBeUndefined();
    expect(fishing.step(reelDuration)).toBe('retrieved');
    fishing.cast(bank, water);
    expect(fishing.step(castDuration + 2)).toBe('bite');
    expect(fishing.reel()?.id).toBe('willow-roach');
    expect(fishing.reel()).toBeUndefined();
    expect(fishing.step(reelDuration / 2)).toBeUndefined();
    expect(fishing.reelProgress).toBeCloseTo(0.5);
    expect(fishing.hooked?.id).toBe('willow-roach');
    expect(fishing.step(reelDuration / 2)).toBe('retrieved');
    expect(fishing.phase).toBe('idle');
  });

  it('has six common, three rare and three legendary specimens with weighted catches', () => {
    expect(fish.map(entry => entry.rarity)).toEqual([
      ...Array(6).fill('common'), ...Array(3).fill('rare'), ...Array(3).fill('legendary'),
    ]);
    for (const [sample, rarity] of [[0.719, 'common'], [0.72, 'rare'], [0.95, 'legendary']] as const) {
      const rolls = [0, sample, 0.5];
      const fishing = new Fishing(() => rolls.shift()!);
      fishing.cast([0, 0], [0, -2]);
      fishing.step(castDuration + 2);
      expect(fishing.reel()?.rarity).toBe(rarity);
    }
  });
});
