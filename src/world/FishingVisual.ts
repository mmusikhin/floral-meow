import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, MathUtils, Vector3 } from 'three';
import { water } from '../content/world';
import { castRelease } from '../systems/Fishing';
import type { Fishing } from '../systems/Fishing';
import { joint, part } from './Models';

export class FishingVisual {
  readonly root = new Group();
  private readonly float = joint(this.root, 'fishing-float');
  private readonly release = new Vector3();
  private showingCast = false;
  private readonly thread = new BufferAttribute(new Float32Array(9), 3);
  constructor() {
    part(this.float, 'ball', 0xd47078, 0, 0, 0, 0.103, 0.126, 0.103);
    part(this.float, 'ball', 0xf9e9bf, 0, 0.06, 0, 0.088, 0.07, 0.088);
    part(this.float, 'cylinder', 0xd47078, 0, 0.13, 0, 0.025, 0.165, 0.025);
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
    this.float.position.set(x, y, z);
    this.thread.setXYZ(0, tip.x, tip.y, tip.z);
    this.thread.setXYZ(1, (tip.x + x) / 2, tip.y * 0.35 + y * 0.65, (tip.z + z) / 2);
    this.thread.setXYZ(2, x, y + 0.075, z);
    this.thread.needsUpdate = true;
  }
}
