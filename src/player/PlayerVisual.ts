import { CatmullRomCurve3, Group, MathUtils, Mesh, TubeGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import { bloom, face, joint, paint, part } from '../world/Models';
import { bake } from '../world/Batch';
import { movement, tripDuration, tripTiming } from '../game/GameConfig';
import type { Resources } from '../core/Resources';
import type { PlayerController } from './PlayerController';

export class PlayerVisual {
  readonly root = new Group();
  private readonly model = joint(this.root, 'cat');
  private readonly body = joint(this.model, 'body');
  private readonly head = joint(this.model, 'head', 0, 1.06, 0.035);
  private readonly tail = joint(this.model, 'tail', 0, 0.4, -0.22);
  private readonly headphones = joint(this.head, 'headphones');
  private readonly paws: Group[] = [];
  private stride = 0;
  private customHeadphones?: Object3D;
  private visibility = 1;

  constructor() {
    const fur = 0xb49480, shade = 0x846b61, cream = 0xf6debf;
    part(this.body, 'ball', fur, 0, 0.49, 0, 0.31, 0.37, 0.265);
    part(this.body, 'ball', cream, 0, 0.49, 0.18, 0.213, 0.275, 0.105);
    part(this.head, 'ball', fur, 0, 0, 0, 0.448, 0.365, 0.375);
    part(this.head, 'ball', cream, 0, -0.173, 0.145, 0.357, 0.164, 0.258);
    face(this.head, 0.171, 0.006, 0.333, cream, 0xb97572);
    for (const side of [-1, 1]) {
      const ear = joint(this.head, 'ear', side * 0.293, 0.258, -0.031);
      ear.rotation.z = -side * 0.23;
      part(ear, 'cone', fur, 0, 0.09, 0, 0.228, 0.475, 0.177).rotation.y = Math.PI / 4;
      part(ear, 'cone', 0xd59690, 0, 0.085, 0.104, 0.158, 0.32, 0.079).rotation.y = Math.PI / 4;
      part(this.head, 'ball', shade, side * 0.145, 0.256, 0.246, 0.043, 0.11, 0.039).rotation.z = side * 0.34;
      part(this.head, 'ball', shade, side * 0.33, 0.058, 0.222, 0.085, 0.025, 0.045).rotation.z = side * 0.24;
      part(this.head, 'ball', 0xd49289, side * 0.28, -0.122, 0.271, 0.064, 0.035, 0.031);
      for (const front of [false, true]) {
        const paw = joint(this.model, 'paw', side * (front ? 0.29 : 0.19), front ? 0.49 : 0.175, front ? 0.05 : 0.13);
        if (front) {
          paw.rotation.z = side * 0.12;
          part(paw, 'ball', fur, 0, -0.08, 0.04, 0.112, 0.164, 0.099);
          part(paw, 'ball', cream, 0, -0.192, 0.067, 0.097, 0.087, 0.098);
        } else part(paw, 'ball', cream, 0, -0.084, 0.056, 0.136, 0.101, 0.172);
        this.paws.push(paw);
      }
      part(this.headphones, 'ball', 0xb7b3a6, side * 0.45, 0.035, -0.045, 0.133, 0.191, 0.154);
      part(this.headphones, 'ball', 0xfffaf0, side * 0.507, 0.046, -0.045, 0.124, 0.21, 0.16);
      part(this.headphones, 'ball', 0xe8ddd2, side * 0.606, 0.047, -0.042, 0.026, 0.096, 0.094);
    }
    part(this.head, 'ball', shade, 0, 0.28, 0.221, 0.048, 0.11, 0.071);
    const strap = new CatmullRomCurve3([
      new Vector3(-0.49, 0.11, -0.075), new Vector3(-0.39, 0.388, -0.115),
      new Vector3(0, 0.495, -0.135), new Vector3(0.39, 0.388, -0.115), new Vector3(0.49, 0.11, -0.075),
    ]);
    this.headphones.add(new Mesh(new TubeGeometry(strap, 24, 0.069, 8, false), paint(0xfffaf0)));
    bloom(this.headphones, -0.344, 0.355, 0.143, 0xfff2d8, 0.091).rotation.x = Math.PI / 2.25;
    const brush = new CatmullRomCurve3([
      new Vector3(0, 0, 0), new Vector3(0.015, 0.013, -0.28),
      new Vector3(0.15, 0.12, -0.52), new Vector3(0.26, 0.33, -0.62),
    ]);
    this.tail.add(new Mesh(new TubeGeometry(brush, 14, 0.087, 8, false), paint(fur)));
    part(this.tail, 'ball', shade, 0.257, 0.326, -0.62, 0.088, 0.098, 0.089);
    part(this.body, 'leaf', 0xc98656, 0.07, 0.72, 0.24, 0.2, 0.077, 0.098).rotation.z = -0.27;
    bake(this.headphones, true);
    for (const ear of this.head.children) if (ear instanceof Group && ear.name === 'ear') bake(ear);
    for (const group of [this.body, this.head, this.tail, ...this.paws]) bake(group);
  }

  get listening() { return this.headphones.visible; }

  async useModel(resources: Resources, path: string) {
    const replacement = await resources.model(path, () => this.model);
    if (replacement === this.model) return;
    for (const child of this.model.children) child.visible = false;
    this.model.add(replacement);
    const headphones = replacement.getObjectByName('headphones');
    if (headphones) this.customHeadphones = headphones;
  }

  update(player: PlayerController, dt: number, time: number, alpha: number, music: boolean, preview: boolean) {
    this.root.position.lerpVectors(player.previous, player.position, alpha);
    this.root.position.y -= player.height;
    this.root.rotation.y = preview ? 0.42 : player.facing;
    const running = player.state === 'moving';
    if (running) {
      const pace = Math.hypot(player.velocity.x, player.velocity.z) / movement.speed;
      this.stride += dt * 12 * Math.max(0.55, pace);
    }
    const blend = 1 - Math.exp(-13 * dt);
    this.paws.forEach((paw, index) => {
      const phase = this.stride + (index === 0 || index === 3 ? Math.PI : 0);
      const swing = running ? Math.sin(phase) * (index % 2 ? 0.44 : 0.64)
        : player.state === 'jumping' ? -0.46 : player.state === 'falling' ? 0.23 : 0;
      paw.rotation.x = MathUtils.lerp(paw.rotation.x, swing, blend);
    });
    this.body.scale.y = 1 + Math.sin(time * 2.9) * 0.025 - player.landing * 0.67;
    this.head.rotation.z = Math.sin(time * 1.7) * 0.044;
    this.head.rotation.x = player.state === 'interacting' ? 0.25 : running ? Math.cos(this.stride) * 0.054 : 0;
    this.tail.rotation.y = Math.sin(time * (running ? 5.1 : 2.55)) * 0.26;
    this.visibility = MathUtils.lerp(this.visibility, music ? 1 : 0.001, 1 - Math.exp(-9 * dt));
    this.headphones.visible = this.visibility > 0.012;
    this.headphones.scale.setScalar(this.visibility);
    if (this.customHeadphones) {
      this.customHeadphones.visible = this.visibility > 0.012;
    }
    const trip = player.state === 'tripping'
      ? MathUtils.smoothstep(player.transition, 0, tripTiming.fall)
        * (1 - MathUtils.smoothstep(player.transition, tripTiming.fall + tripTiming.rest, tripDuration))
      : 0;
    this.model.rotation.x = trip * 1.36;
    this.model.position.y = running ? Math.abs(Math.sin(this.stride)) * 0.07 : trip * 0.14;
    if (player.state === 'drowning') this.model.position.y = -player.transition * 1.57;
    const emerge = player.state === 'respawning' ? Math.min(1, 0.86 + player.transition * 0.45) : 1;
    this.model.scale.setScalar(emerge);
  }
}
