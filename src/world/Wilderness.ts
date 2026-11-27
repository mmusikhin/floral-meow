import { Group, InstancedMesh, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { river, water, worldBounds } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import type { Point } from '../content/types';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { forestTrees, ground, groundCover, random, setGroundCoverDensity, waterPlane } from './Environment';
import type { GroundCoverBatch } from './Environment';

const span = 32, radius = 2;
const [originX, authoredRight, originZ, authoredSouth] = worldBounds;
const authoredColumns = (authoredRight - originX) / span;
const authoredRows = (authoredSouth - originZ) / span;
type Chunk = { root: Group; colliders: Collider[]; cover: GroundCoverBatch[]; trees: Mesh[] };

export class Wilderness {
  private readonly chunks = new Map<string, Chunk>();
  private currentX = Infinity;
  private currentZ = Infinity;
  private density = 1;

  constructor(private readonly root: Group, private readonly physics: PhysicsWorld,
    private readonly cameraObstacles: Set<Object3D>) {}

  get loaded() { return this.chunks.size; }

  setDensity(density: number) {
    this.density = density;
    for (const chunk of this.chunks.values()) setGroundCoverDensity(chunk.cover, density);
  }

  around(x: number, z: number) {
    const column = Math.floor((x - originX) / span), row = Math.floor((z - originZ) / span);
    if (column === this.currentX && row === this.currentZ) return;
    this.currentX = column; this.currentZ = row;
    const keep = new Set<string>();
    for (let iz = row - radius; iz <= row + radius; iz++) {
      for (let ix = column - radius; ix <= column + radius; ix++) {
        if (ix >= 0 && ix < authoredColumns && iz >= 0 && iz < authoredRows) continue;
        const key = ix + ':' + iz;
        keep.add(key);
        if (!this.chunks.has(key)) this.chunks.set(key, this.build(ix, iz));
      }
    }
    for (const [key, chunk] of this.chunks) {
      if (keep.has(key)) continue;
      chunk.root.removeFromParent();
      for (const mesh of chunk.trees) this.cameraObstacles.delete(mesh);
      for (const collider of chunk.colliders) this.physics.remove(collider);
      chunk.root.traverse(object => {
        if (object instanceof InstancedMesh) object.dispose();
        else if (object instanceof Mesh) object.geometry.dispose();
      });
      this.chunks.delete(key);
    }
  }

  private build(ix: number, iz: number): Chunk {
    const left = originX + ix * span, right = left + span;
    const north = originZ + iz * span, south = north + span;
    const root = new Group(), colliders: Collider[] = [];
    const bounds = [left, right, north, south] as const;
    root.name = 'wilderness-' + ix + ':' + iz;
    const seed = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ 1967;
    const rand = random(seed);
    const dry = ([[north, Math.min(south, water.north)], [Math.max(north, water.south), south]] as const)
      .filter(([from, to]) => from < to);
    const trees: Point[] = [];
    for (const [from, to] of dry) {
      ground(root, { bounds, color: river.color }, from, to);
      colliders.push(this.physics.box(left + span / 2, -0.6, (from + to) / 2, span, 1.2, to - from, 'ground'));
      const amount = Math.floor((to - from) / span * (4 + rand() * 7));
      for (let i = 0; i < amount; i++) {
        const x = left + 1.5 + rand() * (span - 3), z = from + 0.8 + rand() * Math.max(0, to - from - 1.6);
        if (!clearsCedarPeak(x, z, 4.15)) continue;
        trees.push([x, z]);
        colliders.push(this.physics.box(x, 0.94, z, 0.52, 1.88, 0.52));
      }
    }
    const wetFrom = Math.max(north, water.north), wetTo = Math.min(south, water.south);
    if (wetFrom < wetTo) waterPlane(root, left, right, wetFrom, wetTo);
    const treeMeshes = forestTrees(root, trees, rand, true);
    const cover = groundCover(root, bounds, dry, random(seed ^ 0x29a246), 0.91);
    setGroundCoverDensity(cover, this.density);
    this.root.add(root);
    root.updateWorldMatrix(true, true);
    for (const mesh of treeMeshes) this.cameraObstacles.add(mesh);
    return { root, colliders, cover, trees: treeMeshes };
  }
}
