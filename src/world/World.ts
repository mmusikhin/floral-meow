import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, MathUtils, Mesh, Scene,
} from 'three';
import { Cave } from './Cave';
import { caveMouth } from '../content/cave';
import type { CaveChallenge } from '../systems/CaveChallenge';
import { cedarPeak } from './Mountain';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Object3D, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { contains, glade, hungryPlants, mountain, river, water, worldBounds, zones } from '../content/world';
import type { Obstacle, Point } from '../content/types';
import type { Resources } from '../core/Resources';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';
import { animalModel, flowerModel, joint, part } from './Models';
import { ground, riverSurface, scenery, setGroundCoverDensity, shadow, trail, vegetation } from './Environment';
import type { GroundCoverBatch } from './Environment';
import { bake } from './Batch';
import { surfaces } from './Textures';
import { Wilderness } from './Wilderness';
import { shieldBlocks, swordReaches } from '../systems/Equipment';
import { Snapflower } from '../systems/Snapflower';
import { SnapflowerVisual } from './SnapflowerVisual';
import { steppingStone } from './SteppingStone';

type Animal = ReturnType<typeof animalModel> & { at: Point; flinch: number };
const flinchDuration = 0.36;
type PlacedFlower = { id: string; root: Group; picked: number | null; elevation: number };
export class World {
  readonly scene = new Scene();
  readonly cameraObstacles = new Set<Object3D>();
  private readonly root = new Group();
  private readonly foliage: GroundCoverBatch[] = [];
  private readonly flowers: PlacedFlower[] = [];
  private readonly animals: Animal[] = [];
  private readonly stream: Group;
  private readonly cavern: Cave;
  private readonly peak: ReturnType<typeof cedarPeak>;
  private readonly ambient = new HemisphereLight(0xfff2df, 0xb9b4a5, 2.12);
  private readonly sun = new DirectionalLight(0xffe4c0, 2.03);
  private inside = false;
  private open = false;
  private readonly wilderness: Wilderness;
  readonly plants = hungryPlants.map(seed => new Snapflower(seed));
  private readonly plantVisuals = this.plants.map((plant, i) => new SnapflowerVisual(plant, i));
  private readonly physicsLines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
  private effects = true;

  constructor(private readonly physics: PhysicsWorld, private readonly resources?: Resources) {
    this.scene.background = new Color(0xc9e1df);
    this.scene.fog = new Fog(0xc9e1df, 22, 53);
    this.wilderness = new Wilderness(this.root, physics, this.cameraObstacles);
    this.sun.position.set(-9, 16, 9);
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
      this.foliage.push(...vegetation(this.root, zone, path, this.cameraObstacles));
      for (const [x, z] of zone.trees) {
        this.physics.box(x, 1.03, z, 0.61, 2.06, 0.61);
        this.root.add(shadow(x, z, 1.02, 0.74));
      }
      for (const obstacle of zone.obstacles) this.obstacle(obstacle);
      for (const point of zone.checkpoints) if (point.radius > 0) this.restPoint(point.at, point.elevation);
      for (const npc of zone.npcs) {
        this.physics.characterBody(...npc.at, 0.34, 1.22);
        const model = animalModel(npc.animal);
        model.root.position.set(npc.at[0], 0.027, npc.at[1]);
        model.root.rotation.y = npc.angle;
        this.root.add(model.root, shadow(npc.at[0], npc.at[1], 0.61, 0.45));
        this.animals.push({ ...model, at: npc.at, flinch: 0 });
        this.mountModel(model.root, npc.model);
      }
      for (const flower of zone.flowers) {
        const root = flowerModel(flower.kind);
        root.position.set(flower.at[0], flower.elevation ?? 0, flower.at[1]);
        this.root.add(root);
        this.flowers.push({ id: flower.id, root, picked: null, elevation: flower.elevation ?? 0 });
        this.mountModel(root, flower.model);
      }
    }

    this.garden();
    this.peak = cedarPeak(this.root, this.physics);
    this.cameraObstacles.add(this.peak.group);
    this.cavern = new Cave(this.physics, this.cameraObstacles);
    this.scene.add(this.cavern.root);
    bake(this.root);
    this.stream = riverSurface(this.root, worldBounds[0], worldBounds[1]);
    for (const plant of this.plants) this.physics.characterBody(...plant.at, 0.21, 1.14);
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
    (this.scene.background as Color).setHex(inside ? 0x303b45 : 0xc9e1df);
    const fog = this.scene.fog as Fog;
    fog.color.setHex(inside ? 0x424c59 : 0xc9e1df);
    fog.near = inside ? 18 : 22; fog.far = inside ? 52 : 53;
    this.ambient.intensity = inside ? 1.55 : 2.12;
    this.ambient.color.setHex(inside ? 0xe0e7f3 : 0xfff2df);
    this.ambient.groundColor.setHex(inside ? 0x788899 : 0xb9b4a5);
    this.sun.intensity = inside ? 0.79 : 2.03;
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera) {
    if (this.inside && this.cavern.portal.visibleFrom(camera)) {
      this.showRegion(false);
      try { this.cavern.portal.render(renderer, this.scene, camera); }
      finally { this.showRegion(true); }
    }
    renderer.render(this.scene, camera);
  }

  streamAt(x: number, z: number) { if (!this.inside) this.wilderness.around(x, z); }
  get loadedChunks() { return this.wilderness.loaded; }
  resetPlants() { this.plants.forEach(plant => plant.reset()); }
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
    for (const animal of this.animals) consider(animal.at, () => { animal.flinch = flinchDuration; });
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
    for (const plant of this.plants) {
      if (!plant.step(dt, position.x, position.y - halfHeight, position.z, vulnerable && !caught)) continue;
      if (shieldFacing !== undefined && shieldBlocks(position.x, position.z, shieldFacing, plant.at)) plant.deflect();
      else caught = true;
    }
    return caught;
  }

  private garden() {
    const [x, z] = glade.npcs[0].at;
    const garden = joint(this.root, 'pip-garden', x - 2.4, 0, z);
    const width = 4.4, depth = 1.6, height = 0.34, plank = 0.12;
    for (const [row, offset] of [3.0, 5.6].entries()) {
      const bed = joint(garden, 'raised-bed', 0, 0, offset);
      part(bed, 'box', 0x896345, 0, 0.14, 0, width, 0.28, depth, surfaces.path);
      for (const side of [-1, 1]) {
        part(bed, 'box', 0xbb966f, 0, height / 2, side * (depth - plank) / 2, width, height, plank, surfaces.wood);
        part(bed, 'box', 0xa7815a, side * (width - plank) / 2, height / 2, 0, plank, height, depth - 2 * plank, surfaces.wood);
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
    part(can, 'cylinder', 0x9fafa2, 0, 0.126, 0, 0.137, 0.252, 0.137);
    part(can, 'cylinder', 0x548674, 0, 0.249, 0, 0.104, 0.012, 0.104);
    part(can, 'ring', 0x7b9f8b, 0, 0.277, 0, 0.101, 0.109, 0.101);
    part(can, 'cylinder', 0x759e8e, 0.166, 0.156, 0, 0.036, 0.194, 0.036).rotation.z = -1.03;
    part(can, 'cylinder', 0x9db6a6, 0.243, 0.21, 0, 0.058, 0.042, 0.058).rotation.z = -1.03;
    part(can, 'ring', 0x7b9f8b, -0.138, 0.155, 0, 0.102, 0.091, 0.095);
    const canX = garden.position.x + can.position.x, canZ = z + can.position.z;
    this.physics.characterBody(canX, canZ, 0.22, 0.54);
    this.physics.box(canX + 0.29, 0.28, canZ, 0.35, 0.23, 0.15);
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
  private obstacle(obstacle: Obstacle) {
    const [x, z] = obstacle.at, [w, h, d] = obstacle.size;
    const model = joint(this.root, obstacle.id, x, 0, z);
    this.cameraObstacles.add(model);
    this.mountModel(model, obstacle.model);
    if (obstacle.look === 'stone') {
      const stone = steppingStone(obstacle);
      this.physics.stoneBody(x, z, stone.vertices);
      model.add(stone.model);
      return;
    }
    this.physics.box(x, h / 2, z, w, h, d, obstacle.kind === 'trip' ? 'trip' : 'solid');
    if (obstacle.look === 'log' || obstacle.look === 'root') {
      part(model, 'cylinder', 0xa77a52, 0, h / 2, 0, h * 0.51, w, d * 0.5, surfaces.wood).rotation.z = Math.PI / 2;
      part(model, 'cylinder', 0xc79560, w * 0.465, h / 2, 0, h * 0.36, 0.027, d * 0.38).rotation.z = Math.PI / 2;
    } else part(model, 'leaf', 0xa6ad9e, 0, h * 0.42, 0, w * 0.59, h * 0.64, d * 0.59, surfaces.stone).rotation.y = 0.38;
    this.root.add(shadow(x, z, w * 0.62, d * 0.6));
  }

  inWater(position: Vector3, halfHeight: number) {
    return position.y - halfHeight < water.surface + 0.035 && position.z > water.north && position.z < water.south;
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
      item.picked = null; item.root.scale.setScalar(1); item.root.position.y = item.elevation;
    }
  }
  pick(id: string, time: number) {
    const flower = this.flowers.find(item => item.id === id);
    if (flower) flower.picked = time;
  }
  setDebug(visible: boolean) { this.physicsLines.visible = visible; }

  update(dt: number, time: number, collapse: number | null = null, cave?: CaveChallenge) {
    if (this.inside) { this.cavern.update(time, cave); return; }
    if (collapse !== null) this.peak.update(this.open, collapse);
    this.plantVisuals.forEach(plant => plant.update(time));
    this.stream.position.x = this.effects ? Math.sin(time * 0.7) * 0.87 : 0;
    this.animals.forEach((animal, i) => {
      animal.flinch = Math.max(0, animal.flinch - dt);
      const recoil = Math.sin(Math.PI * animal.flinch / flinchDuration) * 0.25;
      animal.root.rotation.x = -recoil * 0.31;
      animal.head.rotation.z = Math.sin(time * 1.65 + i) * 0.056 + recoil;
    });
    this.flowers.forEach(({ root, picked, elevation }, i) => {
      if (!root.visible) return;
      root.rotation.y = Math.sin(time * 1.3 + i) * 0.17;
      if (picked !== null) {
        const progress = Math.min(1, (time - picked) / 0.29);
        root.position.y = elevation + progress * 0.45; root.scale.setScalar(Math.max(0.01, 1 - progress));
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
