import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, Vector3 } from 'three';
import { snapflower } from '../systems/Snapflower';
import type { Snapflower } from '../systems/Snapflower';
import { bake } from './Batch';
import { joint, paint, part, sculptSphere } from './Models';
import { surfaces } from './Textures';
import { projectSurface } from './SurfaceGeometry';

const halfShell = [
  new SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  new SphereGeometry(1, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
].map(projectSurface);
const inner = new MeshLambertMaterial({ color: 0x704052, side: DoubleSide });
const disc = new CircleGeometry(1, 14);
const tooth = sculptSphere(8, 5, (x, y, z) => [x * (0.69 + y * 0.26), y, z * (0.69 + y * 0.26) - (1 - y) * 0.16]);
const up = new Vector3(0, 1, 0);

export class SnapflowerVisual {
  readonly root = new Group();
  private readonly turn = joint(this.root, 'stem');
  private readonly head = joint(this.turn, 'head');
  private readonly upper: Group;
  private readonly lower: Group;
  private readonly stalk = part(this.turn, 'cylinder', 0x94a16a, 0, 0, 0, 0.157, 1, 0.142, surfaces.leaves);
  private readonly direction = new Vector3();
  private readonly warning = new Mesh(disc, new MeshBasicMaterial({
    color: 0xf7a04b, transparent: true, opacity: 0, depthWrite: false,
  }));

  constructor(private readonly plant: Snapflower, index: number) {
    this.root.position.set(plant.at[0], 0, plant.at[1]);
    const hue = index % 3;
    this.upper = this.jaw(true, [0xbac881, 0xa9bc78, 0xc3c080][hue]);
    this.lower = this.jaw(false, [0x96aa68, 0x91a972, 0xa7ac70][hue]);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5 + index * 0.48;
      const leaf = part(this.root, 'leaf', i % 2 ? 0xa3ba7e : 0x799e67,
        Math.sin(angle) * 0.39, 0.16, Math.cos(angle) * 0.39, 0.24, 0.105, 0.59, surfaces.leaves);
      leaf.rotation.set(-0.18, angle, 0, 'YXZ');
    }
    this.warning.position.set(0, 0.021, snapflower.reach / 2 + 0.24);
    this.warning.scale.set(snapflower.biteRadius * 1.17, snapflower.reach / 2 + 0.6, 1);
    this.warning.rotation.x = -Math.PI / 2;
    this.turn.add(this.warning);
    bake(this.root);
    this.update(0);
  }

  private jaw(top: boolean, tint: number) {
    const jaw = joint(this.head, top ? 'upper-jaw' : 'lower-jaw', 0, top ? 0.029 : -0.029, -0.33);
    const shell = new Mesh(halfShell[top ? 0 : 1], paint(tint, surfaces.leaves));
    shell.position.z = 0.33; shell.scale.set(0.53, top ? 0.415 : 0.338, 0.47); jaw.add(shell);
    const palate = new Mesh(disc, inner);
    palate.position.z = 0.33; palate.scale.set(0.51, 0.456, 1);
    palate.rotation.x = -Math.PI / 2; jaw.add(palate);
    part(jaw, 'ring', 0xd39487, 0, 0, 0.33, 0.515, 0.455, 0.29).rotation.x = Math.PI / 2;
    for (const x of [-0.361, -0.19, 0, 0.19, 0.361]) {
      if (top && x === 0) continue;
      const tip = new Mesh(tooth, paint(0xf8dfbf));
      tip.position.set(x, top ? -0.04 : 0.04, 0.33 + Math.sqrt(1 - (x / 0.539) ** 2) * 0.413);
      tip.scale.set(0.081, 0.099 - Math.abs(x) * 0.055, 0.073);
      tip.rotation.z = (top ? 0 : Math.PI) - x * 0.54;
      jaw.add(tip);
    }
    bake(jaw);
    return jaw;
  }

  update(time: number) {
    const { forward, height, lean, mouth, warning } = this.plant.pose;
    const sway = this.plant.phase === 'idle' ? Math.sin(time * 1.9 + this.plant.at[0]) * 0.035 : 0;
    this.turn.rotation.y = this.plant.facing;
    this.head.position.set(sway, height, forward);
    this.head.rotation.x = lean;
    this.head.rotation.z = this.plant.phase === 'stunned' ? -lean * 0.31 : 0;
    this.upper.rotation.x = -mouth * 0.70;
    this.lower.rotation.x = mouth * 0.45;
    this.direction.set(sway, height - 0.32, forward - 0.37);
    this.stalk.position.set(sway / 2, 0.15 + this.direction.y / 2, this.direction.z / 2);
    this.stalk.scale.y = this.direction.length();
    this.stalk.quaternion.setFromUnitVectors(up, this.direction.normalize());
    this.warning.visible = this.plant.phase === 'windup';
    this.warning.material.opacity = this.warning.visible ? 0.24 + warning * 0.21 + Math.sin(time * 18) * 0.045 : 0;
  }
}
