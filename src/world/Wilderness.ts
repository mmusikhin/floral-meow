import { Group, InstancedMesh, Mesh } from 'three';
import type { Object3D } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { water, worldBounds } from '../content/world';
import { clearsCedarPeak } from '../content/mountain';
import type { Point, Zone } from '../content/types';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { forestTrees, ground, groundCover, random, setGroundCoverDensity, waterPlane } from './Environment';
import type { GroundCoverBatch, VegetationExclusion } from './Environment';

const span = 32, physicsRadius = 2, sceneryRadius = 3;
const [originX, authoredRight, originZ, authoredSouth] = worldBounds;
const authoredColumns = (authoredRight - originX) / span;
const authoredRows = (authoredSouth - originZ) / span;
type Trunk = [x: number, z: number, radius: number, height: number];
type Chunk = {
  root: Group; bounds: Zone['bounds']; dry: Zone['ground']; trees: Group[]; trunks: Trunk[]; seed: number;
  colliders?: Collider[]; cover: GroundCoverBatch[];
};
type PendingChunk = { key: string; ix: number; iz: number; distance: number; solid: boolean };

export class Wilderness {
  private readonly chunks = new Map<string, Chunk>();
  private pending: PendingChunk[] = [];
  private distant: Chunk[] = [];
  private obsolete: string[] = [];
  private currentX = Infinity;
  private currentZ = Infinity;
  private density = 1;

  constructor(private readonly root: Group, private readonly physics: PhysicsWorld,
    private readonly cameraObstacles: Set<Object3D>, private readonly excludesVegetation: VegetationExclusion) {}

  get loaded() {
    let active = 0;
    for (const chunk of this.chunks.values()) if (chunk.colliders) active++;
    return active;
  }

  setDensity(density: number) {
    this.density = density;
    for (const chunk of this.chunks.values()) setGroundCoverDensity(chunk.cover, density);
  }

  around(x: number, z: number, immediate = true) {
    const column = Math.floor((x - originX) / span), row = Math.floor((z - originZ) / span);
    if (!Number.isSafeInteger(column) || !Number.isSafeInteger(row)
      || Math.max(Math.abs(column), Math.abs(row)) >= Number.MAX_SAFE_INTEGER - sceneryRadius) return;
    if (column !== this.currentX || row !== this.currentZ) this.queueAround(column, row);
    if (immediate) {
      while (this.pending.length || this.distant.length || this.obsolete.length) this.loadNext();
    }
  }

  private queueAround(column: number, row: number) {
    this.currentX = column; this.currentZ = row;
    const keep = new Set<string>();
    this.pending = [];
    this.distant = [];
    for (let iz = row - sceneryRadius; iz <= row + sceneryRadius; iz++) {
      for (let ix = column - sceneryRadius; ix <= column + sceneryRadius; ix++) {
        if (ix >= 0 && ix < authoredColumns && iz >= 0 && iz < authoredRows) continue;
        const key = ix + ':' + iz;
        keep.add(key);
        const chunk = this.chunks.get(key), dx = ix - column, dz = iz - row;
        const solid = Math.max(Math.abs(dx), Math.abs(dz)) <= physicsRadius;
        if (!chunk || solid && !chunk.colliders) this.pending.push({ key, ix, iz, distance: dx * dx + dz * dz, solid });
        if (chunk?.colliders && !solid) this.distant.push(chunk);
      }
    }
    this.pending.sort((a, b) => Number(b.solid) - Number(a.solid) || a.distance - b.distance);
    this.obsolete = [...this.chunks.keys()].filter(key => !keep.has(key));
  }

  loadNext() {
    const next = this.pending.shift();
    if (next) {
      let chunk = this.chunks.get(next.key);
      if (!chunk) {
        chunk = this.build(next.ix, next.iz);
        this.chunks.set(next.key, chunk);
      }
      if (next.solid) this.activate(chunk);
    }
    const distant = this.distant.pop();
    if (distant) this.deactivate(distant);
    const key = this.obsolete.pop();
    if (key === undefined) return;
    const chunk = this.chunks.get(key)!;
    this.deactivate(chunk);
    chunk.root.removeFromParent();
    chunk.root.traverse(object => {
      if (object instanceof InstancedMesh) object.dispose();
      else if (object instanceof Mesh) object.geometry.dispose();
    });
    this.chunks.delete(key);
  }

  private build(ix: number, iz: number): Chunk {
    const left = originX + ix * span, right = left + span;
    const north = originZ + iz * span, south = north + span;
    const root = new Group(), trunks: Trunk[] = [];
    const bounds = [left, right, north, south] as const;
    root.name = 'wilderness-' + ix + ':' + iz;
    const seed = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ 1967;
    const rand = random(seed);
    const dry = ([[north, Math.min(south, water.north)], [Math.max(north, water.south), south]] as const)
      .filter(([from, to]) => from < to);
    const trees: Point[] = [];
    for (const [from, to] of dry) {
      ground(root, { bounds }, from, to);
      const columns = 4, rows = Math.max(1, Math.round((to - from) / 9));
      for (let i = 0; i < columns * rows; i++) {
        if (rand() < 0.30) continue;
        const x = left + (i % columns + 0.24 + rand() * 0.52) * span / columns;
        const z = from + (Math.floor(i / columns) + 0.24 + rand() * 0.52) * (to - from) / rows;
        if (!clearsCedarPeak(x, z, 4.15)) continue;
        trees.push([x, z]);
      }
    }
    const wetFrom = Math.max(north, water.north), wetTo = Math.min(south, water.south);
    if (wetFrom < wetTo) waterPlane(root, left, right, wetFrom, wetTo);
    const treeMeshes = forestTrees(root, trees, rand, true, (...trunk) => trunks.push(trunk), this.excludesVegetation);
    this.root.add(root);
    root.updateWorldMatrix(true, true);
    return { root, bounds, dry, seed, trunks, trees: treeMeshes, cover: [] };
  }

  private activate(chunk: Chunk) {
    const [left] = chunk.bounds;
    const colliders = chunk.dry.map(([from, to]) =>
      this.physics.box(left + span / 2, -0.6, (from + to) / 2, span, 1.2, to - from, 'ground'));
    for (const trunk of chunk.trunks) colliders.push(this.physics.characterBody(...trunk));
    chunk.colliders = colliders;
    chunk.cover = groundCover(chunk.root, chunk.bounds, chunk.dry, random(chunk.seed ^ 0x29a246), 0.91, this.excludesVegetation);
    setGroundCoverDensity(chunk.cover, this.density);
    for (const mesh of chunk.trees) this.cameraObstacles.add(mesh);
  }

  private deactivate(chunk: Chunk) {
    if (!chunk.colliders) return;
    for (const collider of chunk.colliders) this.physics.remove(collider);
    chunk.colliders = undefined;
    for (const mesh of chunk.trees) this.cameraObstacles.delete(mesh);
    for (const { mesh } of chunk.cover) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    chunk.cover = [];
  }
}
