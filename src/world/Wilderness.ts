import { Group, InstancedMesh, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { water, worldBounds } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import type { Point } from '../content/types';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { forestTrees, ground, groundCover, random, setGroundCoverDensity, waterPlane } from './Environment';
import type { GroundCoverBatch, VegetationExclusion } from './Environment';

const span = 32, radius = 2;
const [originX, authoredRight, originZ, authoredSouth] = worldBounds;
const authoredColumns = (authoredRight - originX) / span;
const authoredRows = (authoredSouth - originZ) / span;
type Chunk = { root: Group; colliders: Collider[]; cover: GroundCoverBatch[]; trees: Group[] };
type PendingChunk = { key: string; ix: number; iz: number; distance: number };

export class Wilderness {
  private readonly chunks = new Map<string, Chunk>();
  private pending: PendingChunk[] = [];
  private obsolete: string[] = [];
  private currentX = Infinity;
  private currentZ = Infinity;
  private density = 1;

  constructor(private readonly root: Group, private readonly physics: PhysicsWorld,
    private readonly cameraObstacles: Set<Object3D>, private readonly excludesVegetation: VegetationExclusion) {}

  get loaded() { return this.chunks.size; }

  setDensity(density: number) {
    this.density = density;
    for (const chunk of this.chunks.values()) setGroundCoverDensity(chunk.cover, density);
  }

  around(x: number, z: number, immediate = true) {
    const column = Math.floor((x - originX) / span), row = Math.floor((z - originZ) / span);
    if (!Number.isSafeInteger(column) || !Number.isSafeInteger(row)
      || Math.max(Math.abs(column), Math.abs(row)) >= Number.MAX_SAFE_INTEGER - radius) return;
    if (column !== this.currentX || row !== this.currentZ) this.queueAround(column, row);
    if (immediate) {
      while (this.pending.length || this.obsolete.length) this.loadNext();
    }
  }

  private queueAround(column: number, row: number) {
    this.currentX = column; this.currentZ = row;
    const keep = new Set<string>();
    this.pending = [];
    for (let iz = row - radius; iz <= row + radius; iz++) {
      for (let ix = column - radius; ix <= column + radius; ix++) {
        if (ix >= 0 && ix < authoredColumns && iz >= 0 && iz < authoredRows) continue;
        const key = ix + ':' + iz;
        keep.add(key);
        if (!this.chunks.has(key)) this.pending.push({ key, ix, iz, distance: (ix - column) ** 2 + (iz - row) ** 2 });
      }
    }
    this.pending.sort((a, b) => a.distance - b.distance);
    this.obsolete = [...this.chunks.keys()].filter(key => !keep.has(key));
  }

  loadNext() {
    const next = this.pending.shift();
    if (next) this.chunks.set(next.key, this.build(next.ix, next.iz));
    const key = this.obsolete.pop();
    if (key === undefined) return;
    const chunk = this.chunks.get(key)!;
    chunk.root.removeFromParent();
    for (const mesh of chunk.trees) this.cameraObstacles.delete(mesh);
    for (const collider of chunk.colliders) this.physics.remove(collider);
    chunk.root.traverse(object => {
      if (object instanceof InstancedMesh) object.dispose();
      else if (object instanceof Mesh) object.geometry.dispose();
    });
    this.chunks.delete(key);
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
      ground(root, { bounds }, from, to);
      colliders.push(this.physics.box(left + span / 2, -0.6, (from + to) / 2, span, 1.2, to - from, 'ground'));
      const amount = Math.floor((to - from) / span * (4 + rand() * 7));
      for (let i = 0; i < amount; i++) {
        const x = left + 1.5 + rand() * (span - 3), z = from + 0.8 + rand() * Math.max(0, to - from - 1.6);
        if (!clearsCedarPeak(x, z, 4.15)) continue;
        trees.push([x, z]);
      }
    }
    const wetFrom = Math.max(north, water.north), wetTo = Math.min(south, water.south);
    if (wetFrom < wetTo) waterPlane(root, left, right, wetFrom, wetTo);
    const treeMeshes = forestTrees(root, trees, rand, true, (x, z, radius, height) => {
      colliders.push(this.physics.characterBody(x, z, radius, height));
    }, this.excludesVegetation);
    const cover = groundCover(root, bounds, dry, random(seed ^ 0x29a246), 0.91, this.excludesVegetation);
    setGroundCoverDensity(cover, this.density);
    this.root.add(root);
    root.updateWorldMatrix(true, true);
    for (const mesh of treeMeshes) this.cameraObstacles.add(mesh);
    return { root, colliders, cover, trees: treeMeshes };
  }
}
