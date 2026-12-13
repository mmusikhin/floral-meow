import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, MathUtils, Vector3 } from 'three';
import type { FishId } from '../content/fish';
import { water } from '../content/world';
import { castRelease } from '../systems/Fishing';
import type { Fishing } from '../systems/Fishing';
import { joint, part } from './Models';
import { bake } from './Batch';
import { fishModel } from './FishModel';

export class FishingVisual {
  readonly root = new Group();
  private readonly float = joint(this.root, 'fishing-float');
  private readonly hooked = joint(this.root, 'hooked-fish');
  private readonly models = new Map<FishId, ReturnType<typeof fishModel>>();
  private specimen?: ReturnType<typeof fishModel>;
  private readonly release = new Vector3();
  private readonly mouth = new Vector3();
  private showingCast = false;
  private readonly thread = new BufferAttribute(new Float32Array(12), 3);
  constructor() {
    part(this.float, 'ball', 0x287fa9, 0, -0.02, 0, 0.087, 0.106, 0.087);
    part(this.float, 'ball', 0xe94e42, 0, 0.044, 0, 0.084, 0.089, 0.084);
    part(this.float, 'cylinder', 0xfff7df, 0, 0.018, 0, 0.087, 0.038, 0.087);
    part(this.float, 'cylinder', 0xe94e42, 0, 0.15, 0, 0.016, 0.1, 0.016);
    bake(this.float);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.thread);
    const line = new Line(geometry, new LineBasicMaterial({ color: 0xe3dbcc, transparent: true, opacity: 0.86 }));
    line.frustumCulled = false;
    this.root.add(line);
    this.root.visible = false;
  }
  update(fishing: Fishing, tip: Vector3, time: number, equipped = false) {
    const idle = fishing.phase === 'idle';
    this.root.visible = !idle || equipped;
    if (!this.root.visible) {
      this.showingCast = false;
      return;
    }
    let [x, z] = fishing.float;
    let y = water.surface + 0.045 + Math.sin(time * 6) * 0.034 - (fishing.phase === 'bite' ? 0.13 : 0);
    const cast = fishing.castProgress;
    const reel = fishing.reelProgress;
    const extension = idle ? 0 : cast !== null ? MathUtils.smoothstep(cast, castRelease, 0.9)
      : reel !== null ? 1 - MathUtils.smoothstep(reel, 0.5, 1) : 1;
    this.float.scale.setScalar(MathUtils.lerp(0.68, 1, extension));
    if (idle) {
      x = tip.x + Math.sin(time * 2.7) * 0.035;
      y = tip.y - 0.48;
      z = tip.z + Math.sin(time * 2.3) * 0.025;
    }
    if (cast !== null) {
      if (!this.showingCast || cast <= castRelease) {
        this.release.copy(tip);
        this.release.y -= MathUtils.lerp(0.48, 0.21, MathUtils.smoothstep(cast, 0, castRelease));
      }
      const flight = Math.max(0, (cast - castRelease) / (1 - castRelease));
      x = MathUtils.lerp(this.release.x, x, flight);
      z = MathUtils.lerp(this.release.z, z, flight);
      y = MathUtils.lerp(this.release.y, y, flight) + Math.sin(flight * Math.PI) * 0.61;
    }
    this.showingCast = cast !== null;
    const fish = fishing.hooked;
    this.hooked.visible = reel !== null && !!fish;
    if (reel !== null) {
      const flight = MathUtils.smoothstep(reel, 0, 1);
      x = MathUtils.lerp(x, tip.x, flight);
      z = MathUtils.lerp(z, tip.z, flight);
      y = MathUtils.lerp(water.surface + (fish ? -0.13 : 0.045), tip.y - 0.48, flight)
        + Math.sin(reel * Math.PI) * (fish ? 1.42 : 0.67);
      if (fish) {
        if (this.specimen?.root.name !== fish.id) {
          this.hooked.clear();
          if (!this.models.has(fish.id)) this.models.set(fish.id, fishModel(fish));
          this.specimen = this.models.get(fish.id)!;
          this.hooked.add(this.specimen.root);
        }
        this.hooked.position.set(x, y - 0.17, z);
        this.hooked.rotation.set(Math.sin(reel * 25) * 0.45,
          Math.atan2(fishing.float[1] - fishing.bank[1], fishing.bank[0] - fishing.float[0]) + reel * Math.PI * 1.4,
          0.65 - Math.sin(reel * 13) * 0.57);
        this.specimen.tail.rotation.y = Math.sin(reel * 52) * 0.62;
        this.hooked.localToWorld(this.mouth.copy(this.specimen.mouth));
      }
    }
    this.float.position.set(x, y, z);
    this.thread.setXYZ(0, tip.x, tip.y, tip.z);
    const top = y + 0.2 * this.float.scale.y;
    this.thread.setXYZ(1, (tip.x + x) / 2, tip.y * 0.35 + top * 0.65, (tip.z + z) / 2);
    this.thread.setXYZ(2, x, top, z);
    if (this.hooked.visible) this.thread.setXYZ(3, this.mouth.x, this.mouth.y, this.mouth.z);
    else this.thread.setXYZ(3, x, top, z);
    this.thread.needsUpdate = true;
  }
}
