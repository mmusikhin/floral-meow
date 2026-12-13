import { ExtrudeGeometry, MathUtils, Mesh, Quaternion, Shape, Vector3 } from 'three';
import type { Group } from 'three';
import { shieldPose } from '../content/equipment';
import type { Equipment } from '../content/equipment';
import { bake } from '../world/Batch';
import { branch, joint, paint, part, sculptSphere } from '../world/Models';
import { mix, smooth, surfaces, texture } from '../world/Textures';
import { projectSurface } from '../world/SurfaceGeometry';

const bladeAxis = new Vector3(0, 1, 0);
export const pogoPedalTop = 0.188;
const swordPose = [
  { at: 0, armPitch: -1.28, armRoll: -0.71, bladeYaw: -0.84, bladePitch: 0.36 },
  { at: 0.12, armPitch: -1.50, armRoll: -0.32, bladeYaw: 0, bladePitch: 0.13 },
  { at: 0.33, armPitch: -1.52, armRoll: 0.22, bladeYaw: 0.88, bladePitch: -0.29 },
  { at: 1, armPitch: -0.92, armRoll: -0.47, bladeYaw: -0.24, bladePitch: 0.88 },
] as const;

export function swordMotion(progress: number) {
  const next = swordPose.findIndex(pose => pose.at > progress);
  if (next < 1) return swordPose.at(-1)!;
  const from = swordPose[next - 1], to = swordPose[next];
  const blend = MathUtils.smoothstep(progress, from.at, to.at);
  return { armPitch: MathUtils.lerp(from.armPitch, to.armPitch, blend),
    armRoll: MathUtils.lerp(from.armRoll, to.armRoll, blend),
    bladeYaw: MathUtils.lerp(from.bladeYaw, to.bladeYaw, blend),
    bladePitch: MathUtils.lerp(from.bladePitch, to.bladePitch, blend) };
}

function carvedWood(root: Group, outline: readonly (readonly [number, number])[], color: number, z: number,
  depth: number, bevel: number, scale = 1) {
  const shape = new Shape();
  outline.forEach(([x, y], i) => i ? shape.lineTo(x * scale, y * scale) : shape.moveTo(x * scale, y * scale));
  shape.closePath();
  const geometry = projectSurface(new ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  }));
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

// Raise both brows out of the same surface so the cheeks meet the eyes without a seam.
const frogFace = sculptSphere(32, 20, (x, y, z) => {
  // Sample the smooth union of the face and the rounded eye sockets just once at startup.
  let low = 1, high = 1.65;
  for (let i = 0; i < 10; i++) {
    const r = (low + high) / 2;
    const brow = Math.hypot(Math.abs(x) * r - 0.51, (y * r - 0.66) * 0.565, (z * r - 0.27) * 0.77) - 0.35;
    const cheek = (r - 1) * 0.77;
    const join = Math.max(0, 0.18 - Math.abs(cheek - brow));
    if (Math.min(cheek, brow) - join * join / 0.72 < 0) low = r;
    else high = r;
  }
  return [x * low, y * low, z * low];
});
const frogSkin = texture('Frog · cheeks and smile', 128, (u, v) => {
  const x = Math.abs(Math.cos(u * Math.PI * 2)), y = Math.sin((v - 0.5) * Math.PI);
  const green = mix([139, 184, 104], [179, 209, 126], smooth(y, -0.15, 0.92));
  const base = mix([255, 234, 183], green, smooth(y + x * 0.11, -0.35, -0.19));
  if (u > 0.5) return base;
  const cheek = Math.exp(-((x - 0.59) ** 2 * 51 + (y - 0.006) ** 2 * 48));
  const smile = Math.abs(y + 0.105 - 1.52 * x * x);
  const nose = Math.hypot((x - 0.125) * 1.38, y - 0.175);
  const ink = Math.max(1 - smooth(nose, 0.029, 0.066),
    (1 - smooth(x, 0.24, 0.307)) * (1 - smooth(smile, 0.02, 0.075)));
  return mix(mix(base, [248, 155, 116], cheek), [90, 62, 50], ink);
});
const bead = sculptSphere(8, 5, (x, y, z) => [x, y, z]);
const frogLimb = sculptSphere(12, 8, (x, y, z) => [x, y, z]);

export class EquipmentVisual {
  private readonly models: Record<Equipment, Group>;
  private readonly hindLegs: Group[] = [];
  private readonly frontLegs: Group[] = [];
  private readonly swordDirection = new Vector3();
  private readonly swordRotation = new Quaternion();
  readonly rodTip: Group;

  constructor(body: Group, mounts: Group, private readonly swordGrip: Group) {
    const sword = joint(swordGrip, 'sword');
    part(sword, 'cylinder', 0x8f583c, 0, 0, 0, 0.034, 0.25, 0.034, surfaces.wood);
    part(sword, 'box', 0xb88453, 0, 0.145, 0, 0.235, 0.055, 0.087, surfaces.wood);
    carvedWood(sword, [[-0.067, 0.14], [0.067, 0.14], [0.068, 0.75], [0, 0.87], [-0.068, 0.75]],
      0xdab27c, -0.028, 0.056, 0.014);
    part(sword, 'cylinder', 0xa27352, 0, -0.129, 0, 0.048, 0.029, 0.045, surfaces.wood);

    const shield = joint(body, 'shield', shieldPose.x, shieldPose.y, shieldPose.z);
    shield.rotation.set(-0.08, shieldPose.yaw, -0.14);
    const outline = [[-shieldPose.halfWidth, 0.24], [-0.237, 0.35], [0.237, 0.35], [shieldPose.halfWidth, 0.24],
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
    const spot = (parent: Group, tint: number, x: number, y: number, z: number, w: number, h: number, d: number, shape = bead) => {
      const mesh = new Mesh(shape, paint(tint));
      mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
      parent.add(mesh);
      return mesh;
    };
    part(frog, 'ball', 0x8db768, 0, 0.25, -0.075, 0.44, 0.252, 0.54);
    part(frog, 'ball', 0xffe6ae, 0, 0.163, 0.24, 0.325, 0.143, 0.325);
    const cheeks = new Mesh(frogFace, paint(0xffffff, frogSkin));
    cheeks.position.set(0, 0.325, 0.408);
    cheeks.scale.set(0.463, 0.261, 0.357);
    frog.add(cheeks);
    for (const side of [-1, 1]) {
      const eye = part(frog, 'ball', 0x58414a, side * 0.232, 0.511, 0.637, 0.088, 0.091, 0.071);
      eye.rotation.y = side * 0.21;
      spot(frog, 0xf3dcce, side * 0.215, 0.538, 0.704, 0.014, 0.014, 0.007);
      spot(frog, 0xb9d582, side * 0.17, 0.315, -0.548, 0.069, 0.043, 0.035);
      spot(frog, 0xb9d582, side * 0.068, 0.352, -0.559, 0.031, 0.024, 0.016);
      const front = joint(frog, 'front-leg', side * 0.32, 0.19, 0.37);
      spot(front, 0x99c172, -side * 0.013, -0.066, 0.026, 0.096, 0.112, 0.187, frogLimb).rotation.x = 0.39;
      for (const toe of [-1, 0, 1]) {
        spot(front, 0xb6d583, toe * 0.072, -0.15, 0.178 - Math.abs(toe) * 0.025, 0.047, 0.04, 0.08);
      }
      bake(front);
      this.frontLegs.push(front);
      const leg = joint(frog, 'hind-leg', side * 0.345, 0.22, -0.25);
      spot(leg, 0x87b067, side * 0.038, 0, -0.035, 0.173, 0.174, 0.251, frogLimb).rotation.y = side * 0.36;
      spot(leg, 0xa1c370, side * 0.115, -0.145, 0.045, 0.109, 0.069, 0.205, frogLimb).rotation.y = side * 0.37;
      for (const toe of [-1, 0, 1]) {
        spot(leg, 0xb6d583, side * (0.157 + toe * 0.063), -0.17, 0.193 - toe * 0.032, 0.045, 0.038, 0.071);
      }
      bake(leg);
      this.hindLegs.push(leg);
    }

    const pogo = joint(mounts, 'pogo', 0, 0, 0.36);
    part(pogo, 'cylinder', 0x888c78, 0, 0.375, 0, 0.037, 0.70, 0.037);
    part(pogo, 'cylinder', 0xb0665a, 0, 0.72, 0, 0.038, 0.60, 0.038).rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      part(pogo, 'cylinder', 0x52584d, side * 0.29, 0.72, 0, 0.052, 0.11, 0.052).rotation.z = Math.PI / 2;
      part(pogo, 'box', 0xa15c53, side * 0.18, pogoPedalTop - 0.026, -0.035, 0.293, 0.052, 0.26);
    }
    part(pogo, 'cylinder', 0x444f43, 0, 0.021, 0, 0.06, 0.043, 0.06);
    for (let i = 0; i < 4; i++) {
      part(pogo, 'ring', 0xe2ba74, 0, 0.053 + i * 0.027, 0, 0.058, 0.058, 0.13).rotation.x = Math.PI / 2;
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

  update(item: Equipment | null | undefined, sword: ReturnType<typeof swordMotion> | undefined,
    hop: number, landing: number, step: number, rise: number, castAngle: number) {
    for (const key of Object.keys(this.models) as Equipment[]) this.models[key].visible = key === item;
    if (sword) {
      const horizontal = Math.cos(sword.bladePitch);
      this.swordDirection.set(Math.sin(sword.bladeYaw) * horizontal, Math.sin(sword.bladePitch),
        Math.cos(sword.bladeYaw) * horizontal);
      this.swordRotation.setFromUnitVectors(bladeAxis, this.swordDirection);
      this.models.sword.quaternion.copy(this.swordGrip.parent!.quaternion).invert().multiply(this.swordRotation);
    }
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

