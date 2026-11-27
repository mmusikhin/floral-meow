import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, Vector } from '@dimforge/rapier3d-compat';
import { STEP } from '../game/GameConfig';

const footSamples = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]] as const;

export class PhysicsWorld {
  readonly world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  private readonly surfaceSolids = new Set<number>();
  readonly cliffFaces = new Set<number>();
  readonly tripHazards = new Set<number>();
  constructor() { this.world.timestep = STEP; }
  static async create() { await RAPIER.init(); return new PhysicsWorld(); }

  box(x: number, y: number, z: number, width: number, height: number, depth: number,
    type: 'ground' | 'solid' | 'trip' | 'water' = 'solid') {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
      .setTranslation(x, y, z).setSensor(type === 'water').setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (type === 'solid') this.surfaceSolids.add(collider.handle);
    if (type === 'trip') this.tripHazards.add(collider.handle);
    return collider;
  }
  stoneBody(x: number, z: number, vertices: Float32Array) {
    const shape = RAPIER.ColliderDesc.convexHull(vertices);
    if (!shape) throw new Error('Invalid stepping stone geometry');
    this.world.createCollider(shape.setTranslation(x, 0, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
  }
  terrainBody(vertices: Float32Array, indices: Uint32Array, convex: boolean, cliff = false) {
    const shape = convex ? RAPIER.ColliderDesc.convexHull(vertices)
      : RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
    if (!shape) throw new Error('Invalid mountain geometry');
    const collider = this.world.createCollider(shape.setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    this.surfaceSolids.add(collider.handle);
    if (cliff) this.cliffFaces.add(collider.handle);
    return collider;
  }
  hasFooting(x: number, feet: number, z: number, exclude: Collider) {
    return footSamples.some(([dx, dz]) => {
      const hit = this.world.castRayAndGetNormal(new RAPIER.Ray({ x: x + dx, y: feet + 0.16, z: z + dz }, { x: 0, y: -1, z: 0 }),
        0.23, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined,
        collider => !this.cliffFaces.has(collider.handle));
      return !!hit && hit.normal.y >= 0.71;
    });
  }
  surfaceHeight(origin: Vector, exclude: Collider) {
    const hit = this.world.castRay(new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 }), 15, true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined,
      collider => this.surfaceSolids.has(collider.handle));
    return hit ? Math.max(0, origin.y - hit.timeOfImpact) : 0;
  }
  characterBody(x: number, z: number, radius: number, height: number) {
    const halfHeight = height / 2;
    // These slender colliders stop the player without pulling the camera inward.
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setTranslation(x, halfHeight, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
  }
  remove(collider: Collider) {
    this.surfaceSolids.delete(collider.handle);
    this.tripHazards.delete(collider.handle);
    this.cliffFaces.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }
}
