import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { cameraConfig as config } from '../game/GameConfig';
import type { PhysicsWorld } from '../core/PhysicsWorld';

export class OrbitCamera {
  readonly camera = new PerspectiveCamera(48, 1, 0.08, 110);
  yaw = 0;
  private pitch = config.pitch;
  private distance = config.distance;
  private currentDistance = this.distance;
  private readonly focus = new Vector3();
  private readonly target = new Vector3();
  private readonly direction = new Vector3();
  constructor(private readonly physics: PhysicsWorld) {}

  input(dx: number, dy: number, zoom: number) {
    this.yaw += dx * config.sensitivity;
    this.pitch = MathUtils.clamp(this.pitch + dy * config.sensitivity, config.minPitch, config.maxPitch);
    this.distance = MathUtils.clamp(this.distance + zoom * 0.53, config.near, config.far);
  }
  reset(point: Vector3, facing: number) {
    this.yaw = Math.PI - facing;
    this.pitch = config.pitch;
    this.focus.copy(point);
    this.currentDistance = this.distance;
    this.update(point, 0, true);
  }
  update(point: Vector3, dt: number, snap = false, preview = false) {
    this.target.copy(point); this.target.y += 0.5;
    this.focus.lerp(this.target, snap ? 1 : 1 - Math.exp(-11 * dt));
    const yaw = this.yaw + (preview ? -0.71 : 0);
    const pitch = preview ? 0.28 : this.pitch;
    this.direction.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const ideal = preview ? this.distance + 0.25 : this.distance;
    const safe = this.physics.cameraDistance(this.focus, this.direction, ideal);
    this.currentDistance = snap ? safe : Math.min(safe, MathUtils.lerp(this.currentDistance, safe, 1 - Math.exp(-5.6 * dt)));
    this.camera.position.copy(this.focus).addScaledVector(this.direction, this.currentDistance);
    this.camera.lookAt(this.focus);
  }
}
