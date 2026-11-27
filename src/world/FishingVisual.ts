import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, MathUtils, MeshLambertMaterial, Vector3 } from 'three';
import type { Fish } from '../content/fish';
import { water } from '../content/world';
import { castRelease } from '../systems/Fishing';
import type { Fishing } from '../systems/Fishing';
import { joint, part } from './Models';

export class FishingVisual {
  readonly root = new Group();
  private readonly float = joint(this.root, 'fishing-float');
  private readonly hooked = joint(this.root, 'hooked-fish');
  private readonly tail = joint(this.hooked, 'tail', 0.21);
  private readonly scales = new MeshLambertMaterial();
  private readonly fins = new MeshLambertMaterial();
  private fish?: Fish;
  private readonly release = new Vector3();
  private readonly mouth = new Vector3();
  private showingCast = false;
  private readonly thread = new BufferAttribute(new Float32Array(12), 3);
  constructor() {
    part(this.float, 'ball', 0xd47078, 0, 0, 0, 0.103, 0.126, 0.103);
    part(this.float, 'ball', 0xf9e9bf, 0, 0.06, 0, 0.088, 0.07, 0.088);
    part(this.float, 'cylinder', 0xd47078, 0, 0.13, 0, 0.025, 0.165, 0.025);
    part(this.hooked, 'ball', 0xffffff, 0, 0, 0, 0.25, 0.125, 0.085).material = this.scales;
    const dorsal = part(this.hooked, 'leaf', 0xffffff, 0.042, 0.105, 0, 0.11, 0.075, 0.021);
    dorsal.material = this.fins;
    dorsal.rotation.z = 0.34;
    for (const side of [-1, 1]) {
      part(this.hooked, 'ball', 0x29332e, -0.173, 0.027, side * 0.062, 0.032, 0.029, 0.018);
      const fin = part(this.tail, 'leaf', 0xffffff, 0.107, side * 0.06, 0, 0.15, 0.065, 0.028);
      fin.material = this.fins;
      fin.rotation.z = side * 0.52;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.thread);
    const line = new Line(geometry, new LineBasicMaterial({ color: 0xb9beb6, transparent: true, opacity: 0.78 }));
    line.frustumCulled = false;
    this.root.add(line);
    this.root.visible = false;
  }
  update(fishing: Fishing, tip: Vector3, time: number) {
    this.root.visible = fishing.phase !== 'idle';
    if (!this.root.visible) {
      this.showingCast = false;
      return;
    }
    let [x, z] = fishing.float;
    let y = water.surface + 0.045 + Math.sin(time * 6) * 0.034 - (fishing.phase === 'bite' ? 0.13 : 0);
    const cast = fishing.castProgress;
    if (cast !== null) {
      if (!this.showingCast || cast <= castRelease) {
        this.release.copy(tip);
        this.release.y -= 0.14;
      }
      const flight = Math.max(0, (cast - castRelease) / (1 - castRelease));
      x = MathUtils.lerp(this.release.x, x, flight);
      z = MathUtils.lerp(this.release.z, z, flight);
      y = MathUtils.lerp(this.release.y, y, flight) + Math.sin(flight * Math.PI) * 0.61;
    }
    this.showingCast = cast !== null;
    const reel = fishing.reelProgress;
    const fish = fishing.hooked;
    this.hooked.visible = reel !== null && !!fish;
    if (reel !== null) {
      const flight = MathUtils.smoothstep(reel, 0, 1);
      x = MathUtils.lerp(x, tip.x, flight);
      z = MathUtils.lerp(z, tip.z, flight);
      y = MathUtils.lerp(water.surface + (fish ? -0.13 : 0.045), tip.y - 0.12, flight)
        + Math.sin(reel * Math.PI) * (fish ? 1.42 : 0.67);
      if (fish) {
        if (this.fish !== fish) {
          this.fish = fish;
          this.scales.color.set(fish.tint);
          this.fins.color.set(fish.fins);
          this.hooked.scale.set(fish.shape === 3 ? 1.55 : 1, [0.87, 0.72, 1.24, 0.55][fish.shape], 1);
        }
        this.hooked.position.set(x, y - 0.17, z);
        this.hooked.rotation.set(Math.sin(reel * 25) * 0.45,
          Math.atan2(fishing.float[1] - fishing.bank[1], fishing.bank[0] - fishing.float[0]) + reel * Math.PI * 1.4,
          0.65 - Math.sin(reel * 13) * 0.57);
        this.tail.rotation.y = Math.sin(reel * 52) * 0.62;
        this.mouth.set(-0.233, 0.012, 0);
        this.hooked.localToWorld(this.mouth);
      }
    }
    this.float.position.set(x, y, z);
    this.thread.setXYZ(0, tip.x, tip.y, tip.z);
    this.thread.setXYZ(1, (tip.x + x) / 2, tip.y * 0.35 + y * 0.65, (tip.z + z) / 2);
    this.thread.setXYZ(2, x, y + 0.075, z);
    if (this.hooked.visible) this.thread.setXYZ(3, this.mouth.x, this.mouth.y, this.mouth.z);
    else this.thread.setXYZ(3, x, y + 0.075, z);
    this.thread.needsUpdate = true;
  }
}
