import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, Vector } from '@dimforge/rapier3d-compat';
import { STEP } from '../game/GameConfig';

export class PhysicsWorld {
  readonly world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  private readonly cameraSolids = new Set<number>();
  readonly tripHazards = new Set<number>();
  private readonly cameraFilter = (collider: Collider) => this.cameraSolids.has(collider.handle);
  constructor() { this.world.timestep = STEP; }
  static async create() { await RAPIER.init(); return new PhysicsWorld(); }

  box(x: number, y: number, z: number, width: number, height: number, depth: number,
    type: 'ground' | 'solid' | 'trip' | 'water' = 'solid') {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
      .setTranslation(x, y, z).setSensor(type === 'water').setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (type === 'solid') this.cameraSolids.add(collider.handle);
    if (type === 'trip') this.tripHazards.add(collider.handle);
    return collider;
  }
  remove(collider: Collider) {
    this.cameraSolids.delete(collider.handle);
    this.tripHazards.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }
  cameraDistance(origin: Vector, direction: Vector, distance: number) {
    const hit = this.world.castRay(new RAPIER.Ray(origin, direction), distance, true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, this.cameraFilter);
    return hit ? Math.max(0.5, hit.timeOfImpact - 0.22) : distance;
  }
}
