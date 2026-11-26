import RAPIER from '@dimforge/rapier3d-compat';
import { MathUtils, Vector3 } from 'three';
import { movement as config, tripDuration, tripTiming } from '../game/GameConfig';
import type { PhysicsWorld } from '../core/PhysicsWorld';

export type PlayerState = 'idle' | 'moving' | 'jumping' | 'falling' | 'interacting' | 'tripping' | 'drowning' | 'respawning';

export class PlayerController {
  readonly body;
  readonly collider;
  private readonly controller;
  readonly position = new Vector3();
  readonly previous = new Vector3();
  readonly velocity = new Vector3();
  readonly height = config.halfSegment + config.radius;
  private readonly desired = new Vector3();
  private readonly collision = new RAPIER.CharacterCollision();
  facing = 0;
  grounded = false;
  state: PlayerState = 'idle';
  transition = 0;
  landing = 0;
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
    this.controller.enableSnapToGround(0.11);
  }

  teleport(x: number, z: number, facing: number, y = this.height + config.skin + 0.04) {
    this.position.set(x, y, z); this.previous.copy(this.position);
    this.body.setTranslation(this.position, true);
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
    this.physics.world.step();
    this.velocity.set(0, 0, 0); this.buffer = this.coyote = this.landing = 0;
    this.tripCooldown = 0; this.tripContact = undefined;
    this.grounded = false; this.facing = facing; this.state = 'idle'; this.transition = 0;
    this.immunity = 0.65;
  }
  get blocked() { return this.state === 'drowning' || this.state === 'respawning' || this.state === 'tripping'; }
  get canDrown() { return this.immunity === 0 && this.state !== 'drowning' && this.state !== 'respawning'; }
  drown() { this.state = 'drowning'; this.transition = 0; this.velocity.set(0, 0, 0); }
  respawn() { this.state = 'respawning'; this.transition = 0; }
  interact() { this.state = 'interacting'; this.transition = 0; }

  update(dt: number, x: number, z: number, yaw: number, jump: boolean, sprint = false) {
    this.previous.copy(this.position);
    this.transition += dt;
    this.immunity = Math.max(0, this.immunity - dt);
    this.landing = Math.max(0, this.landing - dt);
    if (this.state === 'drowning') return;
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
    const speed = sprint && this.grounded ? config.speed * config.sprintMultiplier : config.speed;
    const targetX = (x * cos + z * sin) / length * speed;
    const targetZ = (x * sin - z * cos) / length * speed;
    const rate = (x || z ? config.acceleration : config.braking) * (this.grounded ? 1 : config.airControl);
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
    if (!locked && this.buffer > 0 && this.coyote > 0) {
      this.velocity.y = config.jumpSpeed;
      this.buffer = this.coyote = 0;
      this.grounded = false;
      jumped = true;
    }
    const wasGrounded = this.grounded;
    this.velocity.y = Math.max(-19, this.velocity.y - config.gravity * dt);
    this.desired.copy(this.velocity).multiplyScalar(dt);
    this.controller.computeColliderMovement(this.collider, this.desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    const result = this.controller.computedMovement();
    const grounded = this.controller.computedGrounded() && !jumped && this.velocity.y <= 0;
    if (grounded && !wasGrounded) this.landing = 0.18;
    if (grounded || (this.velocity.y > 0 && result.y < this.desired.y * 0.55)) this.velocity.y = 0;
    this.grounded = grounded;
    this.tripCooldown = Math.max(0, this.tripCooldown - dt);
    let tripHit: number | undefined;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const collision = this.controller.computedCollision(i, this.collision);
      if (collision?.collider && this.physics.tripHazards.has(collision.collider.handle) && Math.abs(collision.normal1.y) < 0.65) {
        tripHit = collision.collider.handle;
        break;
      }
    }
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
