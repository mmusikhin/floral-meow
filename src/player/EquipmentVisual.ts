import { CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, MathUtils, Mesh, Quaternion, Shape, TorusGeometry, TubeGeometry, Vector3 } from 'three';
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
    const brow = Math.hypot(Math.abs(x) * r - 0.51, (y * r - 0.72) * 0.61, (z * r - 0.31) * 0.78) - 0.36;
    const cheek = (r - 1) * 0.77;
    const join = Math.max(0, 0.24 - Math.abs(cheek - brow));
    if (Math.min(cheek, brow) - join * join / 0.96 < 0) low = r;
    else high = r;
  }
  const height = y * low;
  return [x * low * (1 - 0.10 * height), height, z * low * (1 - 0.055 * height)];
});
const frogSkin = texture('Frog · rosy cheeks and cream bib', 128, (u, v) => {
  const x = Math.abs(Math.cos(u * Math.PI * 2)), y = Math.sin((v - 0.5) * Math.PI);
  const green = mix([143, 191, 74], [195, 226, 95], smooth(y, -0.5, 0.85));
  const bib = 1 - smooth(y + x * x * 0.77, -0.15, -0.035);
  const base = mix(green, [255, 242, 188], bib);
  if (u > 0.5) return base;
  const cheek = 1 - smooth(Math.hypot((x - 0.63) * 1.16, y - 0.115), 0.08, 0.25);
  return mix(base, [255, 153, 131], cheek * 0.94);
});
const bead = sculptSphere(8, 5, (x, y, z) => [x, y, z]);
const toeShape = sculptSphere(10, 6, (x, y, z) => [x, y, z]);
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
    spot(frog, 0x94c34d, 0, 0.25, -0.06, 0.44, 0.249, 0.513, frogLimb);
    const cheeks = new Mesh(frogFace, paint(0xffffff, frogSkin));
    cheeks.position.set(0, 0.295, 0.396);
    cheeks.scale.set(0.463, 0.289, 0.363);
    frog.add(cheeks);
    const smile = new CatmullRomCurve3([
      new Vector3(-0.044, 0.39, 0.733), new Vector3(-0.03, 0.366, 0.747),
      new Vector3(0, 0.357, 0.752), new Vector3(0.03, 0.366, 0.747), new Vector3(0.044, 0.39, 0.733),
    ]);
    const cocoa = 0x4b2d23;
    frog.add(new Mesh(new TubeGeometry(smile, 10, 0.009, 5), paint(cocoa)));
    for (const side of [-1, 1]) {
      spot(frog, cocoa, side * 0.044, 0.39, 0.733, 0.009, 0.009, 0.009);
      const eye = part(frog, 'ball', 0x39211b, side * 0.231, 0.487, 0.643, 0.096, 0.097, 0.066);
      eye.rotation.y = side * 0.28;
      spot(frog, 0xfffbee, side * 0.211, 0.526, 0.703, 0.024, 0.024, 0.012, toeShape);
      spot(frog, 0xffead9, side * 0.279, 0.461, 0.688, 0.012, 0.012, 0.008);
      const front = joint(frog, 'front-leg', side * 0.264, 0.19, 0.388);
      spot(front, 0x9aca52, 0, -0.071, 0.026, 0.108, 0.107, 0.19, frogLimb).rotation.x = 0.39;
      for (const toe of [-1, 1]) {
        spot(front, 0xb4da60, toe * 0.052, -0.135, 0.18 - toe * side * 0.015, 0.064, 0.059, 0.084, toeShape);
      }
      bake(front);
      this.frontLegs.push(front);
      const leg = joint(frog, 'hind-leg', side * 0.345, 0.22, -0.25);
      spot(leg, 0x98c74f, side * 0.038, 0.006, -0.035, 0.185, 0.19, 0.258, frogLimb).rotation.y = side * 0.36;
      spot(leg, 0xa2cd54, side * 0.101, -0.14, 0.076, 0.109, 0.071, 0.205, frogLimb).rotation.y = side * 0.37;
      for (const toe of [-1, 1]) {
        spot(leg, 0xb0d95b, side * (0.134 + toe * 0.045), -0.165, 0.242 - toe * 0.02, 0.059, 0.052, 0.082);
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
    // Cork grip, lacquered bamboo, brass guides and a side-mounted reel, baked together.
    const teal = 0x20665f, brass = 0xf6bd60, cork = 0xd69555;
    const axis = new Vector3(0, 0.87, 0.49);
    const grip = (from: number, to: number, radius: number, color: number) =>
      branch(rod, color, axis.clone().multiplyScalar(from), axis.clone().multiplyScalar(to), radius);
    grip(-0.19, 0.31, 0.045, cork);
    grip(-0.19, -0.145, 0.052, teal);
    grip(0.134, 0.292, 0.05, teal);
    for (const t of [-0.145, 0.135, 0.266, 0.306]) grip(t, t + 0.016, 0.053, brass);

    const center = axis.clone().multiplyScalar(0.215);
    const spool = (x: number, radius: number, length: number, color: number) => {
      part(rod, 'cylinder', color, x, center.y, center.z, radius, length, radius).rotation.z = Math.PI / 2;
    };
    spool(-0.065, 0.102, 0.032, teal);
    spool(-0.103, 0.074, 0.048, 0xffe6af);
    spool(-0.133, 0.099, 0.018, brass);
    spool(-0.145, 0.079, 0.012, teal);
    spool(-0.158, 0.037, 0.026, brass);
    part(rod, 'box', 0x704831, -0.176, center.y - 0.03, center.z, 0.02, 0.09, 0.027);
    part(rod, 'cylinder', cork, -0.201, center.y - 0.064, center.z, 0.023, 0.052, 0.023).rotation.z = Math.PI / 2;

    const cane = new CatmullRomCurve3([axis.clone().multiplyScalar(0.31),
      new Vector3(-0.055, 0.56, 0.36), new Vector3(-0.119, 0.795, 0.61), new Vector3(-0.19, 0.96, 0.88)]);
    const taper = (t: number) => 0.031 - 0.019 * t;
    let thread = new Vector3(-0.104, center.y, center.z + 0.073);
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, tip = cane.getPoint(t), tangent = cane.getTangent(t);
      const shaft = branch(rod, i < 4 ? 0xc07d3b : 0xe7a857, cane.getPoint(t - 1 / 6), tip, 1);
      shaft.geometry = new CylinderGeometry(taper(t), taper(t - 1 / 6), 1.014, 8);
      if (i % 2) continue;
      branch(rod, teal, tip.clone().addScaledVector(tangent, -0.056), tip, taper(t) + 0.006);
      branch(rod, brass, tip, tip.clone().addScaledVector(tangent, 0.013), taper(t) + 0.007);
      const guide = new Mesh(new TorusGeometry(0.021, 0.006, 4, 8), paint(brass));
      guide.position.copy(tip);
      guide.position.x -= taper(t) + 0.023;
      guide.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), tangent);
      rod.add(guide);
      branch(rod, 0xe4ddbb, thread, guide.position, 0.003);
      thread = guide.position;
    }
    this.rodTip = joint(rod, 'rod-tip', thread.x, thread.y, thread.z);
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
    // Sweep the tip past the outside of the headphone cup on the backswing.
    const outward = MathUtils.smoothstep(-castAngle, 0.18, 0.92);
    this.models.rod.rotation.set(castAngle, castAngle * 0.13, 0.12 + outward * 0.62);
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

