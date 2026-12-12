import {
  BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, Float32BufferAttribute, Group,
  MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, TubeGeometry, Vector3,
} from 'three';
import type { Snapflower } from '../systems/Snapflower';
import { snapflower } from '../systems/Snapflower';
import { bake } from './Batch';
import { joint, paint, sculptSphere } from './Models';
import { surfaces } from './Textures';

// Give both poses identical topology. The rear stays joined while the lips and teeth spread.
function snapHead(open: boolean) {
  const vertices: number[] = [], colors: number[] = [], triangles: number[] = [];
  const color = new Color(), olive = new Color(0xa6ac65);
  const gap = (z: number) => open ? 0.235 * MathUtils.clamp((z + 0.224) / 0.69, 0, 1) : 0;
  function join(count: number, reverse: boolean, fromPole: boolean, toPole: boolean) {
    const start = vertices.length / 3 - count;
    for (let i = 0; i < count; i++) {
      const a = start + i, b = start + (i + 1) % count;
      const first = reverse ? b - count : a, second = reverse ? a : b - count;
      if (!fromPole) triangles.push(a - count, first, second);
      if (!toPole) triangles.push(first, b, second);
    }
  }

  // Radius, height, contribution of the opening and colour from crown to throat.
  const rings = [
    [0, 0.46, 0.26, 0xb7bd73], [0.41, 0.42, 0.31, 0xb2b86e], [0.72, 0.33, 0.51, 0xa9b066],
    [0.911, 0.205, 0.79, 0xb6b46d], [0.991, 0.088, 0.96, 0xe7b384],
    [1, 0.034, 1, 0xffc99e], [0.962, 0.002, 1, 0xf6b08c], [0.883, 0.017, 1, 0xbb7271],
    [0.75, 0.05, 0.97, 0x984956], [0.48, 0.058, 0.85, 0x763549], [0, 0.028, 0.5, 0x552537],
  ];
  const sides = 20, hinge: [number, number][] = [];
  for (const sign of [1, -1]) {
    const top = sign === 1;
    for (const [row, [radius, height, lift, tone]] of rings.entries()) {
      for (let i = 0; i < sides; i++) {
        const angle = i * Math.PI * 2 / sides;
        const rear = 1 - MathUtils.smoothstep(Math.cos(angle), -0.42, 0.08);
        const size = row === 6 ? radius + rear * 0.04 : radius;
        const x = 0.548 * size * Math.sin(angle), z = 0.486 * size * Math.cos(angle);
        const y = height * (top ? 1 : 0.84) + lift * gap(z);
        if (row === 6 && rear === 1) hinge.push([vertices.length / 3, angle]);
        vertices.push(x, sign * (row === 6 && rear === 1 ? 0 : y - 0.002), z);
        color.setHex(tone);
        if (row >= 3 && row <= 6) color.lerp(olive, 1 - MathUtils.smoothstep(z, -0.26, 0.1));
        if (!top && row < 4) color.multiplyScalar(0.89);
        colors.push(color.r, color.g, color.b);
      }
      if (row > 0) join(sides, !top, row === 1, row === rings.length - 1);
    }
    // Close the throat behind the teeth. Its sides tuck inside the shell.
    if (top) {
      for (let i = 0; i <= 12; i++) {
        const a = i * Math.PI / 12;
        const x = 0.46 * Math.cos(a), z = -0.153 - 0.058 * Math.sin(a);
        const h = gap(z) + 0.039;
        const n = vertices.length / 3;
        vertices.push(x, h, z, x, -h, z);
        colors.push(...color.setHex(0x592333).toArray(), ...color.setHex(0x813147).toArray());
        if (i) triangles.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    }
    const teeth = top ? [-0.39, -0.143, 0.143, 0.39] : [-0.458, -0.262, 0, 0.262, 0.458];
    for (const x of teeth) {
      const radius = Math.sqrt(1 - (x / 0.548) ** 2);
      const z = (top ? 0.444 : 0.392) * radius;
      const length = (0.072 + radius * 0.052) * (top || open ? 1 : 0);
      color.setHex(0xffdbac);
      for (const [row, [t, width]] of [[-0.18, 0.061], [0.24, 0.055], [0.81, 0.027], [1, 0]].entries()) {
        for (let i = 0; i < 7; i++) {
          const angle = i * Math.PI * 2 / 7;
          vertices.push(x * (1 - 0.047 * t) + width * Math.sin(angle),
            sign * (gap(z) + (!open && !top ? 0.045 : 0.022) - t * length), z + width * Math.cos(angle) - 0.018 * t);
          colors.push(color.r, color.g, color.b);
        }
        if (row > 0) join(7, !top, false, row === 3);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  // Vertices on both sides of the hinge share a smooth outward normal.
  const normals = geometry.getAttribute('normal');
  for (const [index, angle] of hinge) normals.setXYZ(index, Math.sin(angle), 0, Math.cos(angle));
  return geometry;
}

const jaws = snapHead(false), opened = snapHead(true);
jaws.morphAttributes.position = [opened.getAttribute('position')];
jaws.morphAttributes.normal = [opened.getAttribute('normal')];
const tints = [0xffffff, 0xf6fff1, 0xfff6df].map(color => new MeshLambertMaterial({ color, vertexColors: true }));
const stalk = new TubeGeometry(new CatmullRomCurve3([
  new Vector3(0, 0, 0), new Vector3(0, 0.23, 0.09), new Vector3(0, 0.67, -0.106),
  new Vector3(0, 1, 0),
]), 10, 0.13, 10, false);
const leaf = sculptSphere(12, 6, (x, y, z) => [x * (0.88 - z * 0.33), y * 0.61 + 1.18 * (1 - z * z) + z * 0.17, z]);
const foliage = new Group();
for (let i = 0; i < 4; i++) {
  const angle = i * Math.PI / 2;
  const lobe = new Mesh(leaf, paint(i % 2 ? 0xa5ad66 : 0xbcc277, surfaces.leaves));
  lobe.position.set(Math.sin(angle) * 0.312, 0.123, Math.cos(angle) * 0.312);
  lobe.scale.set(0.308, 0.18, 0.40);
  lobe.rotation.y = angle;
  foliage.add(lobe);
}
bake(foliage);
const disc = new CircleGeometry(1, 14);
const up = new Vector3(0, 1, 0);

export class SnapflowerVisual {
  readonly root = new Group();
  private readonly turn = joint(this.root, 'stem');
  private readonly head = joint(this.turn, 'head');
  private readonly flower: Mesh;
  private readonly stalk = new Mesh(stalk, paint(0x9da762, surfaces.leaves));
  private readonly direction = new Vector3();
  private readonly warning = new Mesh(disc, new MeshBasicMaterial({
    color: 0xf7a04b, transparent: true, opacity: 0, depthWrite: false,
  }));

  constructor(private readonly plant: Snapflower, index: number) {
    this.root.position.set(plant.at[0], 0, plant.at[1]);
    this.flower = new Mesh(jaws, tints[index % tints.length]);
    this.head.add(this.flower);
    this.turn.add(this.stalk);
    const leaves = foliage.clone();
    leaves.rotation.y = index * 0.48;
    this.root.add(leaves);
    this.warning.position.set(0, 0.021, snapflower.reach / 2 + 0.24);
    this.warning.scale.set(snapflower.biteRadius * 1.17, snapflower.reach / 2 + 0.6, 1);
    this.warning.rotation.x = -Math.PI / 2;
    this.turn.add(this.warning);
    this.update(0);
  }

  update(time: number) {
    const { forward, height, lean, mouth, warning } = this.plant.pose;
    const sway = this.plant.phase === 'idle' ? Math.sin(time * 1.9 + this.plant.at[0]) * 0.035 : 0;
    this.turn.rotation.y = this.plant.facing;
    this.head.position.set(sway, height, forward);
    this.head.rotation.x = lean;
    this.head.rotation.z = this.plant.phase === 'stunned' ? -lean * 0.31 : 0;
    this.flower.morphTargetInfluences![0] = MathUtils.clamp((mouth - 0.06) / 0.94, 0, 1);
    this.direction.set(sway, height - 0.26, forward - 0.172);
    this.stalk.position.y = 0.12;
    this.stalk.scale.y = this.direction.length();
    this.stalk.quaternion.setFromUnitVectors(up, this.direction.normalize());
    this.warning.visible = this.plant.phase === 'windup';
    this.warning.material.opacity = this.warning.visible ? 0.24 + warning * 0.21 + Math.sin(time * 18) * 0.045 : 0;
  }
}
