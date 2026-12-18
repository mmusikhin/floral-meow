import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Fog, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, MathUtils, Mesh, PlaneGeometry, Scene, Vector3,
} from 'three';
import { Cave } from './Cave';
import { RegionGroup } from './RegionGroup';
import { AnimalVisual } from './AnimalVisual';
import { caveMouth } from '../content/cave';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { cedarPeak } from './Mountain';
import { clearsCedarPeak } from '../content/mountain';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Object3D, PerspectiveCamera, WebGLRenderer } from 'three';
import { contains, glade, hungryPlants, mountain, pipGarden, river, sinkingStoneCount, water, worldBounds, zones } from '../content/world';
import type { Obstacle, Point } from '../content/types';
import type { Resources } from '../core/Resources';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';
import { flowerModel, joint, paint, part } from './Models';
import { ground, horizonColor, riverSurface, scenery, setGroundCoverDensity, shadow, trail, updateEnvironment, valleyHaze, vegetation } from './Environment';
import type { GroundCoverBatch, VegetationExclusion } from './Environment';
import { bake } from './Batch';
import { surfaces } from './Textures';
import { Wilderness } from './Wilderness';
import { shieldBlocks, shieldReach, swordReaches } from '../systems/Equipment';
import { Snapflower } from '../systems/Snapflower';
import { SnapflowerVisual } from './SnapflowerVisual';
import { steppingStone, trailRock } from './SteppingStone';
import { stoneFootprintArea } from '../content/stoneShapes';
import { transformedVertices } from './SurfaceGeometry';

const daylight = { sky: 0xe7f3ff, bounce: 0xb4c6d3, ambient: 1.53, sun: 2.08, near: 32, far: 82 };
const wildflowerScale = 1.18;
const markerRadius = 0.74;
const stoneSinkDuration = 1;
const stoneRiseDuration = 1.20;
const stoneSinkCurve = 1.45;

type PlacedFlower = { id: string; root: Group; picked: number | null; elevation: number };
type SinkingStone = { model: Group; collider: Collider; depthToWater: number; height: number; level: number; previous: number; progress: number };
const riverStones = river.obstacles.filter(stone => stone.look === 'stone');
const sinksBySize = new Set(riverStones.map(stone => ({ id: stone.id, area: stoneFootprintArea(stone) }))
  .sort((a, b) => a.area - b.area).slice(0, sinkingStoneCount).map(stone => stone.id));

export class World {
  readonly scene = new Scene();
  private readonly outdoorObstacles = new Set<Object3D>();
  private readonly caveObstacles = new Set<Object3D>();
  get cameraObstacles(): ReadonlySet<Object3D> { return this.inside ? this.caveObstacles : this.outdoorObstacles; }
  private readonly root = new RegionGroup();
  private readonly foliage: GroundCoverBatch[] = [];
  private readonly flowers: PlacedFlower[] = [];
  private readonly animals: AnimalVisual[] = [];
  private readonly sinkingStones: SinkingStone[] = [];
  private readonly setStoneRipple: ReturnType<typeof riverSurface>;
  private riddenStone?: SinkingStone;
  private readonly plantHeads: Collider[] = [];
  private readonly cavern: Cave;
  private readonly peak: ReturnType<typeof cedarPeak>;
  private readonly ambient = new HemisphereLight(daylight.sky, daylight.bounce, daylight.ambient);
  private readonly sun = new DirectionalLight(0xffe5bd, daylight.sun);
  private inside = false;
  private open = false;
  private readonly wilderness: Wilderness;
  readonly plants = hungryPlants.map(seed => new Snapflower(seed));
  private readonly plantVisuals = this.plants.map((plant, i) => new SnapflowerVisual(plant, i));
  private readonly physicsLines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
  private effects = true;

  constructor(private readonly physics: PhysicsWorld, private readonly resources?: Resources) {
    this.scene.background = new Color(horizonColor);
    this.scene.fog = new Fog(valleyHaze, daylight.near, daylight.far);
    this.sun.position.set(-20, 32, 16);
    this.scene.add(this.ambient, this.sun, this.root);
    this.physicsLines.visible = false; this.physicsLines.frustumCulled = false;
    this.scene.add(this.physicsLines);
    scenery(this.root);
    const paths = zones.flatMap(zone => zone.paths.map(points => trail(this.root, points)));
    const clearings = zones.flatMap(zone => [
      ...zone.flowers.map(({ at, elevation = 0 }) => ({ at, elevation, radius: 0.56 })),
      ...zone.checkpoints.filter(checkpoint => checkpoint.radius > 0).map(({ at, elevation = 0 }) => ({ at, elevation, radius: markerRadius })),
    ]);
    clearings.push(...hungryPlants.map(({ at }) => ({ at, elevation: 0, radius: 0.98 })));
    clearings.push({ at: pipGarden.wateringCan, elevation: 0, radius: 0.42 });
    const [west, east, north, south] = worldBounds;
    const excludesVegetation: VegetationExclusion = (x, z, footprint, elevation = 0) => {
      const reach = footprint + 0.035;
      const buffer = reach + 1;
      if (x < west - buffer || x > east + buffer || z < north - buffer || z > south + buffer) return false;
      if (clearings.some(spot => Math.abs(spot.elevation - elevation) < 0.15
        && (x - spot.at[0]) ** 2 + (z - spot.at[1]) ** 2 <= (spot.radius + reach) ** 2)) return true;
      if (elevation !== 0) return false;
      if (paths.some(path => path(x, z, footprint))) return true;
      return pipGarden.beds.some(([bx, bz]) => {
        const dx = Math.max(0, Math.abs(x - bx) - pipGarden.width / 2);
        const dz = Math.max(0, Math.abs(z - bz) - pipGarden.depth / 2);
        return dx * dx + dz * dz <= reach * reach;
      });
    };
    this.wilderness = new Wilderness(this.root, physics, this.outdoorObstacles, excludesVegetation);
    for (const zone of zones) {
      const [left, right] = zone.bounds;
      for (const [north, south] of zone.ground) {
        ground(this.root, zone, north, south);
        this.physics.box((left + right) / 2, -0.6, (north + south) / 2, right - left, 1.2, south - north, 'ground');
      }
      const trees = zone.trees.filter(([x, z]) => clearsCedarPeak(x, z));
      this.foliage.push(...vegetation(this.root, { ...zone, trees }, excludesVegetation, this.outdoorObstacles, (x, z, radius, height) => {
        this.physics.characterBody(x, z, radius, height);
      }));
      for (const obstacle of zone.obstacles) this.obstacle(obstacle, sinksBySize.has(obstacle.id));
      for (const point of zone.checkpoints) if (point.radius > 0) this.restPoint(point.at, point.elevation);
      for (const npc of zone.npcs) {
        this.physics.characterBody(...npc.at, 0.33, 0.90);
        this.physics.characterHead(npc.at[0], 1.04, npc.at[1], npc.animal === 'fox' ? 0.44 : 0.42);
        const animal = new AnimalVisual(npc);
        this.root.add(animal.root, shadow(npc.at[0], npc.at[1], 0.61, 0.45));
        this.animals.push(animal);
        this.mountModel(animal.pose, npc.model);
      }
      for (const flower of zone.flowers) {
        const root = flowerModel(flower.kind);
        root.position.set(flower.at[0], flower.elevation ?? 0, flower.at[1]);
        root.scale.setScalar(wildflowerScale);
        this.root.add(root);
        this.flowers.push({ id: flower.id, root, picked: null, elevation: flower.elevation ?? 0 });
        this.mountModel(root, flower.model);
      }
    }

    this.garden();
    this.peak = cedarPeak(this.root, this.physics, excludesVegetation);
    for (const obstacle of this.peak.cameraObstacles) this.outdoorObstacles.add(obstacle);
    this.cavern = physics.buildCave(() => new Cave(physics, this.caveObstacles));
    this.scene.add(this.cavern.root);
    bake(this.root);
    this.setStoneRipple = riverSurface(this.root, worldBounds[0], worldBounds[1]);
    for (const plant of this.plants) {
      this.physics.characterBody(...plant.at, 0.21, 0.96);
      this.plantHeads.push(this.physics.characterHead(plant.at[0], plant.pose.height, plant.at[1], 0.48));
    }
    this.root.add(...this.plantVisuals.map(model => model.root));
    // Prime both sets of camera obstacles before the first camera sweep.
    this.scene.updateMatrixWorld(true);
    this.cavern.root.visible = false;
  }

  groundBelow(position: Vector3, body: Collider) {
    return contains(mountain.bounds, position.x, position.z) ? this.physics.surfaceHeight(position, body) : 0;
  }

  footstepSurface(position: Vector3, height: number, body: Collider) {
    return this.inside ? 'stone' : this.physics.footstepSurface(position.x, position.y - height, position.z, body);
  }
  setCave(inside: boolean, open: boolean) {
    this.physics.setRegion(inside);
    this.inside = inside; this.open = open;
    if (inside) this.wilderness.around(...caveMouth.at);
    this.showRegion(inside);
    this.peak.update(open, null);
  }
  private showRegion(inside: boolean) {
    this.root.visible = !inside; this.cavern.root.visible = inside;
    (this.scene.background as Color).setHex(inside ? 0x222936 : horizonColor);
    const fog = this.scene.fog as Fog;
    fog.color.setHex(inside ? 0x33394c : valleyHaze);
    fog.near = inside ? 8 : daylight.near; fog.far = inside ? 49 : daylight.far;
    this.ambient.intensity = inside ? 1.45 : daylight.ambient;
    this.ambient.color.setHex(inside ? 0xd4e7ef : daylight.sky);
    this.ambient.groundColor.setHex(inside ? 0x8795a7 : daylight.bounce);
    this.sun.intensity = inside ? 0.55 : daylight.sun;
    this.sun.color.setHex(inside ? 0xffdebc : 0xffe5bd);
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera) {
    if (this.inside && this.cavern.portal.visibleFrom(camera)) {
      this.showRegion(false);
      try { this.cavern.portal.render(renderer, this.scene, camera); }
      finally { this.showRegion(true); }
    }
    renderer.render(this.scene, camera);
  }

  streamAt(x: number, z: number, immediate = true) { if (!this.inside) this.wilderness.around(x, z, immediate); }
  loadNextChunk() { if (!this.inside) this.wilderness.loadNext(); }
  get loadedChunks() { return this.wilderness.loaded; }
  resetPlants() {
    this.plants.forEach((plant, i) => {
      plant.reset();
      this.syncPlantHead(plant, this.plantHeads[i]);
    });
  }
  reset() {
    this.resetPlants();
    for (const animal of this.animals) animal.reset();
    this.riddenStone = undefined;
    for (const stone of this.sinkingStones) {
      stone.level = stone.previous = stone.progress = 0;
      stone.collider.setTranslation({ x: stone.model.position.x, y: 0, z: stone.model.position.z });
    }
    this.renderRiverStones(0);
  }
  swing(position: Vector3, feet: number, facing: number, player?: Collider) {
    const contact = player && this.physics.bladeContact(position, feet, facing, player);
    if (this.inside || feet > 1.04) return !!contact;
    const { x, z } = position;
    let nearest = Infinity;
    let strike: (() => void) | undefined;
    const consider = (point: Point, hit: () => void) => {
      const range = distance(x, z, point);
      if (range >= nearest || !swordReaches(x, z, facing, point)) return;
      nearest = range; strike = hit;
    };
    for (const animal of this.animals) consider(animal.npc.at, () => animal.hit(x, z));
    for (const plant of this.plants) {
      if (plant.phase === 'stunned') continue;
      consider(plant.at, () => plant.stun());
      const reach = plant.pose.forward;
      if (reach > 0.25) {
        consider([plant.at[0] + Math.sin(plant.facing) * reach, plant.at[1] + Math.cos(plant.facing) * reach], () => plant.stun());
      }
    }
    strike?.();
    return strike !== undefined || !!contact;
  }

  updatePlants(dt: number, position: Vector3, halfHeight: number, vulnerable: boolean, shieldFacing?: number,
    sound?: (kind: 'warning' | 'lunge' | 'snap' | 'shield', at: Point) => void) {
    let caught = false;
    for (let i = 0; i < this.plants.length; i++) {
      const plant = this.plants[i];
      const phase = plant.phase;
      const guard = phase === 'bite' && shieldFacing !== undefined && shieldBlocks(position.x, position.z, shieldFacing, plant.at)
        ? shieldReach(shieldFacing, plant.facing) : undefined;
      const bite = plant.step(dt, position.x, position.y - halfHeight, position.z, vulnerable && !caught, guard);
      if (phase === 'idle' && plant.phase === 'idle') continue;
      if (phase !== plant.phase) {
        if (plant.phase === 'windup') sound?.('warning', plant.at);
        if (plant.phase === 'bite') sound?.('lunge', plant.at);
        if (phase === 'bite' && !bite) sound?.(plant.deflected ? 'shield' : 'snap', plant.at);
      }
      caught ||= bite;
      this.syncPlantHead(plant, this.plantHeads[i]);
    }
    return caught;
  }

  private syncPlantHead(plant: Snapflower, collider: Collider) {
    // The sweep decides the bite. The head collider blocks walking into the visible plant.
    const { forward, height } = plant.pose;
    const x = plant.at[0] + Math.sin(plant.facing) * forward;
    const z = plant.at[1] + Math.cos(plant.facing) * forward;
    const before = collider.translation();
    if (Math.abs(x - before.x) > 0.001 || Math.abs(height - before.y) > 0.001 || Math.abs(z - before.z) > 0.001) {
      collider.setTranslation({ x, y: height, z });
    }
  }

  private garden() {
    const garden = joint(this.root, 'pip-garden');
    const { width, depth } = pipGarden;
    const height = 0.34, plank = 0.12, soilHeight = 0.28;
    const soilGeometry = new PlaneGeometry(width - 2 * plank, depth - 2 * plank).rotateX(-Math.PI / 2);
    const soilMaterial = paint(0x9f7b5e, surfaces.path);
    for (const [row, [x, z]] of pipGarden.beds.entries()) {
      const bed = joint(garden, 'raised-bed', x, 0, z);
      const soil = new Mesh(soilGeometry, soilMaterial);
      soil.name = 'bed-soil';
      soil.position.y = soilHeight;
      bed.add(soil);
      for (const side of [-1, 1]) {
        part(bed, 'box', 0xc8a581, 0, height / 2, side * (depth - plank) / 2, width, height, plank, surfaces.wood);
        part(bed, 'box', 0xb8926e, side * (width - plank) / 2, height / 2, 0, plank, height, depth - 2 * plank, surfaces.wood);
      }
      this.physics.box(x, height / 2, z, width, height, depth);
      bake(bed);
      for (let i = 0; i < 10; i++) {
        const plant = flowerModel((i + row) % 3 ? 'blue' : 'yellow');
        plant.scale.setScalar(0.43 + (i % 3) * 0.065);
        plant.rotation.y = i * 1.4;
        plant.position.set(-1.68 + i % 5 * 0.83 + 0.045 * Math.sin(i * 3), soilHeight, i < 5 ? -0.32 : 0.32);
        bed.add(plant);
      }
    }
    const [canX, canZ] = pipGarden.wateringCan;
    const can = joint(garden, 'watering-can', canX, 0, canZ);
    can.scale.setScalar(1.55);
    part(can, 'cylinder', 0x87aeb0, 0, 0.126, 0, 0.137, 0.252, 0.137);
    part(can, 'cylinder', 0x517d84, 0, 0.249, 0, 0.104, 0.012, 0.104);
    part(can, 'ring', 0x70a2a8, 0, 0.277, 0, 0.101, 0.109, 0.101);
    part(can, 'cylinder', 0x6e9aa1, 0.166, 0.156, 0, 0.036, 0.194, 0.036).rotation.z = -1.03;
    part(can, 'cylinder', 0x9abcc0, 0.243, 0.21, 0, 0.058, 0.042, 0.058).rotation.z = -1.03;
    part(can, 'ring', 0x70a2a8, -0.138, 0.155, 0, 0.102, 0.091, 0.095);
    this.physics.characterBody(canX, canZ, 0.22, 0.54);
    this.physics.box(canX + 0.29, 0.28, canZ, 0.35, 0.23, 0.15, 'barrier');
    bake(can);
  }
  private mountModel(root: Group, path?: string) {
    if (!path || !this.resources) return;
    void this.resources.model(path, () => root).then(model => {
      if (model !== root) { root.clear(); root.add(model); }
    });
  }
  private restPoint([x, z]: Point, elevation = 0) {
    const marker = joint(this.root, 'resting-spot', x, elevation, z);
    part(marker, 'cylinder', 0x8d9681, 0, 0.021, 0, markerRadius, 0.058, markerRadius);
    part(marker, 'cylinder', 0xbac3a7, 0, 0.053, 0, 0.63, 0.02, 0.63);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      part(marker, 'leaf', 0xf9e1a7, Math.cos(a) * 0.13, 0.068, Math.sin(a) * 0.13, 0.088, 0.014, 0.088);
    }
    part(marker, 'leaf', 0xd99854, 0, 0.074, 0, 0.069, 0.015, 0.069);
    bake(marker);
  }
  private obstacle(obstacle: Obstacle, sinks: boolean) {
    const [x, z] = obstacle.at, [w, h, d] = obstacle.size;
    const model = joint(this.root, obstacle.id, x, 0, z);
    this.outdoorObstacles.add(model);
    this.mountModel(model, obstacle.model);
    if (obstacle.look === 'stone') {
      const stone = steppingStone(obstacle);
      const collider = this.physics.propBody(x, z, stone.vertices);
      model.add(stone.model);
      if (sinks) {
        this.sinkingStones.push({ model, collider, depthToWater: h - water.surface + 0.001, height: h, level: 0, previous: 0, progress: 0 });
      }
      return;
    }
    if (obstacle.kind === 'trip') {
      const rock = trailRock(obstacle);
      model.add(rock.model);
      this.physics.propBody(x, z, rock.vertices, true);
    } else if (obstacle.look === 'log') {
      const trunk = part(model, 'cylinder', 0x896046,
        0, h / 2, 0, h * 0.51, w, d * 0.5, surfaces.bark);
      trunk.rotation.z = Math.PI / 2;
      this.addPropCollider(x, z, trunk, 'wood');
      this.fallenTree(model, trunk, w, h, d);
    } else {
      const rock = part(model, 'leaf', 0xb5ab9a, 0, h * 0.42, 0, w * 0.59, h * 0.64, d * 0.59, surfaces.stone);
      rock.rotation.y = 0.38;
      this.addPropCollider(x, z, rock);
    }
    this.root.add(shadow(x, z, w * 0.62, d * 0.6));
  }

  private fallenTree(model: Group, trunk: Mesh, w: number, h: number, d: number) {
    // Keep the smooth jump collider. Only the painted bark follows the twisted grain.
    const bark = new CylinderGeometry(.91, 1.04, 1, 18, 5);
    const pos = bark.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const r = 1 + .058 * Math.cos(a * 8 + y) + .038 * Math.sin(a * 3 - y * 4);
      pos.setXYZ(i, x * r, y, z * r + .11 * Math.cos(y * Math.PI));
    }
    bark.computeVertexNormals();
    trunk.geometry = bark;
    const side = w > 2 ? 1 : -1;
    for (const sign of [-1, 1]) {
      const end = new Mesh(new CircleGeometry(sign > 0 ? .72 : .83, 16), paint(0xedbc83, surfaces.endGrain));
      end.position.y = sign * (.5 + .003 / w);
      end.rotation.x = -sign * Math.PI / 2;
      trunk.add(end);
      const twig = joint(model, 'Snag', sign * w * .26, h * .69, side * sign * d * .26);
      twig.rotation.set(sign * side * .85, 0, -.54);
      const branch = part(twig, 'cylinder', 0x815438, 0,.103,0, .081,.21,.081, surfaces.bark);
      branch.geometry = new CylinderGeometry(.65, 1.42, 1, 8);
      part(twig, 'cylinder', 0xe7b57b, 0,.21,0, .042,.01,.042, surfaces.endGrain);
    }
    for (let i = 0; i < 7; i++) {
      const t = (i - 3) / 10;
      const angle = side * (.5 + .55 * Math.sin(i * 1.15));
      part(model, 'leaf', [0x788b3c, 0x94a64c, 0x677f42][i % 3],
        w * t, h * (.46 + .46 * Math.cos(angle)), d * .48 * Math.sin(angle), w * .098, .069, .13).rotation.x = angle;
    }
    for (let i = 0; i < 3; i++) {
      const x = side * (.1 + i * .105), y = h * (.52 + i * .08);
      const r = [.09, .12, .072][i];
      part(model, 'leaf', 0xf6d095, x, y, d * .49, r, .027, r);
      part(model, 'leaf', 0xcf6a2f, x, y + .02, d * .49, r * .93, .035, r * .93);
    }
    bake(model, true);
  }

  private addPropCollider(x: number, z: number, mesh: Mesh, surface: 'wood' | 'stone' = 'stone') {
    mesh.updateMatrix();
    this.physics.propBody(x, z, transformedVertices(mesh.geometry, mesh.matrix), false, surface);
  }

  inWater(position: Vector3, halfHeight: number) {
    if (position.z <= water.north || position.z >= water.south) return false;
    if (this.riddenStone) return this.riddenStone.progress >= 1 - 1e-7;
    return position.y - halfHeight < water.surface + 0.035;
  }

  get onSinkingStone() { return this.riddenStone !== undefined; }

  moveRiverStones(dt: number, support: Collider | undefined, drowning: boolean) {
    if (this.inside) return 0;
    let carried = 0;
    const drowningStone = drowning ? this.riddenStone : undefined;
    this.riddenStone = undefined;
    for (const stone of this.sinkingStones) {
      stone.previous = stone.level;
      const aboard = stone === drowningStone || support === stone.collider;
      if (!aboard && stone.progress === 0) continue;
      stone.progress = Math.max(0, stone.progress + dt * (aboard ? 1 / stoneSinkDuration : -1 / stoneRiseDuration));
      // Below the surface, continue at the speed at which the top entered the water.
      const depth = stone.progress <= 1 ? stone.progress ** stoneSinkCurve : 1 + stoneSinkCurve * (stone.progress - 1);
      stone.level = -stone.depthToWater * depth;
      // The controller has finished its sweep. Move the collider and its rider before the physics step.
      stone.collider.setTranslation({ x: stone.model.position.x, y: stone.level, z: stone.model.position.z });
      if (aboard) {
        carried = stone.level - stone.previous;
        this.riddenStone = stone;
      }
    }
    return carried;
  }

  renderRiverStones(alpha: number) {
    for (const stone of this.sinkingStones) {
      stone.model.position.y = MathUtils.lerp(stone.previous, stone.level, alpha);
      const heightOverWater = stone.height + stone.model.position.y - water.surface;
      this.setStoneRipple(stone.model.name, MathUtils.smoothstep(heightOverWater, 0, 0.12));
    }
  }

  setQuality(quality: Quality) {
    const level = profiles[quality];
    setGroundCoverDensity(this.foliage, level.vegetation);
    for (const batch of this.foliage) if (batch.effectsOnly) batch.mesh.visible = level.effects;
    this.wilderness.setDensity(level.vegetation);
    this.cavern.setEffects(level.effects);
    this.effects = level.effects;
  }
  applyCollected(collected: string[]) {
    for (const item of this.flowers) {
      item.root.visible = !collected.includes(item.id);
      item.picked = null; item.root.scale.setScalar(wildflowerScale); item.root.position.y = item.elevation;
    }
  }
  pick(id: string, time: number) {
    const flower = this.flowers.find(item => item.id === id);
    if (flower) flower.picked = time;
  }
  setDebug(visible: boolean) { this.physicsLines.visible = visible; }

  update(dt: number, time: number, collapse: number | null = null, cave?: CaveChallenge) {
    updateEnvironment(time, this.effects);
    if (this.physicsLines.visible) this.updatePhysicsLines();
    if (this.inside) { this.cavern.update(time, cave); return; }
    if (collapse !== null) this.peak.update(this.open, collapse);
    this.plantVisuals.forEach(plant => plant.update(time));
    for (const animal of this.animals) animal.update(dt, time);
    for (const { root, picked, elevation } of this.flowers) {
      if (!root.visible || picked === null) continue;
      const progress = Math.min(1, (time - picked) / 0.29);
      root.position.y = elevation + progress * 0.45;
      root.scale.setScalar(wildflowerScale * Math.max(0.01, 1 - progress));
      if (progress === 1) root.visible = false;
    }
  }
  private updatePhysicsLines() {
    const { vertices, colors } = this.physics.world.debugRender();
    const vertexColors = new Float32Array(vertices.length);
    for (let i = 0; i < vertices.length / 3; i++) vertexColors.set(colors.subarray(i * 4, i * 4 + 3), i * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new BufferAttribute(vertexColors, 3));
    this.physicsLines.geometry.dispose(); this.physicsLines.geometry = geometry;
  }
  zoneName(x: number, z: number) {
    if (contains(mountain.bounds, x, z)) return mountain.name;
    if (contains(glade.bounds, x, z)) return glade.name;
    return contains(worldBounds, x, z) ? river.name : 'Willow Wilds';
  }
}

export function distance(x: number, z: number, point: Point) { return Math.hypot(x - point[0], z - point[1]); }
