import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, ColliderShapeCastHit, Shape, Vector } from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { movement as config, tripDuration, tripTiming } from '../game/GameConfig';
import type { Equipment } from '../content/equipment';
import type { PhysicsWorld } from '../core/PhysicsWorld';

export const swingDuration = 0.38;
const groundSnap = 0.11;
const contactGap = 0.012;
const headCenter = 1.045;
const frogSeat = 0.43;
const landingAdvance = 0.012;
const up = new Vector3(0, 1, 0);
const escapeTurns = [0, 0.52, -0.52, 1.05, -1.05, 1.57, -1.57, 2.10, -2.10, 2.62, -2.62, Math.PI];

export type PlayerState = 'idle' | 'moving' | 'jumping' | 'falling' | 'interacting' | 'tripping' | 'drowning' | 'eaten' | 'respawning';
type AdvancePlatforms = (dt: number, position: Vector3, feet: number, grounded: boolean, drowning: boolean) => number;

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
  private readonly travel = new Vector3();
  private readonly sweepOrigin = new Vector3();
  private readonly separation = new Vector3();
  private readonly sweepRotation = new Quaternion();
  private readonly head = new RAPIER.Capsule(0.055, 0.51);
  private readonly frog = frogShape();
  private readonly collision = new RAPIER.CharacterCollision();
  facing = 0;
  previousFacing = 0;
  grounded = false;
  state: PlayerState = 'idle';
  transition = 0;
  landing = 0;
  riderLift = 0;
  attackTimer = 0;
  private airborneJump = false;
  private mounted = false;
  private mountShifting = false;
  private cliffStall = 0;
  private cliffReleaseLift = 0;
  private pogoRecovery = 0;
  private readonly lastFooting = new Vector3();
  private lastFootingFacing = 0;
  private lastFootingLift = 0;
  private hasFooting = false;
  private buffer = 0;
  private coyote = 0;
  private tripCooldown = 0;
  private tripContact: number | undefined;
  private immunity = 0;
  private carriedByPlatform = false;
  private dropPhase: 'falling' | 'recovering' | null = null;
  constructor(private readonly physics: PhysicsWorld, private readonly advancePlatforms?: AdvancePlatforms) {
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
    this.mounted = this.mountShifting = false;
    this.cliffStall = this.cliffReleaseLift = this.pogoRecovery = 0;
    this.hasFooting = false;
    this.riderLift = 0;
    this.grounded = this.airborneJump = this.carriedByPlatform = false;
    this.dropPhase = null;
    this.previousFacing = this.facing = facing; this.state = 'idle'; this.transition = 0;
    this.immunity = 0.65;
  }
  get fallingProne() { return this.dropPhase === 'falling'; }
  get recoveringFromDrop() { return this.dropPhase === 'recovering'; }
  get ridingFrog() { return this.mounted && this.riderLift >= frogSeat - 1e-4; }
  get blocked() { return this.fallingProne || this.state === 'drowning' || this.state === 'respawning' || this.state === 'tripping' || this.state === 'eaten'; }
  get vulnerable() {
    return this.immunity === 0 && this.state !== 'drowning' && this.state !== 'respawning' && this.state !== 'eaten';
  }
  drown() { this.state = 'drowning'; this.transition = 0; this.velocity.set(0, 0, 0); }
  eaten() { this.state = 'eaten'; this.transition = 0; this.velocity.set(0, 0, 0); }
  respawn() { this.state = 'respawning'; this.transition = 0; }
  interact() { this.state = 'interacting'; this.transition = 0; }
  dropFaceFirst(speed: number) {
    this.halt();
    this.dropPhase = 'falling';
    this.state = 'falling'; this.transition = 0; this.velocity.y = -speed;
  }

  halt() {
    this.velocity.x = this.velocity.z = this.buffer = this.attackTimer = 0;
    this.previous.copy(this.position);
    this.previousFacing = this.facing;
    if (this.state === 'moving') this.state = 'idle';
  }
  trySwing() {
    if (this.blocked || this.state === 'interacting' || this.attackTimer > 0) return false;
    this.attackTimer = swingDuration;
    return true;
  }

  update(dt: number, x: number, z: number, yaw: number, jump: boolean, sprint = false, item?: Equipment | null) {
    this.previous.copy(this.position);
    this.previousFacing = this.facing;
    this.transition += dt;
    this.immunity = Math.max(0, this.immunity - dt);
    this.landing = Math.max(0, this.landing - dt);
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.state === 'eaten') return;
    const sinking = this.state === 'drowning';
    if (this.state === 'respawning') {
      if (this.transition >= 0.32) this.state = 'idle';
      return;
    }
    if (this.state === 'tripping' && this.transition >= tripDuration) {
      this.state = 'idle';
      this.dropPhase = null;
    }
    if (this.state === 'interacting' && this.transition >= 0.27) this.state = 'idle';
    const locked = this.fallingProne || sinking || this.state === 'tripping' || this.state === 'interacting';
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
    this.pogoRecovery = Math.max(0, this.pogoRecovery - dt);
    let jumped = false;
    const canJump = item === 'frog' ? this.grounded : this.coyote > 0;
    if (!locked && (pogo ? this.grounded && (this.pogoRecovery === 0 || jump) : this.buffer > 0 && canJump)) {
      this.velocity.y = config.jumpSpeed * (item === 'frog' ? 1.4 : pogo ? 1.33 : 1);
      this.buffer = this.coyote = 0;
      this.grounded = false;
      jumped = this.airborneJump = true;
    }
    const wasGrounded = this.grounded;
    this.velocity.y = sinking ? (this.carriedByPlatform ? 0 : -1.57) : Math.max(-19, this.velocity.y - config.gravity * dt);
    this.desired.copy(this.velocity).multiplyScalar(dt);
    const mounted = item === 'frog';
    this.updateRiderLift(mounted);
    const turning = Math.abs(this.facing - this.previousFacing) > 0.001;
    if (mounted && (!this.mounted || this.mountShifting || turning)) {
      this.mountShifting = this.frogOverlap();
      if (this.mountShifting && this.mounted && turning) {
        this.facing = this.previousFacing;
        this.mountShifting = this.frogOverlap();
      }
      this.desired.add(this.separation);
    } else if (!mounted) this.mountShifting = false;
    this.mounted = mounted;
    this.moveCapsule(this.desired, !sinking);
    const result = this.travel;
    const recoveredFloorMotion = wasGrounded && !jumped && !sinking && this.retryAlongFloor();
    let floorContact = recoveredFloorMotion;
    this.slide.set(0, 0, 0);
    let unstableContact = false;
    let approachingLanding = false;
    let landingX = 0, landingZ = 0;
    let clearBarrier = false;
    let terrainContact = false;
    let tripHit: number | undefined;
    const feet = this.position.y + result.y - this.height;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const contact = this.controller.computedCollision(i, this.collision);
      const collider = contact?.collider;
      if (!collider || !contact) continue;
      const id = collider.handle, normal = contact.normal1;
      const cliff = this.physics.cliffFaces.has(id);
      terrainContact ||= this.physics.isTerrain(collider);
      const barrier = this.physics.isBarrier(collider);
      const edge = normal.y > 0.05 && this.physics.needsEdgeFooting(collider);
      const supported = edge && !barrier && this.physics.edgeFooting(collider,
        this.position.x + result.x, feet, this.position.z + result.z);
      const acrossEdge = Math.hypot(normal.x, normal.z) || 1;
      const nx = -normal.x / acrossEdge, nz = -normal.z / acrossEdge;
      if (edge && !barrier && !supported && this.airborneJump && this.velocity.y <= 0
        && result.x * nx + result.z * nz > landingAdvance && this.physics.edgeFooting(collider,
        this.position.x + this.desired.x * 6, feet, this.position.z + this.desired.z * 6)) {
        approachingLanding = true;
        landingX = nx; landingZ = nz;
      } else if (cliff || edge && !supported) {
        unstableContact = true;
        clearBarrier ||= barrier;
        this.slide.x += normal.x; this.slide.z += normal.z;
        if (barrier && Math.hypot(normal.x, normal.z) < 0.15) {
          const centre = collider.translation();
          this.slide.x += this.position.x - centre.x;
          this.slide.z += this.position.z - centre.z;
        }
      } else if (normal.y >= 0.71) floorContact = true;
      if (this.physics.tripHazards.has(id) && Math.abs(normal.y) < 0.65) tripHit ??= id;
    }
    const reportsGround = (recoveredFloorMotion || this.controller.computedGrounded()) && !jumped && this.velocity.y <= 0 && !sinking
      && (floorContact || !approachingLanding);
    // Ground snap can report a nearby edge without a collision under the feet.
    const validFooting = floorContact || reportsGround && !unstableContact
      && this.physics.hasFooting(this.position.x + result.x, feet, this.position.z + result.z, this.collider);
    let grounded = reportsGround && validFooting;
    if (this.velocity.y <= 0 && unstableContact && !validFooting && result.y > this.desired.y + 0.006) {
      // Move out of an unsupported contact while keeping the same solid obstacles in the sweep.
      if (this.slide.lengthSq() < 0.001) this.slide.set(-Math.sin(this.facing), 0, -Math.cos(this.facing));
      this.slide.normalize().multiplyScalar(Math.max(clearBarrier ? 0.057 : 0.038, -this.desired.y * 0.79));
      this.slide.y = this.desired.y;
      this.moveCapsule(this.slide, false);
      grounded = !sinking && this.controller.computedGrounded() && this.physics.hasFooting(
        this.position.x + result.x, this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
    }
    const movedY = result.y;
    const movedX = result.x, movedZ = result.z;
    this.limitUpperBody(result, mounted, this.fallingProne || this.state === 'tripping');
    if (Math.hypot(result.x - movedX, result.y - movedY, result.z - movedZ) > 0.002) grounded = !sinking && !jumped && this.velocity.y <= 0
      && this.physics.hasFooting(this.position.x + result.x, this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
    if (!locked && !grounded && this.desired.y < -0.015 && result.y > -0.008 && result.lengthSq() < 0.00022) {
      this.cliffStall += dt;
      const release = this.cliffStall >= 0.10 ? this.clearCliffContact(terrainContact, mounted) : null;
      if (release === 'moving') {
        grounded = result.y <= 0 && this.physics.hasFooting(this.position.x + result.x,
          this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
      } else if (release === 'blocked' && this.cliffStall >= 0.40 && this.hasFooting) {
        // No direction clears both the cliff and the overhang. Give the player time to steer from the last support.
        this.position.copy(this.lastFooting);
        this.previous.copy(this.lastFooting);
        this.facing = this.previousFacing = this.lastFootingFacing;
        this.riderLift = mounted ? this.lastFootingLift : 0;
        this.velocity.set(0, 0, 0);
        this.buffer = this.cliffStall = this.cliffReleaseLift = 0;
        this.pogoRecovery = 0.26;
        result.set(0, 0, 0);
        grounded = true;
      }
    } else {
      this.cliffStall = 0;
      if (grounded || jumped) this.cliffReleaseLift = 0;
    }
    if (grounded) {
      this.airborneJump = false;
      if (!wasGrounded) this.landing = 0.18;
    }
    if (grounded || approachingLanding && result.y > this.desired.y + 0.006
      && result.x * landingX + result.z * landingZ > landingAdvance
      || (this.velocity.y > 0 && result.y < this.desired.y * 0.55)) this.velocity.y = 0;
    this.grounded = grounded;
    this.tripCooldown = Math.max(0, this.tripCooldown - dt);
    if (this.fallingProne && grounded) {
      this.dropPhase = 'recovering';
      this.state = 'tripping'; this.transition = tripTiming.fall;
    } else if (!locked && wasGrounded && grounded && tripHit !== undefined && tripHit !== this.tripContact
      && this.tripCooldown === 0 && Math.hypot(this.velocity.x, this.velocity.z) > 2.5) {
      this.state = 'tripping'; this.transition = 0; this.tripCooldown = tripDuration + tripTiming.cooldown;
      this.velocity.x *= 0.2; this.velocity.z *= 0.2;
      this.tripContact = tripHit;
    } else if (!locked) {
      if (tripHit === undefined && this.tripContact !== undefined) {
        const hazard = this.physics.world.getCollider(this.tripContact);
        if (!hazard || !this.collider.contactCollider(hazard, 0.09)) this.tripContact = undefined;
      }
      this.state = grounded ? (Math.hypot(result.x, result.z) > 0.007 ? 'moving' : 'idle')
        : this.velocity.y > 0 ? 'jumping' : 'falling';
    }
    this.position.x += result.x; this.position.y += result.y; this.position.z += result.z;
    if (this.advancePlatforms) {
      const carried = this.advancePlatforms(dt, this.position, this.position.y - this.height, grounded, sinking);
      this.position.y += carried;
      this.carriedByPlatform = carried !== 0;
    }
    if (grounded) {
      this.lastFooting.copy(this.position);
      this.lastFootingFacing = this.facing;
      this.lastFootingLift = this.riderLift;
      this.hasFooting = true;
    }
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.step();
  }

  private retryAlongFloor() {
    const wanted = Math.hypot(this.desired.x, this.desired.z);
    if (wanted < 0.015 || Math.hypot(this.travel.x, this.travel.z) > wanted * 0.92) return false;
    let top: number | undefined;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const contact = this.controller.computedCollision(i, this.collision);
      if (!contact?.collider || contact.normal1.y < 0.995) return false;
      const height = this.physics.flatGroundHeight(contact.collider);
      if (height === undefined || top !== undefined && height !== top) return false;
      top = height;
    }
    const floorY = this.travel.y;
    const feet = this.position.y + floorY - this.height;
    if (top === undefined || feet < top - 0.004 || feet > top + config.skin + 0.015) return false;
    // Ground contact can discard the tangential part of a diagonal sweep. Retry parallel to that floor;
    // obstacles and floors at other heights still constrain the movement.
    this.slide.copy(this.desired).setY(0);
    this.moveCapsule(this.slide, false, collider => this.physics.flatGroundHeight(collider) !== top);
    this.travel.y = floorY;
    return this.physics.hasFooting(this.position.x + this.travel.x, feet, this.position.z + this.travel.z, this.collider);
  }

  private moveCapsule(motion: Vector, snap: boolean, filter?: (collider: Collider) => boolean) {
    if (!snap) this.controller.disableSnapToGround();
    this.controller.computeColliderMovement(this.collider, motion, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, filter);
    this.travel.copy(this.controller.computedMovement());
    if (!snap) this.controller.enableSnapToGround(groundSnap);
  }

  private clearCliffContact(terrainContact: boolean, mounted: boolean) {
    const hit = this.upperHit(this.slide.set(0, this.desired.y, 0), mounted, false);
    if (!terrainContact && !(hit && this.physics.isTerrain(hit.collider))) return null;
    const nx = hit?.normal1.x ?? 0, nz = hit?.normal1.z ?? 0;
    const outward = Math.hypot(nx, nz) > 0.05 ? Math.atan2(nx, nz) : this.facing + Math.PI;
    this.separation.copy(this.travel);
    let best = 0.014;
    // Retry straight sweeps. Sliding one hull along a contact can steer another hull into the opposite face.
    const availableLift = Math.min(0.05, 0.10 - this.cliffReleaseLift);
    for (const y of [-0.09, 0, availableLift]) {
      for (const turn of escapeTurns) {
        const angle = outward + turn;
        const motion = this.slide.set(Math.sin(angle) * 0.085, y, Math.cos(angle) * 0.085);
        const upper = this.upperHit(motion, mounted, false);
        const feet = this.physics.world.castShape(this.position, this.sweepRotation.identity(), motion, this.collider.shape,
          config.skin, upper?.time_of_impact ?? 1, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
        motion.multiplyScalar(feet?.time_of_impact ?? upper?.time_of_impact ?? 1);
        const score = -motion.y * 0.45 + Math.hypot(motion.x, motion.z) * (0.85 - Math.abs(turn) * 0.075);
        if (score <= best) continue;
        best = score;
        this.separation.copy(motion);
      }
      if (best > 0.035 || availableLift < 0.002 && y === 0) break;
    }
    this.travel.copy(this.separation);
    if (best <= 0.014) return 'blocked';
    this.cliffReleaseLift += Math.max(0, this.travel.y);
    return 'moving';
  }

  private limitUpperBody(motion: Vector3, mounted: boolean, tripping: boolean) {
    if (motion.lengthSq() < 1e-10) return;
    for (let i = 0; i < 3; i++) {
      const hit = this.upperHit(motion, mounted, tripping);
      if (!hit) return;
      const normal = hit.normal1;
      const clipped = (1 - hit.time_of_impact) * motion.dot(normal);
      motion.x -= normal.x * clipped;
      motion.y -= normal.y * clipped;
      motion.z -= normal.z * clipped;
      // The corrected direction also has to clear ground-level and neighbouring colliders.
      this.moveCapsule(motion, false);
    }
    // At corners, resolving the capsule can redirect it back towards the head or the mount.
    // Stop the remaining straight motion where the first part of the player makes contact.
    const hit = this.upperHit(motion, mounted, tripping);
    if (!hit) return;
    const feetHit = this.physics.world.castShape(this.position, this.sweepRotation.identity(), motion, this.collider.shape,
      config.skin, hit.time_of_impact, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
    motion.multiplyScalar(feetHit?.time_of_impact ?? hit.time_of_impact);
  }

  private upperHit(motion: Vector3, mounted: boolean, tripping: boolean): ColliderShapeCastHit | null {
    this.sweepRotation.identity();
    const head = this.castUpper(this.head, tripping ? 0.63 : headCenter + this.riderLift, 0, motion);
    if (!mounted) return head;
    this.sweepRotation.setFromAxisAngle(up, this.facing);
    const frog = this.castUpper(this.frog, 0.31, 0.06, motion);
    return frog && (!head || frog.time_of_impact < head.time_of_impact) ? frog : head;
  }

  private updateRiderLift(mounted: boolean) {
    if (!mounted) { this.riderLift = 0; return; }
    const remaining = frogSeat - this.riderLift;
    const rise = this.mounted ? Math.min(0.065, remaining) : remaining;
    if (rise < 1e-5) return;
    this.sweepRotation.identity();
    const hit = this.castUpper(this.head, headCenter + this.riderLift, 0, this.slide.set(0, rise, 0), config.skin + contactGap);
    this.riderLift += rise * (hit?.time_of_impact ?? 1);
  }

  tripSurface(x: number, feet: number, z: number) {
    const dx = Math.sin(this.facing), dz = Math.cos(this.facing);
    const torso = this.physics.restSurface(x + dx * 0.56, feet, z + dz * 0.56, this.collider);
    const head = this.physics.restSurface(x + dx, feet, z + dz, this.collider);
    return torso === undefined ? head ?? feet : Math.max(torso, head ?? torso);
  }

  private frogOverlap() {
    this.sweepRotation.setFromAxisAngle(up, this.facing);
    const position = this.shapeOrigin(0.31, 0.06);
    this.separation.set(0, 0, 0);
    this.physics.world.intersectionsWithShape(position, this.sweepRotation, this.frog, collider => {
      const hit = collider.contactShape(this.frog, position, this.sweepRotation, 0);
      if (hit && hit.distance < -0.012) {
        const length = Math.hypot(hit.normal1.x, hit.normal1.z);
        if (length > 0.15) {
          const push = (-hit.distance + contactGap) / length ** 2;
          this.separation.x += hit.normal1.x * push;
          this.separation.z += hit.normal1.z * push;
        }
      }
      return true;
    }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
    this.separation.clampLength(0, 0.32);
    return this.separation.lengthSq() > 0;
  }

  private shapeOrigin(y: number, forward: number) {
    return this.sweepOrigin.set(this.position.x + Math.sin(this.facing) * forward,
      this.position.y - this.height + y, this.position.z + Math.cos(this.facing) * forward);
  }

  private castUpper(shape: Shape, y: number, forward: number, motion: Vector3, gap = contactGap): ColliderShapeCastHit | null {
    const hit = this.physics.world.castShape(this.shapeOrigin(y, forward), this.sweepRotation, motion, shape, gap, 1, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
    return hit && motion.dot(hit.normal1) < -1e-6 ? hit : null;
  }
}

// A low, elongated hull keeps the frog's body solid while leaving its feet and the rider's grounding to the capsule.
function frogShape() {
  const vertices = [0, 0.245, 0, 0, -0.245, 0];
  for (const y of [-0.172, 0, 0.172]) {
    const radius = y === 0 ? 1 : 0.72;
    for (let side = 0; side < 12; side++) {
      const angle = side * Math.PI / 6;
      vertices.push(Math.cos(angle) * 0.45 * radius, y, Math.sin(angle) * 0.67 * radius);
    }
  }
  return new RAPIER.ConvexPolyhedron(new Float32Array(vertices));
}
