import { BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Float32BufferAttribute, Group,
  MathUtils, Mesh, MeshPhongMaterial, Path, Shape, TubeGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import { bloom, branch, face, joint, paint, part, sculptSphere } from '../world/Models';
import { bake } from '../world/Batch';
import { movement, STEP, tripTiming } from '../game/GameConfig';
import type { Resources } from '../core/Resources';
import { EquipmentVisual, pogoPedalTop, rodCastAngle, rodReelAngle, swordMotion } from './EquipmentVisual';
import type { FlowerKind, Point } from '../content/types';
import type { Accessory, Equipment } from '../content/equipment';
import { swingDuration } from './PlayerController';
import type { PlayerController } from './PlayerController';
import { characterCoat, plushArm, plushBody, plushFoot, plushHead } from '../world/CharacterCoats';
import { smoothWrappedNormals } from '../world/SurfaceGeometry';

const headGeometry = plushHead('cat');
const earGeometry = sculptSphere(10, 8, (x, y, z) => [x * (1 - y * 0.49), y, z]);
const petalGeometry = sculptSphere(9, 6, (x, y, z) => [x, y, z]);
const brush = new CatmullRomCurve3([
  new Vector3(0, 0, 0), new Vector3(0, -0.042, -0.15), new Vector3(0, -0.084, -0.305),
  new Vector3(0.018, -0.046, -0.483), new Vector3(0.036, 0.045, -0.559),
  new Vector3(0.046, 0.152, -0.585),
]);
const tailRings = 16, tailSides = 10;
const tailGeometry = new TubeGeometry(brush, tailRings, 0.113, tailSides, false);
const tailPositions = tailGeometry.getAttribute('position'), tailPoint = new Vector3();
for (let ring = 0; ring <= tailRings; ring++) {
  const t = ring / tailRings, center = brush.getPointAt(t);
  const cap = MathUtils.clamp((t - 0.81) / 0.19, 0, 1);
  const width = (0.72 + 0.28 * MathUtils.smoothstep(t, 0, 0.22)) * Math.sqrt(Math.max(0.0001, 1 - cap ** 2));
  for (let side = 0; side <= tailSides; side++) {
    const i = ring * (tailSides + 1) + side;
    tailPoint.fromBufferAttribute(tailPositions, i).lerp(center, 1 - width);
    tailPositions.setXYZ(i, tailPoint.x, tailPoint.y, tailPoint.z);
  }
}
smoothWrappedNormals(tailGeometry, tailRings, tailSides);
const cupGeometry = sculptSphere(16, 12, (x, y, z) => [x * (1 - 0.11 * y), y, z * (1 - 0.075 * y)]);

function lensOutline<T extends Path>(path: T, width = 1, height = width) {
  const x = (n: number) => 0.245 + (n - 0.245) * width;
  const y = (n: number) => -0.069 + (n + 0.069) * height;
  path.moveTo(x(0.030), y(0.017));
  path.bezierCurveTo(x(0.106), y(0.063), x(0.316), y(0.113), x(0.447), y(0.071));
  path.quadraticCurveTo(x(0.479), y(0.061), x(0.476), y(0.027));
  path.bezierCurveTo(x(0.468), y(-0.049), x(0.437), y(-0.147), x(0.391), y(-0.181));
  path.bezierCurveTo(x(0.340), y(-0.220), x(0.168), y(-0.230), x(0.110), y(-0.180));
  path.bezierCurveTo(x(0.064), y(-0.142), x(0.039), y(-0.063), x(0.030), y(0.017));
  return path;
}

function wrapLens(geometry: BufferGeometry, depth: number) {
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) * 0.84, y = positions.getY(i) * 0.76 - 0.042;
    // Give the raised muzzle clearance while keeping the hinges against the temples.
    const wrap = (x / 0.41) ** 2;
    positions.setXYZ(i, x, y, positions.getZ(i) + depth + 0.044 - 0.189 * wrap + 0.025 * y);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function curvedLens() {
  const steps = 40, rings = 4;
  const outline = lensOutline(new Path(), 0.93, 0.91).getSpacedPoints(steps).slice(0, steps);
  const vertices = [0.245, -0.069, 0.014], triangles: number[] = [];
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    for (const [i, point] of outline.entries()) {
      vertices.push(MathUtils.lerp(0.245, point.x, t), MathUtils.lerp(-0.069, point.y, t), 0.014 * (1 - t * t));
      const start = 1 + (ring - 1) * steps;
      const a = start + i, b = start + (i + 1) % steps;
      if (ring === 1) triangles.push(0, b, a);
      else triangles.push(a - steps, b, a, a - steps, b - steps, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(triangles);
  return wrapLens(geometry, 0.439);
}

const frameShape = lensOutline(new Shape());
frameShape.holes.push(lensOutline(new Path(), 0.89, 0.86));
const shadeFrame = wrapLens(new ExtrudeGeometry(frameShape, {
  depth: 0.020, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 1, curveSegments: 6,
}), 0.420);
const shadeLens = curvedLens();
const lensMaterial = new MeshPhongMaterial({ color: 0x171b26, specular: 0x8c94ad, shininess: 39 });
const pawsStanding = [[0.143, 0.177, 0.085], [0.238, 0.592, 0.025]] as const;
const pawsSeated = [[0.267, 0.112, 0.162], [0.238, 0.46, 0.19]] as const;
const pawsOnPogo = [[0.18, 0.177, 0.287], [0.271, 0.587, 0.145]] as const;


export class PlayerVisual {
  readonly root = new Group();
  private readonly model = joint(this.root, 'cat');
  private readonly mounts = joint(this.root, 'mount');
  private frogPace = 0;
  private readonly held: EquipmentVisual;
  private readonly body = joint(this.model, 'body');
  private readonly head = joint(this.model, 'head', 0, 0.985, 0.037);
  private readonly tail = joint(this.model, 'tail', 0, 0.4, -0.13);
  private readonly headphones = joint(this.head, 'headphones');
  private readonly shades = joint(this.head, 'sunglasses');
  private readonly bow = joint(this.head, 'ribbon-bow', 0.278, 0.287, 0.256);
  private readonly paws: Group[] = [];
  private readonly landingTorso: Mesh[];
  private readonly landingHead: Mesh[];
  private readonly landingPaws: Mesh[];
  private readonly groundContact = new Vector3();
  private readonly flower = joint(this.model, 'held-flower', -0.34, 0.41, 0.28);
  private readonly flowerHeads: Group[] = [];
  private gaitPace = 0;
  private tailPhase = 0;
  private proneSlide: number | undefined;
  private customHeadphones?: Object3D;
  private visibility = 1;
  private gatherTime = 1;
  private gatherSide = 0;

  constructor() {
    const ivory = 0xffe9df;
    const coat = characterCoat('cat');
    const fur = (part: keyof NonNullable<typeof coat>) => paint(coat ? 0xffffff : 0xa08075, coat?.[part]);
    const body = new Mesh(plushBody, fur('body'));
    body.position.y = 0.39;
    body.scale.set(0.298, 0.348, 0.266);
    this.body.add(body);
    const head = new Mesh(headGeometry, fur('head'));
    head.scale.set(0.488, 0.403, 0.407);
    this.head.add(head);
    if (!coat) face(this.head, 0.175, -0.045, 0.36, 0xe5c3ad, 0x845850);
    for (const side of [-1, 1]) {
      const ear = joint(this.head, 'ear', side * 0.29, 0.258, 0.034);
      ear.rotation.z = -side * 0.33;
      const outer = new Mesh(earGeometry, fur('ear'));
      outer.position.y = 0.024;
      outer.scale.set(0.142, 0.16, 0.115);
      ear.add(outer);
      for (const front of [false, true]) {
        const [x, y, z] = pawsStanding[Number(front)];
        const paw = joint(this.model, 'paw', side * x, y, z);
        if (front) {
          paw.rotation.z = side * 0.57;
          const arm = new Mesh(plushArm, fur('paw'));
          arm.position.set(0, -0.103, 0.027); arm.scale.set(0.105, 0.19, 0.105);
          paw.add(arm);
        } else {
          const foot = new Mesh(plushFoot, fur('paw'));
          foot.position.set(0, -0.055, -0.074);
          foot.scale.set(0.127, 0.185, 0.145);
          paw.add(foot);
        }

        this.paws.push(paw);
      }
      const cup = new Mesh(cupGeometry, paint(ivory));
      cup.position.set(side * 0.503, -0.032, 0.005);
      cup.scale.set(0.176, 0.26, 0.249);
      cup.rotation.z = -0.068 * side;
      this.headphones.add(cup);
    }
    const swordGrip = joint(this.paws[1], 'sword-grip', 0, -0.184, 0.054);
    this.held = new EquipmentVisual(this.model, this.mounts, swordGrip);
    const strap = new CatmullRomCurve3([
      new Vector3(-0.519, 0.074, -0.005), new Vector3(-0.443, 0.313, -0.01),
      new Vector3(-0.262, 0.486, -0.018), new Vector3(0, 0.538, -0.021),
      new Vector3(0.262, 0.486, -0.018), new Vector3(0.443, 0.313, -0.01),
      new Vector3(0.519, 0.074, -0.005),
    ]);
    const band = new TubeGeometry(strap, 24, 0.074, 10, false);
    band.scale(1, 1, 1.53);
    this.headphones.add(new Mesh(band, paint(ivory)));
    const daisy = joint(this.headphones, 'daisy', -0.304, 0.295, 0.232);
    daisy.rotation.set(-0.25, -0.42, 0.24);
    for (let i = 0; i <= 6; i++) {
      const angle = i * Math.PI / 3;
      const petal = new Mesh(petalGeometry, paint(i === 6 ? 0xf9bd4f : 0xffede8));
      if (i < 6) petal.position.set(Math.cos(angle) * 0.094, Math.sin(angle) * 0.094, 0);
      else petal.position.z = 0.035;
      petal.scale.set(0.059, 0.053, 0.049);
      daisy.add(petal);
    }
    const frameColor = 0x262733;
    for (const side of [-1, 1]) {
      const lens = joint(this.shades, 'lens');
      lens.scale.x = side;
      lens.add(new Mesh(shadeFrame, paint(frameColor)), new Mesh(shadeLens, lensMaterial));
      const hinge = new Vector3(side * 0.392, -0.013, 0.308);
      const temple = new Vector3(side * 0.482, -0.025, 0.147);
      const arm = new CatmullRomCurve3([hinge, temple, new Vector3(side * 0.472, -0.037, -0.041)]);
      this.shades.add(new Mesh(new TubeGeometry(arm, 8, 0.018, 6, false), paint(frameColor)));
      part(this.bow, 'ball', 0xd98c9e, side * 0.085, 0.009, 0, 0.092, 0.067, 0.046).rotation.z = side * 0.39;
      part(this.bow, 'leaf', 0xb66c86, side * 0.046, -0.075, 0, 0.036, 0.077, 0.028).rotation.z = side * 0.41;
    }
    const bridge = new CatmullRomCurve3([
      new Vector3(-0.055, -0.028, 0.477), new Vector3(0, -0.017, 0.483), new Vector3(0.055, -0.028, 0.477),
    ]);
    this.shades.add(new Mesh(new TubeGeometry(bridge, 12, 0.020, 8, false), paint(frameColor)));
    part(this.bow, 'ball', 0xf0acb8, 0, 0, 0.03, 0.049, 0.052, 0.037);
    // Follow the slope of the forehead while keeping the two loops level.
    this.bow.rotation.set(-0.58, 0.51, 0, 'YXZ');
    bake(this.bow); bake(this.shades);
    this.bow.visible = this.shades.visible = false;
    branch(this.flower, 0x668849, new Vector3(0, -0.12, 0), new Vector3(-0.12, 0.43, 0.07), 0.024);
    part(this.flower, 'leaf', 0x80a556, -0.138, 0.13, 0.06, 0.104, 0.042, 0.071).rotation.z = 0.62;
    part(this.flower, 'leaf', 0x799e52, 0.013, 0.205, 0.031, 0.116, 0.039, 0.065).rotation.z = 0.52;
    for (const [kind, tint] of [['yellow', 0xf0c360], ['blue', 0x9ba9eb], ['pink', 0xe592b2]] as const) {
      const head = bloom(this.flower, -0.12, 0.43, 0.074, tint, 0.133, 0xf3cb77);
      head.name = kind; head.rotation.x = 0.34;
      bake(head); this.flowerHeads.push(head);
    }
    this.flower.visible = false;
    this.tail.add(new Mesh(tailGeometry, fur('tail')));
    bake(this.headphones, true);
    for (const ear of this.head.children) if (ear instanceof Group && ear.name === 'ear') bake(ear);
    for (const group of [this.body, this.head, this.tail, ...this.paws]) bake(group);
    this.landingTorso = this.body.children.filter(child => child instanceof Mesh);
    this.landingHead = this.head.children.filter(child => child instanceof Mesh);
    this.landingPaws = this.paws.flatMap(group => group.children.filter(child => child instanceof Mesh));
  }

  rodTip(target: Vector3) { return this.held.rodTip.getWorldPosition(target); }
  reachFor([x, z]: Point, player: PlayerController) {
    const dx = x - player.position.x, dz = z - player.position.z;
    this.gatherSide = Math.sin(Math.atan2(dx, dz) - player.facing);
    this.gatherTime = 0;
  }
  bodyCenter(target: Vector3) { return this.model.localToWorld(target.set(0, 0.411, 0)); }
  get listening() { return this.headphones.visible; }

  async useModel(resources: Resources, path: string) {
    const replacement = await resources.model(path, () => this.model);
    if (replacement === this.model) return;
    for (const child of this.model.children) child.visible = false;
    this.model.add(replacement);
    const headphones = replacement.getObjectByName('headphones');
    if (headphones) this.customHeadphones = headphones;
  }

  resetMotion() {
    this.frogPace = this.gaitPace = this.tailPhase = 0;
    this.gatherTime = 1;
    this.proneSlide = undefined;
    for (const paw of this.paws) paw.rotation.x = 0;
  }

  update(player: PlayerController, dt: number, time: number, alpha: number, music: boolean, preview: boolean, item?: Equipment | null, accessory?: Accessory | null, flower?: FlowerKind, cast: number | null = null, reel: number | null = null) {
    const tripping = player.state === 'tripping';
    const bracing = tripping || player.fallingProne;
    this.gatherTime = bracing || player.blocked || preview ? 1 : Math.min(1, this.gatherTime + dt / 0.42);
    const reach = MathUtils.smoothstep(this.gatherTime, 0, 0.43) * (1 - MathUtils.smoothstep(this.gatherTime, 0.49, 1));
    const nod = Math.sin(Math.PI * this.gatherTime) ** 2;
    if (!bracing) this.proneSlide = undefined;
    else this.proneSlide ??= tripping && !player.recoveringFromDrop ? this.tripSlide(player) : 0;
    if (bracing || item === 'frog' && !player.ridingFrog) item = null;
    this.flower.visible = !bracing && !!flower;
    this.flowerHeads.forEach(head => { head.visible = head.name === flower; });
    this.shades.visible = accessory === 'shades';
    this.bow.visible = accessory === 'bow';
    this.root.position.lerpVectors(player.previous, player.position, alpha);
    this.root.position.y -= player.height;
    const turn = MathUtils.euclideanModulo(player.facing - player.previousFacing + Math.PI, 2 * Math.PI) - Math.PI;
    this.root.rotation.y = preview ? 0.71 : player.previousFacing + turn * alpha;
    const travel = Math.hypot(player.position.x - player.previous.x, player.position.z - player.previous.z);
    const pace = player.state === 'moving' ? Math.min(1.55, travel / (STEP * movement.speed)) : 0;
    this.gaitPace = MathUtils.damp(this.gaitPace, pace, 16, dt);
    const gaitWeight = Math.min(1, this.gaitPace);
    const stride = Math.PI * MathUtils.lerp(player.previousSteps, player.steps, alpha);
    this.tailPhase += dt * MathUtils.lerp(2.55, 5.1, gaitWeight);
    const sword = item === 'sword' ? swordMotion(1 - player.attackTimer / swingDuration) : undefined;
    const mounted = item === 'frog';
    const pogo = item === 'pogo';
    const hop = mounted && (player.state === 'jumping' || player.state === 'falling')
      ? MathUtils.clamp(player.velocity.y / 7, -1, 1) : 0;
    const landing = Math.min(1, player.landing / 0.18);
    this.frogPace = mounted && player.grounded ? MathUtils.damp(this.frogPace, Math.min(1.25, pace), 13, dt) : 0;
    const frogStep = Math.sin(stride) * this.frogPace;
    const frogRise = Math.abs(frogStep) * 0.045;
    const rodAngle = rodCastAngle(cast) + rodReelAngle(reel);
    const poseTime = Math.max(0, player.transition - (1 - alpha) * STEP);
    const fallTime = player.fallingProne ? tripTiming.fall * MathUtils.smoothstep(poseTime, 0, 0.26) : tripping ? poseTime : 0;
    const brace = bracing ? MathUtils.smoothstep(fallTime, 0, 0.09)
      * (1 - MathUtils.smoothstep(fallTime, 0.10, 0.29)) : 0;
    const recovery = MathUtils.clamp((fallTime - tripTiming.fall - tripTiming.rest) / tripTiming.rise, 0, 1);
    const headLift = MathUtils.smoothstep(recovery, 0, 0.29) * (1 - MathUtils.smoothstep(recovery, 0.60, 1));
    const plantPaws = MathUtils.smoothstep(recovery, 0.05, 0.31) * (1 - MathUtils.smoothstep(recovery, 0.50, 0.87));
    const tuckFeet = MathUtils.smoothstep(recovery, 0.26, 0.62) * (1 - MathUtils.smoothstep(recovery, 0.70, 1));
    const down = MathUtils.smoothstep(fallTime, 0.027, tripTiming.fall) * (1 - MathUtils.smoothstep(recovery, 0.03, 1));
    const blend = 1 - Math.exp(-13 * dt);
    const pawPlacement = mounted ? pawsSeated : pogo ? pawsOnPogo : pawsStanding;
    this.paws.forEach((paw, index) => {
      const forepaw = index % 2 === 1, side = index < 2 ? -1 : 1;
      const phase = stride + (index === 0 || index === 3 ? Math.PI : 0);
      const swing = player.state === 'jumping' ? -0.46 : player.state === 'falling' ? 0.23
        : Math.sin(phase) * (forepaw ? 0.44 : 0.64) * gaitWeight;
      const swordArm = index === 1 ? sword : undefined;
      const grip = swordArm ? swordArm.armPitch
        : index === 1 && item === 'rod' ? -0.84 - rodAngle * 0.18
        : index === 1 && this.flower.visible ? -0.52
          : index === 3 && item === 'shield' ? -0.38
          : mounted ? (forepaw ? -0.98 : -0.83)
            : pogo ? (forepaw ? -1.08 : 0) : swing;
      const tripGrip = forepaw ? -1.17 * brace - 0.69 * down - 0.37 * plantPaws - side * 0.13 * down
        : 0.59 * brace + 0.32 * down + side * 0.12 * down - 0.49 * tuckFeet;
      paw.rotation.x = MathUtils.lerp(paw.rotation.x, bracing ? tripGrip : grip, bracing || swordArm || pogo ? 1 : blend);
      paw.rotation.z = swordArm && !bracing ? swordArm.armRoll
        : side * ((forepaw ? mounted ? 0.28 : pogo ? 0.22 : 0.57 : mounted ? 0.52 : 0)
          + (forepaw ? 0.33 : 0.10) * down - (forepaw ? 0.40 * plantPaws : 0));
      const [x, y, z] = pawPlacement[index % 2];
      const support = forepaw ? plantPaws : tuckFeet;
      paw.position.set(side * x - (swordArm ? 0.027 : 0), y - (forepaw ? 0.13 : 0.02) * support,
        z - 0.043 * down + (swordArm ? 0.061 : 0) + (forepaw ? 0.20 : 0.155) * support);
      if (index === 1 && item === 'rod' && !bracing) paw.position.z += 0.055;
      if (index === 3 && reach) {
        paw.rotation.x = MathUtils.lerp(grip, -1.32, reach);
        paw.rotation.z = MathUtils.lerp(paw.rotation.z, 0.12 + this.gatherSide * 0.52, reach);
        paw.position.z += 0.13 * reach;
        paw.position.y += 0.045 * reach;
      }
    });
    this.held.update(item, sword, hop, landing, frogStep, frogRise, rodAngle, reel);
    this.body.scale.y = (mounted ? 0.82 : 1) + Math.sin(time * 2.9) * 0.025 - player.landing * 0.67;
    this.head.position.set(0, mounted ? 0.85 : 0.985, 0.037 - 0.182 * down);
    this.head.rotation.z = Math.sin(time * 1.7) * 0.044 * (1 - down) - 0.05 * down;
    this.head.rotation.x = bracing ? 0.28 * brace - 0.26 * down - 0.48 * headLift
      : Math.cos(stride) * 0.054 * gaitWeight + 0.245 * nod;
    this.head.rotation.y = 0.23 * this.gatherSide * nod;
    // Keep the open root inside the hips as the torso squashes, without flattening the curl.
    this.tail.position.y = 0.4 * this.body.scale.y;
    this.tail.rotation.y = Math.sin(this.tailPhase) * 0.26 * (1 - down) + 0.34 * down;
    this.tail.rotation.x = 0.64 * brace + 0.96 * down + 0.23 * tuckFeet;
    this.visibility = MathUtils.lerp(this.visibility, music ? 1 : 0.001, 1 - Math.exp(-9 * dt));
    this.headphones.visible = this.visibility > 0.012;
    this.headphones.scale.setScalar(this.visibility);
    if (this.customHeadphones) {
      this.customHeadphones.visible = this.visibility > 0.012;
    }
    const fallLean = Math.PI / 2 * down + 0.17 * brace;
    this.model.rotation.set(fallLean + (mounted ? 0.085 - hop * 0.10 : 0), 0, 0);
    const bob = !bracing && !mounted && !pogo ? Math.sin(stride) ** 2 * 0.07 * gaitWeight : 0;
    this.model.position.y = bob + 0.36 * down + 0.045 * brace + 0.015 * plantPaws + 0.04 * tuckFeet;
    this.model.position.z = (0.16 + (this.proneSlide ?? 0)) * down + 0.055 * brace - 0.09 * tuckFeet;
    this.mounts.rotation.x = fallLean;
    if (mounted) this.model.position.y += player.riderLift - 0.07 * landing + hop * 0.04 + frogRise;
    if (pogo) this.model.position.y += pogoPedalTop;
    const swallowed = player.state === 'eaten' ? Math.max(0.01, 1 - player.transition * 2.9) : 1;
    this.model.scale.setScalar(swallowed);
    this.mounts.scale.setScalar(swallowed);
    if (tripping && player.grounded && this.body.visible) {
      const settle = MathUtils.smoothstep(fallTime, 0.13, tripTiming.fall) * (1 - MathUtils.smoothstep(recovery, 0.83, 1));
      if (settle > 0) {
        const torso = this.landingCorrection(player, this.landingTorso);
        const support = plantPaws > 0 || tuckFeet > 0
          ? Math.max(torso, this.landingCorrection(player, this.landingPaws)) : torso;
        this.model.position.y += support * settle;
        // A stone under the muzzle lifts the head locally. The belly remains on its own support.
        const lift = MathUtils.clamp(this.landingCorrection(player, this.landingHead) + 0.024 * down, 0, 0.35) * settle;
        const axes = this.model.matrix.elements;
        this.head.position.x += axes[1] * lift;
        this.head.position.y += axes[5] * lift;
        this.head.position.z += axes[9] * lift;
      }
    }
  }

  private tripSlide(player: PlayerController) {
    const { x, y, z } = player.position, feet = y - player.height;
    const forwardX = Math.sin(player.facing), forwardZ = Math.cos(player.facing);
    const surface = (offset: number) => player.restSurface(x + offset * forwardX, feet, z + offset * forwardZ);
    const underBelly = surface(0.57), beyondRock = surface(1.02), underHead = surface(1.58);
    // Let the body carry forward past a low rock when there is level footing on the other side.
    return underBelly !== undefined && beyondRock !== undefined && underHead !== undefined
      && underBelly - beyondRock > 0.09 && Math.abs(beyondRock - feet) < 0.19
      && Math.abs(underHead - beyondRock) < 0.18 ? 0.45 : 0;
  }

  private landingCorrection(player: PlayerController, meshes: readonly Mesh[]) {
    let correction = -Infinity;
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const matrix = mesh.matrixWorld.elements;
      const vertices = mesh.geometry.getAttribute('position');
      let lowest = Infinity, foot = 0;
      for (let i = 0; i < vertices.count; i++) {
        const y = matrix[1] * vertices.getX(i) + matrix[5] * vertices.getY(i)
          + matrix[9] * vertices.getZ(i) + matrix[13];
        if (y < lowest) { lowest = y; foot = i; }
      }
      const at = this.groundContact.fromBufferAttribute(vertices, foot).applyMatrix4(mesh.matrixWorld);
      const floor = player.restSurface(at.x, this.root.position.y, at.z);
      if (floor !== undefined) correction = Math.max(correction, floor + 0.005 - at.y);
    }
    return Number.isFinite(correction) ? correction : 0;
  }
}
