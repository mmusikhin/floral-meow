import { Box3, MathUtils, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import type { Intersection, Object3D } from 'three';
import { cameraConfig as config } from '../game/GameConfig';

const cameraRadius = 0.20, clearance = 0.22;
const samples = [[0, 0], [cameraRadius, 0], [-cameraRadius, 0], [0, cameraRadius], [0, -cameraRadius]] as const;

export class OrbitCamera {
  readonly camera = new PerspectiveCamera(48, 1, 0.08, 110);
  yaw = 0;
  private pitch = config.pitch;
  private distance = config.distance;
  private currentDistance = this.distance;
  private readonly focus = new Vector3();
  private readonly target = new Vector3();
  private readonly direction = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly rayOrigin = new Vector3();
  private readonly rayEnd = new Vector3();
  private readonly sweepBounds = new Box3();
  private readonly ray = new Raycaster();
  private readonly hits: Intersection[] = [];
  private readonly nearby: Object3D[] = [];

  constructor(private obstacles: ReadonlySet<Object3D>) {}

  setObstacles(obstacles: ReadonlySet<Object3D>) { this.obstacles = obstacles; }

  get avatarVisible() { return this.currentDistance > 1.18; }

  input(dx: number, dy: number, zoom: number, sensitivity = 1) {
    const scale = config.sensitivity * sensitivity;
    this.yaw += dx * scale;
    this.pitch = MathUtils.clamp(this.pitch + dy * scale, config.minPitch, config.maxPitch);
    this.distance = MathUtils.clamp(this.distance + zoom * 0.53, config.near, config.far);
  }
  reset(point: Vector3, facing: number, pitch = config.pitch) {
    this.yaw = Math.PI - facing;
    this.pitch = pitch;
    this.focus.copy(point);
    this.currentDistance = this.distance;
    this.update(point, 0, true);
  }
  turnThroughOpening(point: Vector3, rotation: number) {
    this.yaw -= rotation;
    this.update(point, 0, true);
  }

  update(point: Vector3, dt: number, snap = false, preview = false, dive = 0) {
    this.target.copy(point); this.target.y += 0.5;
    this.focus.lerp(this.target, snap ? 1 : 1 - Math.exp(-11 * dt));
    const yaw = this.yaw + (preview ? -0.71 : 0);
    const pitch = preview ? 0.28 : MathUtils.lerp(this.pitch, 1.31, dive);
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    this.direction.set(-sin * Math.cos(pitch), Math.sin(pitch), cos * Math.cos(pitch));
    this.right.set(cos, 0, sin);
    this.up.crossVectors(this.direction, this.right);
    const ideal = preview ? this.distance + 0.25 : MathUtils.lerp(this.distance, 4.25, dive);
    const safe = this.clearDistance(ideal);
    this.currentDistance = snap || safe <= this.currentDistance
      ? safe : MathUtils.damp(this.currentDistance, safe, 5.6, dt);
    this.camera.position.copy(this.focus).addScaledVector(this.direction, this.currentDistance);
    this.camera.lookAt(this.focus);
  }

  private clearDistance(ideal: number) {
    this.rayEnd.copy(this.focus).addScaledVector(this.direction, ideal + clearance);
    this.sweepBounds.min.copy(this.focus).min(this.rayEnd);
    this.sweepBounds.max.copy(this.focus).max(this.rayEnd);
    this.sweepBounds.expandByScalar(cameraRadius);
    this.nearby.length = 0;
    for (const obstacle of this.obstacles) {
      const bounds = obstacle.userData.cameraBounds as Box3 | undefined;
      if (!bounds || this.sweepBounds.intersectsBox(bounds)) this.nearby.push(obstacle);
    }
    let safe = ideal;
    for (const [across, above] of samples) {
      this.rayOrigin.copy(this.focus).addScaledVector(this.right, across).addScaledVector(this.up, above);
      this.ray.set(this.rayOrigin, this.direction);
      this.ray.far = safe + clearance;
      this.hits.length = 0;
      const [nearest] = this.ray.intersectObjects(this.nearby, true, this.hits);
      if (nearest) safe = Math.min(safe, Math.max(this.camera.near + 0.03, nearest.distance - clearance));
    }
    return safe;
  }
}
