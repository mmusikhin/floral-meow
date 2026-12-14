import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, Vector } from '@dimforge/rapier3d-compat';
import { movement, STEP } from '../game/GameConfig';

const down = { x: 0, y: -1, z: 0 };
const upright = { x: 0, y: 0, z: 0, w: 1 };
const footSamples = [[0, 0], [0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]] as const;
const edgeSamples = [[0.04, 0], [-0.04, 0], [0, 0.04], [0, -0.04]] as const;
const footProbeLift = 0.06;
const footProbeLength = 0.11;

export class PhysicsWorld {
  readonly world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  private readonly flatGround = new Map<number, number>();
  private readonly surfaceSolids = new Set<number>();
  private readonly paws = new RAPIER.Cylinder(0.01, movement.radius / 2);
  private readonly edgeSupports = new Map<number, boolean>();
  readonly cliffFaces = new Set<number>();
  private readonly terrain = new Set<number>();
  private readonly woodenSurfaces = new Set<number>();
  readonly tripHazards = new Set<number>();
  private readonly outside = new Set<Collider>();
  private readonly cave = new Set<Collider>();
  private readonly disabled = new Set<Collider>();
  private buildingCave = false;
  private inCave = false;
  constructor() { this.world.timestep = STEP; }
  static async create() { await RAPIER.init(); return new PhysicsWorld(); }

  buildCave<T>(build: () => T) {
    this.buildingCave = true;
    try { return build(); }
    finally { this.buildingCave = false; }
  }

  setRegion(inside: boolean) {
    if (this.inCave === inside) return;
    const previous = this.inCave ? this.cave : this.outside;
    this.inCave = inside;
    for (const collider of previous) collider.setEnabled(false);
    for (const collider of inside ? this.cave : this.outside) collider.setEnabled(!this.disabled.has(collider));
  }

  setColliderEnabled(collider: Collider, enabled: boolean) {
    if (enabled) this.disabled.delete(collider);
    else this.disabled.add(collider);
    const active = enabled && this.cave.has(collider) === this.inCave;
    if (active !== collider.isEnabled()) collider.setEnabled(active);
  }

  private register(collider: Collider) {
    (this.buildingCave ? this.cave : this.outside).add(collider);
    if (this.buildingCave !== this.inCave) collider.setEnabled(false);
    return collider;
  }

  box(x: number, y: number, z: number, width: number, height: number, depth: number,
    type: 'ground' | 'solid' | 'trip' | 'barrier' | 'water' = 'solid') {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, height / 2, depth / 2)
      .setTranslation(x, y, z).setSensor(type === 'water').setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (type === 'ground') this.flatGround.set(collider.handle, y + height / 2);
    if (type === 'solid') this.surfaceSolids.add(collider.handle);
    if (type === 'solid' || type === 'trip' || type === 'barrier') this.edgeSupports.set(collider.handle, type !== 'barrier');
    if (type === 'trip') this.tripHazards.add(collider.handle);
    return this.register(collider);
  }
  propBody(x: number, z: number, vertices: Float32Array, trip = false, surface: 'wood' | 'stone' = 'stone') {
    const shape = RAPIER.ColliderDesc.convexHull(vertices);
    if (!shape) throw new Error('Invalid obstacle geometry');
    const collider = this.world.createCollider(shape.setTranslation(x, 0, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    if (trip) this.tripHazards.add(collider.handle);
    else this.surfaceSolids.add(collider.handle);
    this.edgeSupports.set(collider.handle, true);
    if (surface === 'wood') this.woodenSurfaces.add(collider.handle);
    return this.register(collider);
  }
  terrainBody(vertices: Float32Array, indices: Uint32Array, convex: boolean, cliff = false) {
    const shape = convex ? RAPIER.ColliderDesc.convexHull(vertices)
      : RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
    if (!shape) throw new Error('Invalid mountain geometry');
    const collider = this.world.createCollider(shape.setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    this.surfaceSolids.add(collider.handle);
    this.terrain.add(collider.handle);
    if (cliff) this.cliffFaces.add(collider.handle);
    return this.register(collider);
  }
  isBarrier(collider: Collider) { return this.edgeSupports.get(collider.handle) === false; }
  isTerrain(collider: Collider) { return this.terrain.has(collider.handle); }
  flatGroundHeight(collider: Collider) { return this.flatGround.get(collider.handle); }

  footstepSurface(x: number, feet: number, z: number, exclude: Collider) {
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray({ x, y: feet + 0.15, z }, down), 0.28, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined,
      collider => !this.isBarrier(collider) && !this.cliffFaces.has(collider.handle));
    if (!hit || hit.normal.y < 0.55 || this.flatGround.has(hit.collider.handle)) return 'turf';
    return this.woodenSurfaces.has(hit.collider.handle) ? 'wood' : 'stone';
  }

  bladeContact(position: Vector, feet: number, facing: number, exclude: Collider) {
    const origin = { x: position.x, y: feet + 0.64, z: position.z };
    return [-0.48, 0, 0.48].some(offset => {
      const angle = facing + offset;
      const ray = new RAPIER.Ray(origin, { x: Math.sin(angle), y: -0.1, z: Math.cos(angle) });
      return !!this.world.castRay(ray, 1.23, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude);
    });
  }

  // A flat footprint catches the lip before the capsule can turn a downward
  // step into a sideways slide. Never promote a side face or an NPC to a floor.
  landingBelow(x: number, feet: number, z: number, descent: number) {
    const lift = footProbeLift + movement.skin;
    const hit = this.world.castShape({ x, y: feet + footProbeLift + this.paws.halfHeight, z }, upright,
      down, this.paws, 0, footProbeLength + descent, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, undefined, undefined, c => this.surfaceSolids.has(c.handle) && !this.cliffFaces.has(c.handle));
    if (!hit || hit.normal1.y < 0.995 || hit.time_of_impact < lift - 0.004) return;
    return { collider: hit.collider, dy: Math.min(0, lift - hit.time_of_impact) };
  }

  edgeFooting(collider: Collider, x: number, feet: number, z: number) {
    const supported = (dx: number, dz: number) => {
      const hit = collider.castRayAndGetNormal(new RAPIER.Ray({ x: x + dx, y: feet + footProbeLift, z: z + dz }, down),
        footProbeLength, false);
      return !!hit && hit.normal.y >= 0.71;
    };
    if (supported(0, 0)) return true;
    let supports = 0;
    for (const [dx, dz] of edgeSamples) if (supported(dx, dz) && ++supports === 2) return true;
    return false;
  }

  needsEdgeFooting(collider: Collider) {
    return this.edgeSupports.has(collider.handle);
  }
  hasFooting(x: number, feet: number, z: number, exclude: Collider) {
    return footSamples.some(([dx, dz], index) => {
      const hit = this.world.castRayAndGetNormal(new RAPIER.Ray({ x: x + dx, y: feet + 0.16, z: z + dz }, down),
        0.23, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined,
        collider => !this.cliffFaces.has(collider.handle) && (index === 0
          ? !this.isBarrier(collider)
          : !this.needsEdgeFooting(collider)));
      return !!hit && hit.normal.y >= 0.71
        && (!this.needsEdgeFooting(hit.collider) || this.edgeFooting(hit.collider, x, feet, z));
    });
  }
  restSurface(x: number, feet: number, z: number, exclude: Collider) {
    const y = feet + 0.32;
    let surface: number | undefined;
    this.world.intersectionsWithRay(new RAPIER.Ray({ x, y, z }, down), 1.08, false, hit => {
      if (hit.normal.y >= 0.55) surface = Math.max(surface ?? -Infinity, y - hit.timeOfImpact);
      return true;
    }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude, undefined,
    collider => !this.isBarrier(collider) && !this.cliffFaces.has(collider.handle));
    return surface;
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
    return this.register(collider);
  }

  characterHead(x: number, y: number, z: number, radius: number) {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.ball(radius)
      .setTranslation(x, y, z).setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL));
    this.edgeSupports.set(collider.handle, false);
    return this.register(collider);
  }

  remove(collider: Collider) {
    this.outside.delete(collider);
    this.cave.delete(collider);
    this.disabled.delete(collider);
    this.flatGround.delete(collider.handle);
    this.surfaceSolids.delete(collider.handle);
    this.edgeSupports.delete(collider.handle);
    this.tripHazards.delete(collider.handle);
    this.cliffFaces.delete(collider.handle);
    this.terrain.delete(collider.handle);
    this.woodenSurfaces.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }
}
