import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, MathUtils, Mesh, Scene, Vector3,
} from 'three';
import { Cave } from './Cave';
import { AnimalVisual } from './AnimalVisual';
import { caveMouth } from '../content/cave';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { cedarPeak } from './Mountain';
import { clearsCedarPeak } from '../content/mountain';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Object3D, PerspectiveCamera, WebGLRenderer } from 'three';
import { contains, glade, hungryPlants, mountain, river, water, worldBounds, zones } from '../content/world';
import type { Obstacle, Point } from '../content/types';
import type { Resources } from '../core/Resources';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';
import { flowerModel, joint, part } from './Models';
import { ground, horizonColor, riverSurface, scenery, setGroundCoverDensity, shadow, trail, updateWater, vegetation } from './Environment';
import type { GroundCoverBatch } from './Environment';
import { bake } from './Batch';
import { surfaces } from './Textures';
import { Wilderness } from './Wilderness';
import { shieldBlocks, swordReaches } from '../systems/Equipment';
import { Snapflower } from '../systems/Snapflower';
import { SnapflowerVisual } from './SnapflowerVisual';
import { steppingStone } from './SteppingStone';
import { stoneFootprintArea } from '../content/stoneShapes';

const daylight = { sky: 0xfff3df, bounce: 0xc4cdd1, ambient: 1.66, sun: 1.76, near: 25, far: 72 };
const wildflowerScale = 1.18;
const stoneSinkDuration = 1.5;
const stoneRiseDuration = 1.20;
const submergedDepth = 1.52;

type PlacedFlower = { id: string; root: Group; picked: number | null; elevation: number };
type SinkingStone = { model: Group; collider: Collider; height: number; level: number; previous: number; progress: number;
  submergence: number };
const riverStones = river.obstacles.filter(stone => stone.look === 'stone');
const sinksBySize = new Set(riverStones.map(stone => ({ id: stone.id, area: stoneFootprintArea(stone) }))
  .sort((a, b) => a.area - b.area).slice(0, 11).map(stone => stone.id));

export class World {
  readonly scene = new Scene();
  readonly cameraObstacles = new Set<Object3D>();
  private readonly root = new Group();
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
  private readonly sun = new DirectionalLight(0xffe9c9, daylight.sun);
  private inside = false;
  private open = false;
  private readonly wilderness: Wilderness;
  readonly plants = hungryPlants.map(seed => new Snapflower(seed));
  private readonly plantVisuals = this.plants.map((plant, i) => new SnapflowerVisual(plant, i));
  private readonly physicsLines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
  private effects = true;

  constructor(private readonly physics: PhysicsWorld, private readonly resources?: Resources) {
    this.scene.background = new Color(horizonColor);
    this.scene.fog = new Fog(horizonColor, daylight.near, daylight.far);
    this.wilderness = new Wilderness(this.root, physics, this.cameraObstacles);
    this.sun.position.set(-16, 29, 16);
    this.scene.add(this.ambient, this.sun, this.root);
    this.physicsLines.visible = false; this.physicsLines.frustumCulled = false;
    this.scene.add(this.physicsLines);
    scenery(this.root);
    for (const zone of zones) {
      const [left, right] = zone.bounds;
      for (const [north, south] of zone.ground) {
        ground(this.root, zone, north, south);
        this.physics.box((left + right) / 2, -0.6, (north + south) / 2, right - left, 1.2, south - north, 'ground');
      }
      const path = zone.paths.flatMap(points => trail(this.root, points));
      const trees = zone.trees.filter(([x, z]) => clearsCedarPeak(x, z));
      this.foliage.push(...vegetation(this.root, { ...zone, trees }, path, this.cameraObstacles, (x, z, radius, height) => {
        this.physics.characterBody(x, z, radius, height);
        this.root.add(shadow(x, z, 1.18, 0.86));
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
    this.peak = cedarPeak(this.root, this.physics);
    for (const obstacle of this.peak.cameraObstacles) this.cameraObstacles.add(obstacle);
    this.cavern = new Cave(this.physics, this.cameraObstacles);
    this.scene.add(this.cavern.root);
    bake(this.root);
    this.setStoneRipple = riverSurface(this.root, worldBounds[0], worldBounds[1]);
    for (const plant of this.plants) {
      this.physics.characterBody(...plant.at, 0.21, 0.96);
      this.plantHeads.push(this.physics.characterHead(plant.at[0], 1.35, plant.at[1], 0.48));
    }
    this.root.add(...this.plantVisuals.map(model => model.root));
    this.scene.updateMatrixWorld(true);
  }

  groundBelow(position: Vector3, body: Collider) {
    return contains(mountain.bounds, position.x, position.z) ? this.physics.surfaceHeight(position, body) : 0;
  }
  setCave(inside: boolean, open: boolean) {
    this.inside = inside; this.open = open;
    if (inside) this.wilderness.around(...caveMouth.at);
    this.showRegion(inside);
    this.peak.update(open, null);
  }
  private showRegion(inside: boolean) {
    this.root.visible = !inside; this.cavern.root.visible = inside;
    (this.scene.background as Color).setHex(inside ? 0x35404f : horizonColor);
    const fog = this.scene.fog as Fog;
    fog.color.setHex(inside ? 0x48546a : horizonColor);
    fog.near = inside ? 16 : daylight.near; fog.far = inside ? 52 : daylight.far;
    this.ambient.intensity = inside ? 1.43 : daylight.ambient;
    this.ambient.color.setHex(inside ? 0xe4e8fa : daylight.sky);
    this.ambient.groundColor.setHex(inside ? 0x8a93ac : daylight.bounce);
    this.sun.intensity = inside ? 0.68 : daylight.sun;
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
  swing(position: Vector3, feet: number, facing: number) {
    if (feet > 1.04) return;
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
  }

  updatePlants(dt: number, position: Vector3, halfHeight: number, vulnerable: boolean, shieldFacing?: number) {
    let caught = false;
    for (const [i, plant] of this.plants.entries()) {
      const bite = plant.step(dt, position.x, position.y - halfHeight, position.z, vulnerable && !caught);
      if (bite) {
        if (shieldFacing !== undefined && shieldBlocks(position.x, position.z, shieldFacing, plant.at)) plant.deflect();
        else caught = true;
      }
      this.syncPlantHead(plant, this.plantHeads[i]);
    }
    return caught;
  }

  private syncPlantHead(plant: Snapflower, collider: Collider) {
    // The moving lunge is handled by the bite sweep. The resting and folded plant still has a solid head.
    const { forward, height } = plant.pose;
    const solid = plant.phase !== 'bite' && (plant.phase !== 'recover' || forward < 0.40);
    if (collider.isEnabled() !== solid) collider.setEnabled(solid);
    if (!solid) return;
    const x = plant.at[0] + Math.sin(plant.facing) * forward;
    const z = plant.at[1] + Math.cos(plant.facing) * forward;
    const before = collider.translation();
    if (Math.abs(x - before.x) > 0.001 || Math.abs(height - before.y) > 0.001 || Math.abs(z - before.z) > 0.001) {
      collider.setTranslation({ x, y: height, z });
    }
  }

  private garden() {
    const [x, z] = glade.npcs[0].at;
    const garden = joint(this.root, 'pip-garden', x - 2.4, 0, z);
    const width = 4.4, depth = 1.6, height = 0.34, plank = 0.12;
    for (const [row, offset] of [3.0, 5.6].entries()) {
      const bed = joint(garden, 'raised-bed', 0, 0, offset);
      part(bed, 'box', 0x9f7b5e, 0, 0.14, 0, width, 0.28, depth, surfaces.path);
      for (const side of [-1, 1]) {
        part(bed, 'box', 0xc8a581, 0, height / 2, side * (depth - plank) / 2, width, height, plank, surfaces.wood);
        part(bed, 'box', 0xb8926e, side * (width - plank) / 2, height / 2, 0, plank, height, depth - 2 * plank, surfaces.wood);
      }
      this.physics.box(garden.position.x, height / 2, z + offset, width, height, depth);
      bake(bed);
      for (let i = 0; i < 10; i++) {
        const plant = flowerModel((i + row) % 3 ? 'blue' : 'yellow');
        plant.scale.setScalar(0.43 + (i % 3) * 0.065);
        plant.rotation.y = i * 1.4;
        plant.position.set(-1.68 + i % 5 * 0.83 + 0.045 * Math.sin(i * 3), 0.28, i < 5 ? -0.32 : 0.32);
        bed.add(plant);
      }
    }
    const can = joint(garden, 'watering-can', -2.63, 0, 3.3);
    can.scale.setScalar(1.55);
    part(can, 'cylinder', 0x87aeb0, 0, 0.126, 0, 0.137, 0.252, 0.137);
    part(can, 'cylinder', 0x517d84, 0, 0.249, 0, 0.104, 0.012, 0.104);
    part(can, 'ring', 0x70a2a8, 0, 0.277, 0, 0.101, 0.109, 0.101);
    part(can, 'cylinder', 0x6e9aa1, 0.166, 0.156, 0, 0.036, 0.194, 0.036).rotation.z = -1.03;
    part(can, 'cylinder', 0x9abcc0, 0.243, 0.21, 0, 0.058, 0.042, 0.058).rotation.z = -1.03;
    part(can, 'ring', 0x70a2a8, -0.138, 0.155, 0, 0.102, 0.091, 0.095);
    const canX = garden.position.x + can.position.x, canZ = z + can.position.z;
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
    part(marker, 'cylinder', 0x8d9681, 0, 0.021, 0, 0.74, 0.058, 0.74);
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
    this.cameraObstacles.add(model);
    this.mountModel(model, obstacle.model);
    if (obstacle.look === 'stone') {
      const stone = steppingStone(obstacle);
      const collider = this.physics.propBody(x, z, stone.vertices);
      model.add(stone.model);
      if (sinks) {
        this.sinkingStones.push({ model, collider, height: h, level: 0, previous: 0, progress: 0, submergence: 0 });
      }
      return;
    }
    if (obstacle.look === 'log' || obstacle.look === 'root') {
      const root = obstacle.look === 'root';
      const trunk = part(model, 'cylinder', root ? 0x9a785e : 0xad825d,
        0, h / 2, 0, h * 0.51, w, d * 0.5, surfaces.wood);
      trunk.rotation.z = Math.PI / 2;
      this.addPropCollider(x, z, trunk, obstacle.kind === 'trip');
      const end = part(model, 'cylinder', 0xcfab83, 0, h / 2, 0, h * 0.40, w + 0.012, d * 0.39, surfaces.endGrain);
      end.rotation.z = Math.PI / 2;
    } else {
      const rock = part(model, 'leaf', 0xb3afa0, 0, h * 0.42, 0, w * 0.59, h * 0.64, d * 0.59, surfaces.stone);
      rock.rotation.y = 0.38;
      this.addPropCollider(x, z, rock);
    }
    this.root.add(shadow(x, z, w * 0.62, d * 0.6));
  }

  private addPropCollider(x: number, z: number, mesh: Mesh, trip = false) {
    mesh.updateMatrix();
    const positions = mesh.geometry.getAttribute('position');
    const vertices = new Float32Array(positions.count * 3), vertex = new Vector3();
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrix).toArray(vertices, i * 3);
    }
    this.physics.propBody(x, z, vertices, trip);
  }

  inWater(position: Vector3, halfHeight: number) {
    return position.y - halfHeight < water.surface + 0.035 && position.z > water.north && position.z < water.south;
  }

  moveRiverStones(dt: number, position: Vector3, feet: number, grounded: boolean, drowning: boolean) {
    let carried = 0;
    const { x, z } = position;
    const drowningStone = drowning ? this.riddenStone : undefined;
    this.riddenStone = undefined;
    for (const stone of this.sinkingStones) {
      stone.previous = stone.level;
      const near = Math.abs(x - stone.model.position.x) < 1.55 && Math.abs(z - stone.model.position.z) < 1.55;
      const sinkingTogether = near && stone === drowningStone;
      const aboard = sinkingTogether || near && grounded && !drowning && this.physics.edgeFooting(stone.collider, x, feet, z);
      if (!aboard && stone.progress === 0 && stone.submergence === 0) continue;
      stone.progress = MathUtils.clamp(stone.progress + dt * (aboard ? 1 / stoneSinkDuration : -1 / stoneRiseDuration), 0, 1);
      stone.submergence = MathUtils.clamp(stone.submergence + dt * (sinkingTogether ? 1 / 0.48 : -1 / stoneRiseDuration), 0, 1);
      const depth = stone.height - water.surface - 0.024;
      stone.level = -depth * stone.progress ** 1.45 - 0.046 * MathUtils.smoothstep(stone.progress, 0.987, 1)
        - submergedDepth * stone.submergence;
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
    this.wilderness.setDensity(level.vegetation);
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
    updateWater(time, this.effects);
    if (this.inside) { this.cavern.update(time, cave); return; }
    if (collapse !== null) this.peak.update(this.open, collapse);
    this.plantVisuals.forEach(plant => plant.update(time));
    for (const animal of this.animals) animal.update(dt, time);
    this.flowers.forEach(({ root, picked, elevation }, i) => {
      if (!root.visible) return;
      root.rotation.y = Math.sin(time * 1.3 + i) * 0.17;
      if (picked !== null) {
        const progress = Math.min(1, (time - picked) / 0.29);
        root.position.y = elevation + progress * 0.45;
        root.scale.setScalar(wildflowerScale * Math.max(0.01, 1 - progress));
        if (progress === 1) root.visible = false;
      }
    });
    if (this.physicsLines.visible) {
      const { vertices, colors } = this.physics.world.debugRender();
      const vertexColors = new Float32Array(vertices.length);
      for (let i = 0; i < vertices.length / 3; i++) vertexColors.set(colors.subarray(i * 4, i * 4 + 3), i * 3);
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(vertices, 3));
      geometry.setAttribute('color', new BufferAttribute(vertexColors, 3));
      this.physicsLines.geometry.dispose(); this.physicsLines.geometry = geometry;
    }
  }
  zoneName(x: number, z: number) {
    if (contains(mountain.bounds, x, z)) return mountain.name;
    if (contains(glade.bounds, x, z)) return glade.name;
    return contains(worldBounds, x, z) ? river.name : 'Willow Wilds';
  }
}

export function distance(x: number, z: number, point: Point) { return Math.hypot(x - point[0], z - point[1]); }
