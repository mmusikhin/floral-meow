import { CatmullRomCurve3, Group, MathUtils, Mesh, TubeGeometry, Vector3 } from 'three';
import type { Animal, NPC } from '../content/types';
import { bake } from './Batch';
import { characterCoat, plushHead } from './CharacterCoats';
import { face, joint, paint, sculptSphere } from './Models';
import { smoothWrappedNormals } from './SurfaceGeometry';

const styles = {
  fox: { fur: 0xce784a, pale: 0xf4c9a5, head: [0.495, 0.385, 0.42], ear: [0.178, 0.266, 0.124], earY: 0.123 },
  rabbit: { fur: 0xebc9b9, pale: 0xf8ded1, head: [0.474, 0.388, 0.411], ear: [0.168, 0.329, 0.135], earY: 0.208 },
  squirrel: { fur: 0xc68158, pale: 0xf0c49d, head: [0.478, 0.377, 0.413], ear: [0.163, 0.236, 0.12], earY: 0.145 },
} as const;
const heads = { fox: plushHead('fox'), rabbit: plushHead('rabbit'), squirrel: plushHead('squirrel') };
const armShape = sculptSphere(10, 7, (x, y, z) => [x * (1 - 0.13 * y), y, z]);
const bodyShape = sculptSphere(14, 10, (x, y, z) => [
  x * (1 - y * 0.16), y + 0.125 * MathUtils.smoothstep(-y, 0.61, 1), z * (1 - y * 0.08),
]);
const pawShape = sculptSphere(10, 7, (x, y, z) => [
  x * (1 - 0.16 * y), y < -0.58 ? -0.58 + (y + 0.58) * 0.23 : y, z,
]);
const earShape = sculptSphere(10, 8, (x, y, z) => [
  x * (1 - 0.46 * y) + 0.05 * y * y, y, z * (1 - 0.33 * y) + 0.095 * y,
]);

const rabbitEarShape = sculptSphere(10, 8, (x, y, z) => [x * (1 - 0.12 * y), y, z]);

function tailShape(animal: Exclude<Animal, 'rabbit'>) {
  const fox = animal === 'fox';
  const points = fox
    ? [[0, 0], [-0.025, -0.212], [0.054, -0.41], [0.23, -0.545], [0.408, -0.603]]
    : [[0, 0], [-0.048, -0.22], [0.05, -0.4], [0.392, -0.423], [0.583, -0.56],
      [0.56, -0.787], [0.394, -0.895], [0.215, -0.884]];
  const curve = new CatmullRomCurve3(points.map(([y, z]) => new Vector3(0, y, z)));
  const segments = fox ? 14 : 22, sides = 12;
  const geometry = new TubeGeometry(curve, segments, 1, sides, false);
  const position = geometry.getAttribute('position');
  // Finish the squirrel's curl with a hemisphere in the final tangent plane.
  const capStart = fox ? segments : segments - 5;
  for (let ring = 0; ring <= segments; ring++) {
    const t = Math.min(ring, capStart) / segments;
    const center = curve.getPointAt(t), tangent = curve.getTangentAt(t);
    const cap = Math.max(0, ring - capStart) * Math.PI / 10;
    const width = 0.166 + 0.09 * MathUtils.smoothstep(t, 0, 0.58);
    const radius = fox
      ? 0.115 * (1 - t) + 0.207 * Math.sin(Math.PI * t) ** 0.63
      : width * Math.cos(cap);
    center.addScaledVector(tangent, width * Math.sin(cap));
    for (let j = 0; j <= sides; j++) {
      const angle = j * Math.PI * 2 / sides;
      const offset = radius * Math.sin(angle);
      position.setXYZ(ring * (sides + 1) + j, radius * Math.cos(angle),
        center.y - offset * tangent.z, center.z + offset * tangent.y);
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
    const add = (parent: Group, shape: typeof pawShape, region: keyof NonNullable<typeof coat>, tint: number, x: number, y: number, z: number,
      scale: readonly [number, number, number]) => {
      const mesh = new Mesh(shape, paint(coat ? 0xffffff : tint, coat?.[region]));
      mesh.position.set(x, y, z); mesh.scale.set(...scale);
      parent.add(mesh);
    };
    add(this.pose, bodyShape, 'body', fur, 0, 0.42, 0, [0.302, 0.325, 0.259]);
    add(this.head, heads[animal], 'head', fur, 0, 0, 0, head);
    if (!coat) face(this.head, 0.18, -0.045, 0.35, pale, 0x80514b);
    for (const side of [-1, 1]) {
      const earJoint = joint(this.head, 'ear', side * (animal === 'rabbit' ? 0.184 : 0.285), 0.214, -0.038);
      add(earJoint, animal === 'rabbit' ? rabbitEarShape : earShape, 'ear', fur, 0, earY, 0, ear);
      this.ears.push(earJoint);
      const arm = joint(this.pose, 'arm', side * 0.234, 0.626, 0.015);
      add(arm, armShape, 'paw', fur, 0, -0.132, 0.046, [0.107, 0.185, 0.106]);
      this.arms.push(arm);
      add(this.pose, pawShape, 'paw', fur, side * 0.144, 0.14, 0.008, [0.137, 0.208, 0.158]);
    }
    if (animal === 'rabbit') add(this.tail, armShape, 'tail', pale, 0, -0.055, -0.136, [0.134, 0.139, 0.14]);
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
    const phase = time * 2.45 + this.npc.angle;
    this.head.position.y = 1.008 + 0.011 * Math.sin(phase);
    this.head.rotation.set(0.21 * brace - this.away.z * 0.23 * recoil, this.away.x * 0.30 * recoil,
      Math.sin(time * 1.7 + this.npc.angle) * 0.025 - this.away.x * 0.26 * recoil);
    this.ears.forEach((ear, i) => {
      const twitch = Math.max(0, Math.sin(phase * 0.51 + i * 0.27)) ** 22;
      ear.rotation.x = -0.52 * recoil + 0.19 * brace + 0.14 * twitch;
      ear.rotation.z = (i === 0 ? 1 : -1) * ((this.npc.animal === 'rabbit' ? 0.115 : 0.20) + 0.25 * recoil + 0.075 * twitch);
    });
    this.arms.forEach((arm, i) => {
      arm.rotation.x = -0.39 * recoil - 0.15 * brace;
      arm.rotation.z = (i === 0 ? -1 : 1) * (0.44 + 0.38 * recoil);
    });
    this.tail.rotation.x = -0.28 * recoil + 0.12 * brace;
    this.tail.rotation.y = Math.sin(time * 1.55 + this.npc.angle) * 0.11 - this.away.x * 0.31 * recoil;
  }
}
