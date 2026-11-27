import { fish } from '../content/fish';
import type { Point } from '../content/types';

const groups = {
  common: fish.filter(entry => entry.rarity === 'common'),
  rare: fish.filter(entry => entry.rarity === 'rare'),
  legendary: fish.filter(entry => entry.rarity === 'legendary'),
};

export const castDuration = 0.68;
export const castRelease = 0.44;

export class Fishing {
  phase: 'idle' | 'casting' | 'waiting' | 'bite' = 'idle';
  float: Point = [0, 0];
  bank: Point = [0, 0];
  private timer = 0;
  private castTime = 0;
  get castProgress() { return this.phase === 'casting' ? this.castTime / castDuration : null; }
  constructor(private readonly random = Math.random) {}

  cast(bank: Point, float: Point) {
    if (this.phase !== 'idle') return;
    this.bank = bank; this.float = float;
    this.phase = 'casting';
    this.castTime = 0;
    this.timer = 1.75 + this.random() * 2.8;
  }
  cancel() { this.phase = 'idle'; }

  step(dt: number) {
    if (this.phase === 'idle') return;
    const casting = this.phase === 'casting';
    if (casting) {
      const needed = castDuration - this.castTime;
      if (dt < needed - 1e-9) {
        this.castTime += dt;
        return;
      }
      this.phase = 'waiting';
      dt = Math.max(0, dt - needed);
    }
    this.timer -= dt;
    if (this.timer > 0) return casting ? 'landed' : undefined;
    if (this.phase === 'waiting') {
      this.phase = 'bite'; this.timer = 1.30;
      return 'bite';
    }
    this.cancel();
    return 'missed';
  }

  reel() {
    if (this.phase === 'casting') return;
    const biting = this.phase === 'bite';
    this.cancel();
    if (!biting) return;
    const roll = this.random();
    const group = groups[roll < 0.72 ? 'common' : roll < 0.95 ? 'rare' : 'legendary'];
    return group[Math.floor(this.random() * group.length)];
  }
}
