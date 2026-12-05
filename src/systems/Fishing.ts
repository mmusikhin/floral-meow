import { fish } from '../content/fish';
import type { Fish } from '../content/fish';
import { stoneOutline } from '../content/stoneShapes';
import type { Point } from '../content/types';
import { river, water } from '../content/world';

const groups = {
  common: fish.filter(entry => entry.rarity === 'common'),
  rare: fish.filter(entry => entry.rarity === 'rare'),
  legendary: fish.filter(entry => entry.rarity === 'legendary'),
};

export const castDuration = 0.68;
export const castRelease = 0.44;
export const reelDuration = 0.86;

const stoneFootprints = river.obstacles.filter(obstacle => obstacle.look === 'stone').map(stone => ({
  at: stone.at,
  radius: Math.max(...stoneOutline(stone).map(([offsetX, offsetZ]) => Math.hypot(offsetX, offsetZ))),
}));
const castAngles = [0, Math.PI / 8, -Math.PI / 8, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI];

function isOpenWater([targetX, targetZ]: Point) {
  return targetZ > water.north + 0.18 && targetZ < water.south - 0.18
    && stoneFootprints.every(({ at: [stoneX, stoneZ], radius }) =>
      Math.hypot(targetX - stoneX, targetZ - stoneZ) > radius + 0.14);
}

export function findCastTarget([playerX, playerZ]: Point, facing: number): Point | undefined {
  const shore = playerZ >= water.south ? water.south : playerZ <= water.north ? water.north : null;
  if (shore !== null) {
    if (Math.abs(shore - playerZ) >= 3.4) return;
    const targetZ = shore + (shore === water.south ? -2 : 2);
    const forwardX = Math.sin(facing), forwardZ = Math.cos(facing);
    const toWater = targetZ - playerZ;
    const forwardDistance = toWater / forwardZ;
    const sideways = forwardDistance > 0 ? forwardX * forwardDistance : forwardX * 1.6;
    const aimX = playerX + Math.max(-2.4, Math.min(2.4, sideways));
    for (const offset of [0, 1.6, -1.6]) {
      const target: Point = [aimX + offset, targetZ];
      if (isOpenWater(target)) return target;
    }
    return;
  }

  const reach = 2.4;
  for (const offset of castAngles) {
    const heading = facing + offset;
    const target: Point = [playerX + Math.sin(heading) * reach, playerZ + Math.cos(heading) * reach];
    if (isOpenWater(target)) return target;
  }
}

export class Fishing {
  phase: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling' = 'idle';
  float: Point = [0, 0];
  bank: Point = [0, 0];
  private timer = 0;
  private castTime = 0;
  get castProgress() { return this.phase === 'casting' ? this.castTime / castDuration : null; }
  private reelTime = 0;
  private catch: Fish | undefined;
  get reelProgress() { return this.phase === 'reeling' ? this.reelTime / reelDuration : null; }
  get hooked() { return this.catch; }
  constructor(private readonly random = Math.random) {}

  cast(bank: Point, float: Point) {
    if (this.phase !== 'idle') return;
    this.bank = bank; this.float = float;
    this.phase = 'casting';
    this.castTime = 0;
    this.timer = 1.20 + this.random() * 5.40;
  }
  cancel() {
    this.phase = 'idle';
    this.catch = undefined;
  }

  private startReel(fish?: Fish) {
    this.catch = fish;
    this.reelTime = 0;
    this.phase = 'reeling';
  }

  step(dt: number) {
    if (this.phase === 'idle') return;
    if (this.phase === 'reeling') {
      this.reelTime += dt;
      if (this.reelTime < reelDuration - 1e-9) return;
      this.cancel();
      return 'retrieved';
    }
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
    this.startReel();
    return 'missed';
  }

  reel() {
    if (this.phase === 'waiting') {
      this.startReel();
    } else if (this.phase === 'bite') {
      const roll = this.random();
      const group = groups[roll < 0.72 ? 'common' : roll < 0.95 ? 'rare' : 'legendary'];
      const caught = group[Math.floor(this.random() * group.length)];
      this.startReel(caught);
      return caught;
    }
  }
}
