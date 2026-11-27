import { caveCreatures, crossesCaveOpening, twigs } from '../content/cave';

const warningDuration = 3.05;
const attackDuration = 0.49;
const distance = (x: number, z: number, point: readonly [number, number]) => Math.hypot(x - point[0], z - point[1]);

export class CaveChallenge {
  readonly listeners = new Set<number>();
  readonly touching = new Set<number>();
  warning = 0;
  attack = 0;
  targetX = 0;
  targetZ = 0;
  reset() {
    this.listeners.clear();
    this.touching.clear();
    this.warning = this.attack = 0;
  }

  step(dt: number, x: number, z: number, feet: number) {
    if (this.attack > 0) {
      this.attack = Math.min(attackDuration, this.attack + dt);
      this.targetX = x; this.targetZ = z;
      if (this.attack >= attackDuration) return 'eaten';
      return;
    }
    if (this.warning > 0) {
      this.warning = Math.max(0, this.warning - dt);
      if (!this.warning) this.listeners.clear();
    }
    let newTwig = false;
    twigs.forEach((twig, i) => {
      const hit = feet < 0.16 && distance(x, z, twig) < 0.69;
      if (hit && !this.touching.has(i)) newTwig = true;
      if (hit) this.touching.add(i);
      else this.touching.delete(i);
    });
    if (newTwig) {
      if (this.warning > 0) {
        this.attack = dt; this.targetX = x; this.targetZ = z;
        return 'wake';
      }
      const ordered = caveCreatures.map((creature, i) => ({ i, distance: distance(x, z, creature) }))
        .sort((a, b) => a.distance - b.distance);
      this.listeners.add(ordered[0].i);
      for (const candidate of ordered.slice(1, 3)) {
        if (candidate.distance < 5.2) this.listeners.add(candidate.i);
      }
      this.warning = warningDuration;
      return 'stir';
    }
    if (crossesCaveOpening(x, z)) return 'exit';
  }

  get alertAmount() {
    return this.warning ? Math.min(1, (warningDuration - this.warning) * 8, this.warning * 4) : 0;
  }
  get lungeAmount() {
    return Math.min(1, this.attack / attackDuration) ** 2.2;
  }
}
