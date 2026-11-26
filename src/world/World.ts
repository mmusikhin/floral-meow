import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight,
  LineBasicMaterial, LineSegments, MathUtils, Mesh, Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { InstancedMesh, Vector3 } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { gate, meadow, river, water, zones } from '../content/world';
import type { Obstacle, Point } from '../content/types';
import type { Resources } from '../core/Resources';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';
import { animalModel, flowerModel, joint, paint, part } from './Models';
import { ground, riverSurface, scenery, shadow, trail, vegetation } from './Environment';
import { bake } from './Batch';

type PlacedFlower = { id: string; root: Group; picked: number | null };
export class World {
  readonly scene = new Scene();
  private readonly root = new Group();
  private readonly foliage: { mesh: InstancedMesh; count: number }[] = [];
  private readonly flowers: PlacedFlower[] = [];
  private readonly animals: ReturnType<typeof animalModel>[] = [];
  private readonly locks: Collider[] = [];
  private readonly doors: Group[] = [];
  private readonly stream: Group;
  private readonly hazard: Collider;
  private readonly physicsLines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true }));
  private open = false;
  private effects = true;

  constructor(private readonly physics: PhysicsWorld, private readonly resources?: Resources) {
    this.scene.background = new Color(0xc0dfe0);
    this.scene.fog = new Fog(0xc0dfe0, 25, 71);
    this.scene.add(new HemisphereLight(0xfff6df, 0xadc190, 2.05));
    const sun = new DirectionalLight(0xffe6bf, 2.12);
    sun.position.set(-9, 16, 9);
    this.scene.add(sun, this.root);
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
      for (const mesh of vegetation(this.root, zone, path)) this.foliage.push({ mesh, count: mesh.count });
      for (const [x, z] of zone.trees) {
        this.physics.box(x, 1.03, z, 0.61, 2.06, 0.61);
        this.root.add(shadow(x, z, 1.02, 0.74));
      }
      for (const obstacle of zone.obstacles) this.obstacle(obstacle);
      for (const point of zone.checkpoints) if (point.radius > 0) this.restPoint(point.at);
      for (const npc of zone.npcs) {
        const model = animalModel(npc.animal);
        model.root.position.set(npc.at[0], 0.027, npc.at[1]);
        model.root.rotation.y = npc.angle;
        this.root.add(model.root, shadow(npc.at[0], npc.at[1], 0.61, 0.45));
        this.animals.push(model);
        this.mountModel(model.root, npc.model);
      }
      for (const flower of zone.flowers) {
        const root = flowerModel(flower.kind);
        root.position.set(flower.at[0], 0, flower.at[1]);
        this.root.add(root);
        this.flowers.push({ id: flower.id, root, picked: null });
        this.mountModel(root, flower.model);
      }
    }

    const [left, right, , south] = meadow.bounds, north = river.bounds[2];
    const width = right - left, depth = south - north;
    this.physics.box(left - 0.12, 1.35, (north + south) / 2, 0.24, 3.5, depth, 'ground');
    this.physics.box(right + 0.12, 1.35, (north + south) / 2, 0.24, 3.5, depth, 'ground');
    this.physics.box(0, 1.35, north - 0.12, width, 3.5, 0.24, 'ground');
    this.physics.box(0, 1.35, south + 0.12, width, 3.5, 0.24, 'ground');
    this.fence(left, -gate.halfWidth, gate.z, 1.55);
    this.fence(gate.halfWidth, right, gate.z, 1.55);
    this.fence(left, right, north + 0.15, 1);
    this.fence(left, right, south - 0.15, 1);
    this.physics.box((left - gate.halfWidth) / 2, 1.23, gate.z, -gate.halfWidth - left, 2.46, 0.24);
    this.physics.box((right + gate.halfWidth) / 2, 1.23, gate.z, right - gate.halfWidth, 2.46, 0.24);
    this.locks.push(this.physics.box(0, 1.23, gate.z, gate.halfWidth * 2, 2.46, 0.24));
    for (const side of [-1, 1]) {
      const hinge = joint(this.root, 'gate-' + side, gate.halfWidth * side, 0, gate.z);
      this.makeDoor(hinge, side);
      bake(hinge);
      this.doors.push(hinge);
    }
    this.garden();
    bake(this.root);
    this.stream = riverSurface(this.root, width);
    this.hazard = this.physics.box(0, water.surface - water.depth / 2, (water.north + water.south) / 2,
      width, water.depth, water.south - water.north, 'water');
    const shore = new BoxGeometry(width, 0.53, 0.13);
    for (const z of [water.north, water.south]) {
      const edge = new Mesh(shore, paint(0x9d875d)); edge.position.set(0, -0.268, z);
      this.root.add(edge);
    }
  }

  private fence(start: number, end: number, z: number, height: number) {
    const span = end - start;
    const sections = Math.ceil(span / 2.5);
    for (let i = 0; i <= sections; i++) {
      const x = start + span / sections * i;
      part(this.root, 'box', 0x8b6747, x, height * 0.53, z, 0.22, height * 1.06, 0.24);
      part(this.root, 'cone', 0x937252, x, height * 1.11, z, 0.168, 0.18, 0.168).rotation.y = Math.PI / 4;
    }
    for (const rail of [0.35, 0.72]) {
      part(this.root, 'box', 0xb58d5c, (start + end) / 2, height * rail, z, span, 0.14, 0.17);
    }
  }
  private makeDoor(hinge: Group, side: number) {
    const length = gate.halfWidth - 0.04;
    for (const y of [0.38, 0.98, 1.5]) part(hinge, 'box', 0xc09360, -side * length / 2, y, 0, length, 0.15, 0.17);
    for (let i = 0; i < 5; i++) {
      const x = -side * (0.16 + 0.38 * i);
      part(hinge, 'box', 0xa97a51, x, 0.92, 0.025, 0.145, 1.45, 0.13);
      part(hinge, 'cone', 0xc59b66, x, 1.71, 0.025, 0.102, 0.17, 0.102).rotation.y = Math.PI / 4;
    }
    part(hinge, 'box', 0x987050, -side * 1.76, 0.98, 0.12, 0.19, 0.12, 0.087);
  }
  private garden() {
    const [x, z] = meadow.npcs[0].at;
    part(this.root, 'box', 0xa48252, x - 1.74, 0.095, z - 0.1, 2.25, 0.19, 1.3);
    part(this.root, 'box', 0x795937, x - 1.74, 0.198, z - 0.1, 2.01, 0.035, 1.07);
    for (let i = 0; i < 6; i++) {
      const plant = flowerModel(i % 2 ? 'yellow' : 'blue');
      plant.scale.setScalar(0.46);
      plant.position.set(x - 2.5 + (i % 3) * 0.75, 0.218, z - 0.4 + Math.floor(i / 3) * 0.56);
      this.root.add(plant);
    }
  }
  private mountModel(root: Group, path?: string) {
    if (!path || !this.resources) return;
    void this.resources.model(path, () => root).then(model => {
      if (model !== root) { root.clear(); root.add(model); }
    });
  }
  private restPoint([x, z]: Point) {
    const marker = joint(this.root, 'resting-spot', x, 0, z);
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
    this.physics.box(x, h / 2, z, w, h, d, obstacle.kind === 'trip' ? 'trip' : obstacle.look === 'stone' ? 'ground' : 'solid');
    const model = joint(this.root, obstacle.id, x, 0, z);
    this.mountModel(model, obstacle.model);
    if (obstacle.look === 'stone') {
      const stone = new Mesh(new RoundedBoxGeometry(w, h + 0.51, d, 2, 0.16), paint(0x8b9b91));
      stone.position.y = (h - 0.51) / 2; model.add(stone);
      return;
    }
    if (obstacle.look === 'log' || obstacle.look === 'root') {
      part(model, 'cylinder', 0x926441, 0, h / 2, 0, h * 0.51, w, d * 0.5).rotation.z = Math.PI / 2;
      part(model, 'cylinder', 0xc79560, w * 0.465, h / 2, 0, h * 0.36, 0.027, d * 0.38).rotation.z = Math.PI / 2;
    } else part(model, 'leaf', 0x8d9682, 0, h * 0.42, 0, w * 0.59, h * 0.64, d * 0.59).rotation.y = 0.38;
    this.root.add(shadow(x, z, w * 0.62, d * 0.6));
  }

  inWater(player: Collider, position: Vector3, halfHeight: number) {
    return position.y - halfHeight < water.surface + 0.035 && position.z > water.north && position.z < water.south
      && this.physics.world.intersectionPair(this.hazard, player);
  }
  gateOpen(open: boolean, snap = false) {
    if (open && !this.open) for (const collider of this.locks.splice(0)) this.physics.remove(collider);
    if (!open && this.open) this.locks.push(this.physics.box(0, 1.23, gate.z, gate.halfWidth * 2, 2.46, 0.24));
    this.open = open;
    if (snap) this.doors.forEach((hinge, index) => { hinge.rotation.y = open ? (index ? 1 : -1) * -1.51 : 0; });
  }
  setQuality(quality: Quality) {
    const level = profiles[quality];
    for (const { mesh, count } of this.foliage) mesh.count = Math.floor(count * level.vegetation);
    this.effects = level.effects;
  }
  applyCollected(collected: string[]) {
    for (const item of this.flowers) {
      item.root.visible = !collected.includes(item.id);
      item.picked = null; item.root.scale.setScalar(1); item.root.position.y = 0;
    }
  }
  pick(id: string, time: number) {
    const flower = this.flowers.find(item => item.id === id);
    if (flower) flower.picked = time;
  }
  setDebug(visible: boolean) { this.physicsLines.visible = visible; }

  update(dt: number, time: number) {
    this.doors.forEach((door, index) => {
      const target = this.open ? (index ? -1 : 1) * 1.51 : 0;
      door.rotation.y = MathUtils.lerp(door.rotation.y, target, 1 - Math.exp(-4.5 * dt));
    });
    this.stream.position.x = this.effects ? Math.sin(time * 0.7) * 0.87 : 0;
    this.animals.forEach(({ head }, i) => { head.rotation.z = Math.sin(time * 1.65 + i) * 0.056; });
    this.flowers.forEach(({ root, picked }, i) => {
      if (!root.visible) return;
      root.rotation.y = Math.sin(time * 1.3 + i) * 0.17;
      if (picked !== null) {
        const progress = Math.min(1, (time - picked) / 0.29);
        root.position.y = progress * 0.45; root.scale.setScalar(Math.max(0.01, 1 - progress));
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
  zoneAt(z: number) { return z < gate.z && this.open ? river : meadow; }
}

export function distance(x: number, z: number, point: Point) { return Math.hypot(x - point[0], z - point[1]); }
