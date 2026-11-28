import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, Vector } from '@dimforge/rapier3d-compat';
import { STEP } from '../game/GameConfig';

const footSamples = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]] as const;

export class PhysicsWorld {
  readonly world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  private readonly surfaceSolids = new Set<number>();
  private readonly edgeSupports = new Map<number, boolean>();
  readonly cliffFaces = new Set<number>();
  readonly tripHazards = new Set<number>();
  constructor() { this.world.timestep = STEP; }
  static async create() { await RAPIER.init(); return new PhysicsWorld(); }

  box(x: number, y: number, z: number, width: number, height: number, depth: number,
    type: 'ground' | 'solid' | 'trip' | 'barrier' | 'water' = 'solid') {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
      .setTranslation(x, y, z).setSensor(type === 'water').setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (type === 'solid') this.surfaceSolids.add(collider.handle);
    if (type === 'solid' || type === 'trip' || type === 'barrier') this.edgeSupports.set(collider.handle, type !== 'barrier');
    if (type === 'trip') this.tripHazards.add(collider.handle);
    return collider;
  }
  propBody(x: number, z: number, vertices: Float32Array, trip = false) {
    const shape = RAPIER.ColliderDesc.convexHull(vertices);
    if (!shape) throw new Error('Invalid obstacle geometry');
    const collider = this.world.createCollider(shape.setTranslation(x, 0, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (trip) this.tripHazards.add(collider.handle);
    else this.surfaceSolids.add(collider.handle);
    this.edgeSupports.set(collider.handle, true);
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
  edgeContact(collider: Collider, feet: number, x: number, z: number, step: Vector, landing: Vector | null) {
    const walkable = this.edgeSupports.get(collider.handle);
    if (walkable === undefined || (this.tripHazards.has(collider.handle) && feet < 0.12)) return 'support';
    if (!walkable) return 'omit';
    // The capsule's rounded rim can touch even when the centre is past the supporting surface.
    const supports = (dx: number, dz: number) => {
      const ray = new RAPIER.Ray({ x: x + dx, y: feet + 0.125, z: z + dz }, { x: 0, y: -1, z: 0 });
      const hit = collider.castRayAndGetNormal(ray, 0.21 - step.y, false);
      return !!hit && hit.normal.y >= 0.71;
    };
    if (supports(landing?.x ?? step.x, landing?.z ?? step.z)) return 'support';
    // A deliberate jump may brush the lip on its way in. Keep the contact until the centre is above it.
    if (landing && supports(step.x * 6, step.z * 6)) return 'approach';
    return 'omit';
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
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setTranslation(x, halfHeight, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    this.edgeSupports.set(collider.handle, false);
  }
  remove(collider: Collider) {
    this.surfaceSolids.delete(collider.handle);
    this.edgeSupports.delete(collider.handle);
    this.tripHazards.delete(collider.handle);
    this.cliffFaces.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }
}
