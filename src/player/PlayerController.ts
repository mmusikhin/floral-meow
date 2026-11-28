import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider } from '@dimforge/rapier3d-compat';
import { MathUtils, Vector3 } from 'three';
import { movement as config, tripDuration, tripTiming } from '../game/GameConfig';
import type { Equipment } from '../content/equipment';
import { peakRings, summit } from '../content/mountain';
import type { PhysicsWorld } from '../core/PhysicsWorld';

export const swingDuration = 0.28;
const groundSnap = 0.11;
const [peakWidth, peakDepth] = peakRings[0].size;

export type PlayerState = 'idle' | 'moving' | 'jumping' | 'falling' | 'interacting' | 'tripping' | 'drowning' | 'eaten' | 'respawning';

export class PlayerController {
  readonly body;
  readonly collider;
  private readonly controller;
  readonly position = new Vector3();
  readonly previous = new Vector3();
  readonly velocity = new Vector3();
  readonly height = config.halfSegment + config.radius;
  private readonly desired = new Vector3();
  private readonly slide = new Vector3();
  private readonly rejectedEdges = new Set<number>();
  private readonly approachingEdges = new Set<number>();
  private readonly supportedColliders = (collider: Collider) => !this.rejectedEdges.has(collider.handle);
  private readonly collision = new RAPIER.CharacterCollision();
  facing = 0;
  grounded = false;
  state: PlayerState = 'idle';
  transition = 0;
  landing = 0;
  attackTimer = 0;
  private airborneJump = false;
  private buffer = 0;
  private coyote = 0;
  private tripCooldown = 0;
  private tripContact: number | undefined;
  private immunity = 0;
  constructor(private readonly physics: PhysicsWorld) {
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 3, 0));
    this.collider = physics.world.createCollider(RAPIER.ColliderDesc.capsule(config.halfSegment, config.radius), this.body);
    this.controller = physics.world.createCharacterController(config.skin);
    this.controller.setMaxSlopeClimbAngle(Math.PI / 4);
    this.controller.enableSnapToGround(groundSnap);
  }

  teleport(x: number, z: number, facing: number, y = this.height + config.skin + 0.04) {
    this.position.set(x, y, z); this.previous.copy(this.position);
    this.body.setTranslation(this.position, true);
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
    this.physics.world.step();
    this.velocity.set(0, 0, 0); this.buffer = this.coyote = this.landing = this.attackTimer = 0;
    this.tripCooldown = 0; this.tripContact = undefined;
    this.grounded = this.airborneJump = false; this.facing = facing; this.state = 'idle'; this.transition = 0;
    this.immunity = 0.65;
  }
  get blocked() { return this.state === 'drowning' || this.state === 'respawning' || this.state === 'tripping' || this.state === 'eaten'; }
  get vulnerable() {
    return this.immunity === 0 && this.state !== 'drowning' && this.state !== 'respawning' && this.state !== 'eaten';
  }
  drown() { this.state = 'drowning'; this.transition = 0; this.velocity.set(0, 0, 0); }
  eaten() { this.state = 'eaten'; this.transition = 0; this.velocity.set(0, 0, 0); }
  respawn() { this.state = 'respawning'; this.transition = 0; }
  interact() { this.state = 'interacting'; this.transition = 0; }

  halt() {
    this.velocity.x = this.velocity.z = this.buffer = this.attackTimer = 0;
    this.previous.copy(this.position);
    if (this.state === 'moving') this.state = 'idle';
  }
  trySwing() {
    if (this.blocked || this.state === 'interacting' || this.attackTimer > 0) return false;
    this.attackTimer = swingDuration;
    return true;
  }

  update(dt: number, x: number, z: number, yaw: number, jump: boolean, sprint = false, item?: Equipment | null) {
    this.previous.copy(this.position);
    this.transition += dt;
    this.immunity = Math.max(0, this.immunity - dt);
    this.landing = Math.max(0, this.landing - dt);
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.state === 'drowning' || this.state === 'eaten') return;
    if (this.state === 'respawning') {
      if (this.transition >= 0.32) this.state = 'idle';
      return;
    }
    if (this.state === 'tripping' && this.transition >= tripDuration) this.state = 'idle';
    if (this.state === 'interacting' && this.transition >= 0.27) this.state = 'idle';
    const locked = this.state === 'tripping' || this.state === 'interacting';
    if (locked) { x = 0; z = 0; jump = false; }
    const length = Math.hypot(x, z) || 1;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const pogo = item === 'pogo';
    const speed = config.speed * (pogo ? 1.42 : sprint && this.grounded ? config.sprintMultiplier : 1);
    const targetX = (x * cos + z * sin) / length * speed;
    const targetZ = (x * sin - z * cos) / length * speed;
    const steering = this.grounded ? 1 : config.airControl * (pogo ? 0.46 : 1);
    const rate = (x || z ? config.acceleration : config.braking) * steering;
    const change = 1 - Math.exp(-rate * dt);
    this.velocity.x += (targetX - this.velocity.x) * change;
    this.velocity.z += (targetZ - this.velocity.z) * change;
    if (x || z) {
      const delta = MathUtils.euclideanModulo(Math.atan2(targetX, targetZ) - this.facing + Math.PI, 2 * Math.PI) - Math.PI;
      this.facing += delta * (1 - Math.exp(-14 * dt));
    }
    this.buffer = jump ? config.jumpBuffer : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? config.coyote : Math.max(0, this.coyote - dt);
    let jumped = false;
    const canJump = item === 'frog' ? this.grounded : this.coyote > 0;
    if (!locked && (pogo ? this.grounded : this.buffer > 0 && canJump)) {
      this.velocity.y = config.jumpSpeed * (item === 'frog' ? 1.4 : pogo ? 1.33 : 1);
      this.buffer = this.coyote = 0;
      this.grounded = false;
      jumped = this.airborneJump = true;
    }
    const wasGrounded = this.grounded;
    this.velocity.y = Math.max(-19, this.velocity.y - config.gravity * dt);
    this.desired.copy(this.velocity).multiplyScalar(dt);
    this.controller.computeColliderMovement(this.collider, this.desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    let result = this.controller.computedMovement();
    this.rejectedEdges.clear();
    this.approachingEdges.clear();
    if (!jumped && this.velocity.y <= 0) {
      const feet = this.position.y + result.y - this.height;
      for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
        const contact = this.controller.computedCollision(i, this.collision);
        if (!contact?.collider || contact.normal1.y <= 0.05) continue;
        const edge = this.physics.edgeContact(contact.collider, feet, this.position.x, this.position.z,
          this.desired, this.airborneJump ? result : null);
        if (edge === 'omit') this.rejectedEdges.add(contact.collider.handle);
        else if (edge === 'approach') this.approachingEdges.add(contact.collider.handle);
      }
      if (this.rejectedEdges.size) {
        this.controller.disableSnapToGround();
        this.controller.computeColliderMovement(this.collider, this.desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined, this.supportedColliders);
        result = this.controller.computedMovement();
        this.controller.enableSnapToGround(groundSnap);
      }
    }
    this.slide.set(0, 0, 0);
    let floorContact = false;
    let tripHit: number | undefined;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const contact = this.controller.computedCollision(i, this.collision);
      if (!contact?.collider) continue;
      const id = contact.collider.handle, normal = contact.normal1;
      if (this.physics.cliffFaces.has(id)) { this.slide.x += normal.x; this.slide.z += normal.z; }
      else if (normal.y >= 0.71 && !this.approachingEdges.has(id)) floorContact = true;
      if (this.physics.tripHazards.has(id) && Math.abs(normal.y) < 0.65) tripHit ??= id;
    }
    const touchingCliff = this.slide.lengthSq() > 0.001;
    const feet = this.position.y + result.y - this.height;
    const nearPeak = feet > 0.17 && Math.abs(this.position.x - summit.at[0]) < peakWidth * 0.5 + 2.5
      && Math.abs(this.position.z - summit.at[1]) < peakDepth * 0.5 + 2.5;
    const reportsGround = this.controller.computedGrounded() && !jumped && this.velocity.y <= 0
      && (floorContact || !this.approachingEdges.size);
    const validFooting = floorContact || !(touchingCliff || nearPeak && reportsGround)
      || this.physics.hasFooting(this.position.x + result.x, feet, this.position.z + result.z, this.collider);
    let grounded = reportsGround && validFooting;
    // A cliff contact can be reported as ground by the character controller.
    // Recast down and away from that face if the sweep tried to lift or pin the capsule.
    if (touchingCliff && !validFooting && (result.y > this.desired.y + 0.006 || reportsGround)) {
      this.slide.normalize().multiplyScalar(Math.max(0.024, Math.max(0, -this.desired.y) * 0.79));
      this.slide.y = this.desired.y;
      this.controller.disableSnapToGround();
      this.controller.computeColliderMovement(this.collider, this.slide, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined, this.supportedColliders);
      result = this.controller.computedMovement();
      this.controller.enableSnapToGround(groundSnap);
      grounded = !jumped && this.velocity.y <= 0 && this.controller.computedGrounded() && this.physics.hasFooting(
        this.position.x + result.x, this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
    }
    if (grounded) {
      this.airborneJump = false;
      if (!wasGrounded) this.landing = 0.18;
    }
    const caughtEdge = this.approachingEdges.size > 0 && result.y > this.desired.y + 0.006;
    if (grounded || caughtEdge || (this.velocity.y > 0 && result.y < this.desired.y * 0.55)) this.velocity.y = 0;
    this.grounded = grounded;
    this.tripCooldown = Math.max(0, this.tripCooldown - dt);
    if (!locked && wasGrounded && grounded && tripHit !== undefined && tripHit !== this.tripContact
      && this.tripCooldown === 0 && Math.hypot(this.velocity.x, this.velocity.z) > 2.5) {
      this.state = 'tripping'; this.transition = 0; this.tripCooldown = tripDuration + tripTiming.cooldown;
      this.velocity.x *= 0.2; this.velocity.z *= 0.2;
      this.tripContact = tripHit;
    } else if (!locked) {
      if (tripHit === undefined && (!x && !z || Math.hypot(result.x, result.z) > 0.02)) this.tripContact = undefined;
      this.state = grounded ? (Math.hypot(result.x, result.z) > 0.007 ? 'moving' : 'idle')
        : this.velocity.y > 0 ? 'jumping' : 'falling';
    }
    this.position.x += result.x; this.position.y += result.y; this.position.z += result.z;
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.step();
  }
}
