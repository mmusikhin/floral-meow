import { Group } from 'three';

// Three.js normally updates hidden descendants too. The portal makes the valley
// visible for its own render pass, so it gets fresh transforms when needed.
export class RegionGroup extends Group {
  override updateMatrixWorld(force?: boolean) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}
