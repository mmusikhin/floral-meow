import type { Point } from '../content/types';

export interface SnapflowerSeed { at: Point; facing: number; windup?: number; notice?: number }
export const snapflower = { notice: 3.22, reach: 2.49, bite: 0.26, recovery: 3, biteRadius: 0.77 };
export const stunDuration = 8;
const restMouth = 0.33;
const jawReach = 0.56;
const shieldRecoil = 0.36;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (t: number) => t * t * (3 - 2 * t);

export class Snapflower {
  readonly at: Point;
  readonly windup: number;
  private readonly notice: number;
  facing: number;
  phase: 'idle' | 'windup' | 'bite' | 'recover' | 'stunned' = 'idle';
  private elapsed = 0;
  private shieldImpact?: number;
  constructor(private readonly seed: SnapflowerSeed) {
    this.at = seed.at; this.windup = seed.windup ?? 0.72; this.facing = seed.facing;
    this.notice = seed.notice ?? snapflower.notice;
  }

  reset() { this.facing = this.seed.facing; this.phase = 'idle'; this.elapsed = 0; this.shieldImpact = undefined; }

  stun() {
    if (this.phase === 'stunned') return false;
    this.phase = 'stunned'; this.elapsed = 0;
    return true;
  }
  get deflected() { return this.phase === 'recover' && this.shieldImpact !== undefined; }

  get pose() {
    const t = this.elapsed;
    switch (this.phase) {
      case 'windup': {
        const crouch = ease(clamp(t / this.windup));
        return { forward: -0.16 * crouch, height: 1.34 - 0.36 * crouch, lean: -0.23 * crouch,
          mouth: 0.06 + 0.28 * crouch, warning: crouch };
      }
      case 'bite': {
        const push = this.extension(t);
        return { forward: push * (snapflower.reach - restMouth), height: 0.99 - 0.20 * push,
          lean: push * 0.57, mouth: 0.49 + 0.63 * Math.sin(Math.PI * clamp(t / snapflower.bite)), warning: 0 };
      }
      case 'recover': {
        const remaining = 1 - ease(clamp(t / (this.deflected ? shieldRecoil : snapflower.recovery)));
        const extension = this.shieldImpact ?? 1;
        const push = extension * remaining;
        return { forward: push * (snapflower.reach - restMouth), height: 1.34 - (0.35 + 0.20 * extension) * remaining,
          lean: push * 0.57, mouth: 0.06 + remaining * 0.43, warning: 0 };
      }
      case 'stunned': {
        const curl = ease(clamp(Math.min(t / 0.18, (stunDuration - t) / 0.48)));
        return { forward: 0.29 * curl, height: 1.34 - 0.63 * curl, lean: curl * 1.14, mouth: 0, warning: 0 };
      }
      default: return { forward: 0, height: 1.34, lean: 0, mouth: 0.06, warning: 0 };
    }
  }

  private extension(t: number) { return 1 - (1 - clamp(t / snapflower.bite)) ** 2; }

  step(dt: number, x: number, feet: number, z: number, vulnerable: boolean, shieldReach?: number) {
    const dx = x - this.at[0], dz = z - this.at[1];
    if (this.phase === 'idle') {
      if (!vulnerable || dx * dx + dz * dz > this.notice ** 2 || feet > 1.4) return false;
      this.phase = 'windup'; this.elapsed = 0;
      this.shieldImpact = undefined;
      this.facing = Math.atan2(dx, dz);
      return false;
    }
    const before = this.elapsed;
    this.elapsed += dt;
    if (this.phase === 'windup') {
      if (this.elapsed < this.windup * 0.43) this.facing = Math.atan2(dx, dz);
      if (this.elapsed >= this.windup) { this.phase = 'bite'; this.elapsed = 0; }
      return false;
    }
    if (this.phase === 'recover' || this.phase === 'stunned') {
      const duration = this.phase === 'stunned' ? stunDuration : snapflower.recovery;
      if (this.elapsed + 1e-9 >= duration) { this.phase = 'idle'; this.elapsed = 0; }
      return false;
    }
    const sin = Math.sin(this.facing), cos = Math.cos(this.facing);
    const along = sin * dx + cos * dz, sideways = cos * dx - sin * dz;
    const scale = snapflower.reach - restMouth;
    const forward = scale * this.extension(this.elapsed);
    const canHit = vulnerable && feet < 0.86 && feet > -0.4;
    if (canHit && shieldReach !== undefined && along > 0 && Math.abs(sideways) < snapflower.biteRadius) {
      // Stop the moving jaw at the shield, before the bite reaches the kitten.
      const contact = along - shieldReach - jawReach;
      if (forward >= contact) {
        this.shieldImpact = clamp(contact / scale);
        this.phase = 'recover'; this.elapsed = 0;
        return false;
      }
    }
    const tip = restMouth + forward;
    const trailing = restMouth + scale * this.extension(before);
    const closest = Math.max(trailing, Math.min(tip, along));
    const caught = canHit
      && (along - closest) ** 2 + sideways ** 2 < snapflower.biteRadius ** 2;
    if (this.elapsed >= snapflower.bite) { this.phase = 'recover'; this.elapsed = 0; }
    return caught;
  }
}
