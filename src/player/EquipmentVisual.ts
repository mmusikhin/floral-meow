import { ExtrudeGeometry, MathUtils, Mesh, Shape, Vector3 } from 'three';
import type { Group } from 'three';
import type { Equipment } from '../content/equipment';
import { bake } from '../world/Batch';
import { branch, joint, paint, part } from '../world/Models';
import { surfaces } from '../world/Textures';

function carvedWood(root: Group, outline: readonly (readonly [number, number])[], color: number, z: number,
  depth: number, bevel: number, scale = 1) {
  const shape = new Shape();
  outline.forEach(([x, y], i) => i ? shape.lineTo(x * scale, y * scale) : shape.moveTo(x * scale, y * scale));
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  const model = new Mesh(geometry, paint(color, surfaces.wood));
  model.position.z = z;
  root.add(model);
}

export function rodCastAngle(progress: number | null) {
  if (progress === null) return 0;
  const drawback = MathUtils.smoothstep(progress, 0, 0.28) - MathUtils.smoothstep(progress, 0.28, 0.54);
  const forward = MathUtils.smoothstep(progress, 0.30, 0.52) - MathUtils.smoothstep(progress, 0.56, 1);
  return -0.95 * drawback + 0.82 * forward;
}

export function rodReelAngle(progress: number | null) {
  if (progress === null) return 0;
  const lift = MathUtils.smoothstep(progress, 0, 0.19);
  const lower = MathUtils.smoothstep(progress, 0.53, 1);
  return -1.02 * lift * (1 - lower) + Math.sin(progress * Math.PI * 5) * 0.10 * Math.sin(progress * Math.PI);
}

export class EquipmentVisual {
  private readonly models: Record<Equipment, Group>;
  private readonly hindLegs: Group[] = [];
  private readonly frontLegs: Group[] = [];
  readonly rodTip: Group;

  constructor(body: Group, mounts: Group) {
    const sword = joint(body, 'sword', -0.35, 0.47, 0.34);
    part(sword, 'box', 0x8f583c, 0, 0, 0, 0.090, 0.25, 0.08, surfaces.wood);
    part(sword, 'box', 0xb88453, 0, 0.145, 0, 0.31, 0.067, 0.117, surfaces.wood);
    carvedWood(sword, [[-0.067, 0.14], [0.067, 0.14], [0.068, 0.75], [0, 0.87], [-0.068, 0.75]],
      0xdab27c, -0.033, 0.066, 0.01);
    part(sword, 'box', 0xa27352, 0, -0.131, 0, 0.105, 0.034, 0.08, surfaces.wood);

    const shield = joint(body, 'shield', 0.43, 0.53, 0.34);
    shield.rotation.set(-0.08, 0.52, -0.14);
    const outline = [[-0.337, 0.24], [-0.237, 0.35], [0.237, 0.35], [0.337, 0.24],
      [0.29, -0.14], [0.18, -0.32], [0, -0.435], [-0.18, -0.32], [-0.29, -0.14]] as const;
    carvedWood(shield, outline, 0xd7b383, -0.08, 0.098, 0.021);
    carvedWood(shield, outline, 0xb87b4b, 0.027, 0.02, 0.01, 0.84);
    for (const x of [-0.084, 0.084]) part(shield, 'box', 0x9a633d, x, 0, 0.057, 0.013, 0.54, 0.012);
    for (const x of [-0.22, 0.22]) {
      part(shield, 'ball', 0xefcc91, x, 0.18, 0.054, 0.028, 0.028, 0.022);
      part(shield, 'ball', 0x815137, x * 0.7, -0.13, -0.104, 0.08, 0.036, 0.03);
      part(shield, 'ball', 0x815137, x * 0.7, 0.09, -0.104, 0.08, 0.036, 0.03);
      part(shield, 'box', 0x885f41, x * 0.7, -0.02, -0.132, 0.075, 0.23, 0.041);
    }
    part(shield, 'ball', 0xe7bd7d, 0, -0.01, 0.062, 0.075, 0.067, 0.038);

    const frog = joint(mounts, 'frog');
    part(frog, 'ball', 0x79a454, 0, 0.25, -0.075, 0.44, 0.252, 0.54, surfaces.leaves);
    part(frog, 'ball', 0xb9cc89, 0, 0.164, 0.27, 0.323, 0.135, 0.326);
    part(frog, 'ball', 0x88ae60, 0, 0.32, 0.384, 0.396, 0.208, 0.315, surfaces.leaves);
    part(frog, 'ball', 0xaccc7f, 0, 0.287, 0.546, 0.338, 0.125, 0.19);
    part(frog, 'ball', 0x546a47, 0, 0.265, 0.721, 0.197, 0.018, 0.015);
    for (const side of [-1, 1]) {
      part(frog, 'ball', 0x74994b, side * 0.261, 0.487, 0.426, 0.147, 0.144, 0.134);
      part(frog, 'ball', 0xe8dda2, side * 0.264, 0.510, 0.529, 0.095, 0.096, 0.058);
      part(frog, 'ball', 0x354531, side * 0.270, 0.515, 0.570, 0.051, 0.062, 0.031);
      part(frog, 'ball', 0xf2edd4, side * 0.268 + 0.015, 0.545, 0.599, 0.016, 0.016, 0.009);
      const front = joint(frog, 'front-leg', side * 0.32, 0.19, 0.37);
      part(front, 'ball', 0x779952, 0, -0.075, 0.026, 0.087, 0.115, 0.19).rotation.x = 0.28;
      this.frontLegs.push(front);
      const leg = joint(frog, 'hind-leg', side * 0.345, 0.22, -0.25);
      part(leg, 'ball', 0x759951, side * 0.038, 0, -0.035, 0.169, 0.155, 0.25).rotation.y = side * 0.36;
      part(leg, 'ball', 0xa1b873, side * 0.12, -0.147, 0.045, 0.125, 0.066, 0.213).rotation.y = side * 0.37;
      bake(leg);
      this.hindLegs.push(leg);
    }

    const pogo = joint(body, 'pogo', 0, 0, 0.25);
    part(pogo, 'cylinder', 0x888c78, 0, 0.389, 0, 0.035, 0.75, 0.035);
    part(pogo, 'box', 0xb0665a, 0, 0.753, 0, 0.49, 0.066, 0.077);
    part(pogo, 'box', 0xa15c53, 0, 0.178, 0, 0.49, 0.048, 0.099);
    part(pogo, 'cylinder', 0x444f43, 0, 0.013, 0, 0.06, 0.06, 0.06);
    for (let i = 0; i < 4; i++) {
      part(pogo, 'ring', 0xe2ba74, 0, 0.23 + i * 0.042, 0, 0.066, 0.066, 0.18).rotation.x = Math.PI / 2;
    }

    const rod = joint(body, 'fishing-rod', -0.34, 0.47, 0.27);
    const pole = [[0, -0.16, -0.07], [0, 0.27, 0.16], [-0.07, 0.68, 0.49], [-0.19, 0.96, 0.88]] as const;
    for (let i = 1; i < pole.length; i++) branch(rod, [0x8f5c41, 0xba8b5b, 0xd2a875][i - 1],
      new Vector3(...pole[i - 1]), new Vector3(...pole[i]), [0.052, 0.032, 0.017][i - 1]);
    part(rod, 'cylinder', 0xa4754d, 0.05, 0.20, 0.072, 0.085, 0.081, 0.085).rotation.z = Math.PI / 2;
    part(rod, 'ball', 0xead2a4, 0.10, 0.20, 0.072, 0.028, 0.041, 0.041);
    this.rodTip = joint(rod, 'rod-tip', ...pole[3]);
    this.models = { sword, shield, frog, pogo, rod };
    for (const model of Object.values(this.models)) { bake(model); model.visible = false; }
  }

  update(item: Equipment | null | undefined, swing: number, hop: number, landing: number, step: number, rise: number, castAngle: number) {
    for (const key of Object.keys(this.models) as Equipment[]) this.models[key].visible = key === item;
    this.models.sword.rotation.set(0.48 + 0.95 * swing, -0.07 + swing * 0.54, 0.91 - 1.64 * swing);
    this.models.rod.rotation.set(castAngle, castAngle * 0.13, -castAngle * 0.12);
    if (item !== 'frog') return;
    const frog = this.models.frog;
    frog.position.y = rise;
    frog.rotation.set(-hop * 0.105, 0, step * 0.066);
    frog.scale.y = 1 - landing * 0.19;
    this.hindLegs.forEach((leg, i) => {
      const stride = i === 0 ? step : -step;
      leg.rotation.x = -hop * 0.69 + landing * 0.36 + stride * 0.58;
      leg.position.y = 0.22 + Math.max(0, stride) * 0.085;
      this.frontLegs[i].rotation.x = hop * 0.34 - stride * 0.68;
      this.frontLegs[i].position.y = 0.19 + Math.max(0, -stride) * 0.065;
    });
  }
}

