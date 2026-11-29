import { caveCreatureHeight, caveCreatureRadius, caveCreatures, caveCrystals, crossesCaveOpening } from '../content/cave';
import { movement } from '../game/GameConfig';
import { swordReaches } from './Equipment';

const attackDuration = 0.49;
const distance = (x: number, z: number, point: readonly [number, number]) => Math.hypot(x - point[0], z - point[1]);

export class CaveChallenge {
  attacker = -1;
  touchedCrystal = -1;
  attack = 0;
  targetX = 0;
  targetZ = 0;
  reset() {
    this.attacker = this.touchedCrystal = -1;
    this.attack = 0;
  }

  step(dt: number, x: number, z: number, feet: number, descending = false, swordFacing?: number) {
    if (this.attack > 0) {
      this.attack = Math.min(attackDuration, this.attack + dt);
      this.targetX = x; this.targetZ = z;
      if (this.attack >= attackDuration) return 'eaten';
      return;
    }
    this.touchedCrystal = caveCrystals.findIndex(({ at, radius, height }) =>
      feet <= height + movement.skin && distance(x, z, at) <= radius + 0.11);
    let closest = Infinity;
    caveCreatures.forEach((creature, i) => {
      const range = distance(x, z, creature);
      if (range >= closest) return;
      const landing = descending && feet <= caveCreatureHeight + movement.skin + 0.12
        && range <= caveCreatureRadius + movement.radius + 0.02;
      const struck = swordFacing !== undefined && feet < 1.12 && swordReaches(x, z, swordFacing, creature);
      if (this.touchedCrystal < 0 && !landing && !struck) return;
      this.attacker = i;
      closest = range;
    });
    if (this.attacker >= 0) {
      this.attack = dt; this.targetX = x; this.targetZ = z;
      return 'attack';
    }
    if (crossesCaveOpening(x, z)) return 'exit';
  }

  get lungeAmount() {
    return Math.min(1, this.attack / attackDuration) ** 2.2;
  }
}
