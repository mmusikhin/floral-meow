import { CatmullRomCurve3, Group, MathUtils, Mesh, TubeGeometry, Vector3 } from 'three';
import type { Animal, NPC } from '../content/types';
import { bake } from './Batch';
import { characterCoat } from './CharacterCoats';
import { face, joint, paint, sculptSphere } from './Models';
import { smoothWrappedNormals } from './SurfaceGeometry';

const styles = {
  fox: { fur: 0xce784a, pale: 0xf4c9a5, head: [0.50, 0.37, 0.399], ear: [0.161, 0.247, 0.109], earY: 0.14 },
  rabbit: { fur: 0xebc9b9, pale: 0xf8ded1, head: [0.468, 0.37, 0.38], ear: [0.133, 0.354, 0.102], earY: 0.23 },
  squirrel: { fur: 0xc68158, pale: 0xf0c49d, head: [0.463, 0.369, 0.394], ear: [0.135, 0.218, 0.094], earY: 0.12 },
} as const;
const headShape = sculptSphere(24, 16, (x, y, z) => {
  const cheeks = Math.exp(-9 * (y + 0.30) ** 2);
  const muzzle = Math.max(0, z) * Math.exp(-12 * x * x - 15 * (y + 0.43) ** 2);
  return [x * (1 + cheeks * 0.14 - y * 0.09), Math.sign(y) * Math.abs(y) ** 0.82, z + muzzle * 0.28];
});
const bodyShape = sculptSphere(14, 10, (x, y, z) => [x * (1 - y * 0.23), y, z * (1 - y * 0.08)]);
const pawShape = sculptSphere(10, 7, (x, y, z) => [
  x * (1 - 0.16 * y), y < -0.58 ? -0.58 + (y + 0.58) * 0.23 : y, z,
]);
const earShape = sculptSphere(10, 8, (x, y, z) => [
  x * (1 - 0.52 * y) + 0.05 * y * y, y, z * (1 - 0.33 * y) + 0.095 * y,
]);

const rabbitEarShape = sculptSphere(10, 8, (x, y, z) => [x * (1 - 0.12 * y), y, z]);

function tailShape(animal: Animal) {
  const points = animal === 'fox'
    ? [[0, 0, 0], [0.04, -0.04, -0.23], [0.13, 0.025, -0.48], [0.18, 0.26, -0.70], [0.17, 0.43, -0.78]]
    : [[0, 0, 0], [0.02, -0.05, -0.27], [0.05, 0.19, -0.54], [0.08, 0.66, -0.62],
      [0.08, 0.98, -0.86], [0.08, 0.86, -1.07], [0.075, 0.64, -1.1]];
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  const segments = animal === 'fox' ? 13 : 17, sides = 10;
  const geometry = new TubeGeometry(curve, segments, 1, sides, false);
  const position = geometry.getAttribute('position');
  const point = new Vector3();
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments, center = curve.getPointAt(t);
    const volume = Math.pow(Math.sin(Math.PI * t), animal === 'fox' ? 0.78 : 0.54);
    const radius = (0.095 * (1 - t) + (animal === 'fox' ? 0.216 : 0.270) * volume) * (1 - MathUtils.smoothstep(t, 0.85, 1) * 0.95);
    for (let j = 0; j <= sides; j++) {
      const i = ring * (sides + 1) + j;
      point.fromBufferAttribute(position, i).sub(center).multiplyScalar(Math.max(0.004, radius)).add(center);
      position.setXYZ(i, point.x, point.y, point.z);
    }
  }
  smoothWrappedNormals(geometry, segments, sides);
  return geometry;
}
const tails = { fox: tailShape('fox'), squirrel: tailShape('squirrel') };
const recoilTime = 0.54;
const up = new Vector3(0, 1, 0);

export class AnimalVisual {
  readonly root = new Group();
  readonly pose = joint(this.root, 'pose');
  private readonly head = joint(this.pose, 'head', 0, 1.008, 0.018);
  private readonly tail = joint(this.pose, 'tail', 0, 0.31, -0.18);
  private readonly arms: Group[] = [];
  private readonly ears: Group[] = [];
  private readonly away = new Vector3();
  private flinch = 0;

  constructor(readonly npc: NPC) {
    const { animal, at, angle } = npc;
    this.root.name = npc.id;
    this.root.position.set(at[0], 0.022, at[1]);
    this.root.rotation.y = angle;
    const { fur, pale, head, ear, earY } = styles[animal];
    const coat = characterCoat(animal);
    const add = (parent: Group, shape: typeof headShape, region: keyof NonNullable<typeof coat>, tint: number, x: number, y: number, z: number,
      scale: readonly [number, number, number]) => {
      const mesh = new Mesh(shape, paint(coat ? 0xffffff : tint, coat?.[region]));
      mesh.position.set(x, y, z); mesh.scale.set(...scale);
      parent.add(mesh);
    };
    add(this.pose, bodyShape, 'body', fur, 0, 0.43, 0, [0.329, 0.38, 0.268]);
    add(this.head, headShape, 'head', fur, 0, 0, 0, head);
    if (!coat) face(this.head, 0.18, -0.045, 0.35, pale, 0x80514b);
    for (const side of [-1, 1]) {
      const earJoint = joint(this.head, 'ear', side * (animal === 'rabbit' ? 0.192 : 0.30), 0.244, -0.038);
      add(earJoint, animal === 'rabbit' ? rabbitEarShape : earShape, 'ear', fur, 0, earY, 0, ear);
      this.ears.push(earJoint);
      const arm = joint(this.pose, 'arm', side * 0.256, 0.624, 0.021);
      add(arm, pawShape, 'paw', fur, 0, -0.132, 0.053, [0.112, 0.205, 0.105]);
      this.arms.push(arm);
      add(this.pose, pawShape, 'paw', fur, side * 0.127, 0.139, 0.047, [0.139, 0.215, 0.135]);
    }
    if (animal === 'rabbit') add(this.tail, pawShape, 'tail', pale, 0, -0.045, -0.12, [0.165, 0.151, 0.159]);
    else this.tail.add(new Mesh(tails[animal], paint(coat ? 0xffffff : fur, coat?.tail)));
    for (const group of [this.pose, this.head, ...this.ears, ...this.arms]) bake(group);
    this.update(0, 0);
  }

  reset() { this.flinch = 0; this.away.set(0, 0, 0); this.update(0, 0); }

  hit(x: number, z: number) {
    this.away.set(this.npc.at[0] - x, 0, this.npc.at[1] - z).normalize()
      .applyAxisAngle(up, -this.npc.angle);
    this.flinch = recoilTime;
  }

  update(dt: number, time: number) {
    this.flinch = Math.max(0, this.flinch - dt);
    const t = 1 - this.flinch / recoilTime;
    const recoil = MathUtils.smoothstep(t, 0, 0.19) * (1 - MathUtils.smoothstep(t, 0.24, 0.83));
    const brace = Math.sin(Math.PI * MathUtils.smoothstep(t, 0.20, 0.96));
    const hop = Math.sin(Math.PI * MathUtils.smoothstep(t, 0.05, 0.54));
    this.pose.position.set(this.away.x * 0.105 * recoil, 0.07 * hop - 0.053 * brace, this.away.z * 0.105 * recoil);
    this.pose.rotation.set(this.away.z * 0.20 * recoil, 0, -this.away.x * 0.19 * recoil);
    this.head.rotation.set(0.21 * brace - this.away.z * 0.23 * recoil, this.away.x * 0.30 * recoil,
      Math.sin(time * 1.7 + this.npc.angle) * 0.025 - this.away.x * 0.26 * recoil);
    this.ears.forEach((ear, i) => {
      ear.rotation.x = -0.52 * recoil + 0.19 * brace;
      ear.rotation.z = (i === 0 ? 1 : -1) * (0.20 + 0.25 * recoil);
    });
    this.arms.forEach((arm, i) => {
      arm.rotation.x = -0.39 * recoil - 0.15 * brace;
      arm.rotation.z = (i === 0 ? -1 : 1) * (0.44 + 0.38 * recoil);
    });
    this.tail.rotation.x = -0.28 * recoil + 0.12 * brace;
    this.tail.rotation.y = Math.sin(time * 1.55 + this.npc.angle) * 0.11 - this.away.x * 0.31 * recoil;
  }
}
