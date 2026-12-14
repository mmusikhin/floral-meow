import RAPIER from '@dimforge/rapier3d-compat';
import type { Collider, ColliderShapeCastHit, Shape, Vector } from '@dimforge/rapier3d-compat';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { movement as config, tripDuration, tripTiming } from '../game/GameConfig';
import type { Equipment } from '../content/equipment';
import type { PhysicsWorld } from '../core/PhysicsWorld';

export const swingDuration = 0.38;
const groundSnap = 0.11;
const contactGap = 0.012;
const flatNormalY = 0.995;
const maxSlideSpeed = config.speed * config.sprintMultiplier;
const headCenter = 1.045;
const frogSeat = 0.43;
const up = new Vector3(0, 1, 0);
const escapeTurns = [0, 0.79, -0.79, 1.57, -1.57, 2.36, -2.36, Math.PI];

type PlayerState = 'idle' | 'moving' | 'jumping' | 'falling' | 'interacting' | 'tripping' | 'drowning' | 'eaten' | 'respawning';
type AdvancePlatforms = (dt: number, support: Collider | undefined, drowning: boolean) => number;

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
  private readonly fallExit = new Vector3();
  private readonly sweepRotation = new Quaternion();
  private readonly head = new RAPIER.Capsule(0.055, 0.51);
  private readonly frog = frogShape();
  private readonly collision = new RAPIER.CharacterCollision();
  facing = 0;
  previousFacing = 0;
  steps = 0;
  previousSteps = 0;
  runWeight = 0;
  grounded = false;
  state: PlayerState = 'idle';
  transition = 0;
  landing = 0;
  riderLift = 0;
  attackTimer = 0;
  private mounted = false;
  private airborneJump = false;
  private mountShifting = false;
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
    this.steps = this.previousSteps = this.runWeight = 0;
    this.body.setTranslation(this.position, true);
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
    this.physics.world.step();
    this.velocity.set(0, 0, 0); this.buffer = this.coyote = this.landing = this.attackTimer = 0;
    this.tripCooldown = 0; this.tripContact = undefined;
    this.mounted = this.mountShifting = false;
    this.fallExit.set(0, 0, 0);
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
  dropProne(speed: number) {
    this.halt();
    this.dropPhase = 'falling';
    this.state = 'falling'; this.transition = 0; this.velocity.y = -speed;
  }

  halt() {
    this.velocity.x = this.velocity.z = this.buffer = this.attackTimer = 0;
    this.previous.copy(this.position);
    this.previousFacing = this.facing;
    this.previousSteps = this.steps;
    this.runWeight = 0;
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
    this.previousSteps = this.steps;
    this.runWeight = 0;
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
    let jumped = false;
    const canJump = item === 'frog' ? this.grounded : this.coyote > 0;
    if (!locked && (pogo ? this.grounded : this.buffer > 0 && canJump)) {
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
    let support = !sinking && this.desired.y < 0
      ? this.prepareLanding(wasGrounded && !x && !z && !this.mountShifting) : undefined;
    this.moveCapsule(this.desired, !support && wasGrounded && !sinking);
    const result = this.travel;
    const tripping = this.fallingProne || this.state === 'tripping';
    const recoveredFloorMotion = wasGrounded && !jumped && !sinking && this.retryAlongFloor();
    let floorContact = recoveredFloorMotion;
    this.slide.set(0, 0, 0);
    let unstableContact = false;
    let approachingTop = false;
    let clearBarrier = false;
    let terrainContact = false;
    let rimSupport: Collider | undefined;
    let tripHit: number | undefined;
    const feet = this.position.y + result.y - this.height;
    if (support && result.distanceToSquared(this.desired) > 0.000004) {
      // Another collider may have stopped us short of the predicted landing.
      support = this.physics.landingBelow(this.position.x + result.x, feet, this.position.z + result.z, 0.004)?.collider;
    }
    const risingOntoLedge = !wasGrounded && !this.airborneJump && this.velocity.y <= 0 && result.y > 0.006;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const contact = this.controller.computedCollision(i, this.collision);
      const collider = contact?.collider;
      if (!collider || !contact) continue;
      const id = collider.handle, normal = contact.normal1;
      const cliff = this.physics.cliffFaces.has(id);
      const terrain = this.physics.isTerrain(collider);
      terrainContact ||= terrain;
      const barrier = this.physics.isBarrier(collider);
      const edge = normal.y > 0.05 && this.physics.needsEdgeFooting(collider);
      const supported = support === collider || edge && !barrier && !risingOntoLedge
        && this.physics.edgeFooting(collider, this.position.x + result.x, feet, this.position.z + result.z);
      if (supported) rimSupport = collider;
      if (edge && !supported && !barrier && this.airborneJump && this.velocity.y <= 0
        && this.desired.x * normal.x + this.desired.z * normal.z < -0.009
        && this.physics.edgeFooting(collider, this.position.x + this.desired.x * 4, feet, this.position.z + this.desired.z * 4)) {
        approachingTop = true;
      } else if (cliff || edge && !supported) {
        unstableContact = true;
        clearBarrier ||= barrier;
        this.slide.x += normal.x; this.slide.z += normal.z;
        if (barrier && Math.hypot(normal.x, normal.z) < 0.15) {
          const centre = collider.translation();
          this.slide.x += this.position.x - centre.x;
          this.slide.z += this.position.z - centre.z;
        }
      } else if (supported || normal.y >= (mounted && terrain ? flatNormalY : 0.71)) floorContact = true;
      if (this.physics.tripHazards.has(id) && Math.abs(normal.y) < 0.65) tripHit ??= id;
    }
    const reportsGround = (recoveredFloorMotion || this.controller.computedGrounded()) && !jumped && this.velocity.y <= 0 && !sinking;
    // On a bevel the rounded capsule can report a landing even as the frog
    // slides past the edge. Verify support below the feet as for ground snap.
    const validFooting = !!support || floorContact || reportsGround && !unstableContact && !approachingTop
      && this.physics.hasFooting(this.position.x + result.x, feet, this.position.z + result.z, this.collider);
    let grounded = !!support || reportsGround && validFooting;
    // Keep the continuous slide along a cliff unless the capsule actually stalls.
    if (this.velocity.y <= 0 && unstableContact && !validFooting && result.y > this.desired.y + 0.006
      && (!terrainContact || result.lengthSq() < 0.000001)) {
      // Separate gently from an unsupported rim. Accumulated fall speed must not
      // turn into an extra horizontal kick when the capsule catches the edge.
      if (clearBarrier && this.slide.lengthSq() < 0.001) this.slide.set(-Math.sin(this.facing), 0, -Math.cos(this.facing));
      this.slide.normalize().multiplyScalar(clearBarrier ? 0.057 : 0.038);
      this.slide.y = Math.max(this.desired.y, -0.043);
      this.separation.copy(this.slide).setY(0);
      this.limitStraightMotion(this.slide, mounted, tripping);
      if (this.slide.lengthSq() < 0.00005) {
        this.slide.copy(this.separation);
        this.limitStraightMotion(this.slide, mounted, tripping);
      }
      result.copy(this.slide);
      grounded = !sinking && this.physics.hasFooting(
        this.position.x + result.x, this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
    }
    const movedY = result.y;
    const movedX = result.x, movedZ = result.z;
    terrainContact = this.limitUpperBody(result, mounted, tripping) || terrainContact;
    if (Math.hypot(result.x - movedX, result.y - movedY, result.z - movedZ) > 0.002) {
      const x = this.position.x + result.x, y = this.position.y + result.y - this.height, z = this.position.z + result.z;
      if (support) support = this.physics.landingBelow(x, y, z, 0.004)?.collider;
      grounded = !sinking && !jumped && this.velocity.y <= 0 && (!!support || this.physics.hasFooting(x, y, z, this.collider)
        || !!rimSupport && this.physics.edgeFooting(rimSupport, x, y, z));
    }
    if (!wasGrounded && !grounded && !approachingTop && this.velocity.y <= 0 && result.y > 0.002) {
      result.y = 0;
      this.limitStraightMotion(result, mounted, tripping);
    }
    if (!locked && !grounded && this.desired.y < -0.015 && result.y > -0.008 && result.lengthSq() < 0.00022
      && this.releaseBlockedFall(terrainContact, mounted)) {
      grounded = this.physics.hasFooting(this.position.x + result.x,
        this.position.y + result.y - this.height, this.position.z + result.z, this.collider);
      this.fallExit.copy(result).setY(0).normalize();
    } else if (!terrainContact || grounded || result.y < -0.025 || this.velocity.y >= 0) {
      this.fallExit.set(0, 0, 0);
    }
    if (terrainContact && !grounded && this.velocity.y <= 0) {
      // Carry the resolved slide into the next step so held input cannot push
      // the player straight back into the same corner. Bound the kick from a long fall.
      const sideSpeed = Math.hypot(result.x, result.z) / dt;
      if (sideSpeed > maxSlideSpeed) result.multiplyScalar(maxSlideSpeed / sideSpeed);
      this.velocity.x = result.x / dt;
      this.velocity.z = result.z / dt;
    }
    if (grounded) {
      // Suppress tiny contact corrections on supported bevels.
      if ((mounted || rimSupport) && wasGrounded && !x && !z && !this.mountShifting && result.lengthSq() < 0.000009) {
        result.set(0, 0, 0);
        this.velocity.x = this.velocity.z = 0;
      }
      this.airborneJump = false;
      if (!wasGrounded) this.landing = 0.18;
    } else if (this.velocity.y < 0 && result.y > this.desired.y + 0.006) {
      // Remove the vertical speed absorbed by the contact rather than storing it
      // while the player clears the rim. Preserve a small downward motion.
      const descent = approachingTop ? 0 : Math.min(0, result.y) / dt;
      this.velocity.y = Math.max(this.velocity.y, descent - (terrainContact ? 1.8 : 1.2));
    }
    if (grounded || (this.velocity.y > 0 && result.y < this.desired.y * 0.55)) this.velocity.y = 0;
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
    // Count paw contacts from actual ground travel, shared by animation and audio.
    if (!grounded) {
      this.steps = this.previousSteps = 0;
    } else if (this.state === 'moving') {
      const travel = Math.hypot(result.x, result.z);
      this.runWeight = MathUtils.smoothstep(travel / dt, config.speed, config.speed * config.sprintMultiplier);
      this.steps += travel / MathUtils.lerp(1.08, 1.20, this.runWeight);
    }
    if (this.advancePlatforms) {
      const carried = this.advancePlatforms(dt, grounded ? support ?? rimSupport : undefined, sinking);
      this.position.y += carried;
      this.carriedByPlatform = carried !== 0;
    }
    this.body.setNextKinematicTranslation(this.position);
    this.physics.world.step();
  }

  private prepareLanding(braking: boolean) {
    const { x, y, z } = this.position, feet = y - this.height;
    const motion = this.desired;
    let landing = this.physics.landingBelow(x + motion.x, feet, z + motion.z, -motion.y);
    if (!landing && braking && (motion.x || motion.z)) {
      // Releasing movement must not carry the player off the last supported point.
      landing = this.physics.landingBelow(x, feet, z, -motion.y);
      if (landing) {
        motion.x = motion.z = 0;
        this.velocity.x = this.velocity.z = 0;
      }
    }
    if (landing) motion.y = landing.dy;
    return landing?.collider;
  }

  private retryAlongFloor() {
    const wanted = Math.hypot(this.desired.x, this.desired.z);
    if (wanted < 0.015 || Math.hypot(this.travel.x, this.travel.z) > wanted * 0.92) return false;
    let top: number | undefined;
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const contact = this.controller.computedCollision(i, this.collision);
      if (!contact?.collider || contact.normal1.y < flatNormalY) return false;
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

  private releaseBlockedFall(terrainContact: boolean, mounted: boolean) {
    const hit = this.upperHit(this.slide.set(0, this.desired.y, 0), mounted, false);
    const prop = hit && this.physics.needsEdgeFooting(hit.collider);
    if (!terrainContact && !prop && !(hit && this.physics.isTerrain(hit.collider))) return false;
    // Opposing surfaces can alternate as the nearest hit. Keep the same way
    // out of the gap while it still clears the feet, head and mount.
    if (this.fallExit.lengthSq() > 0) {
      for (const y of [-0.04, 0]) {
        this.slide.copy(this.fallExit).multiplyScalar(0.042).setY(y);
        this.limitStraightMotion(this.slide, mounted, false);
        if (this.slide.lengthSq() > 0.0004) {
          this.travel.copy(this.slide);
          return true;
        }
      }
    }
    const nx = hit?.normal1.x ?? 0, nz = hit?.normal1.z ?? 0;
    const obstacle = prop ? hit.collider.translation() : undefined;
    const outward = Math.hypot(nx, nz) > 0.05 ? Math.atan2(nx, nz)
      : obstacle ? Math.atan2(this.position.x - obstacle.x, this.position.z - obstacle.z) : this.facing + Math.PI;
    this.separation.copy(this.travel);
    let best = 0.008;
    // Test the same short movement against all hulls. Allow a sideways step only
    // when falling between two surfaces cannot continue straight down.
    for (const y of [-0.04, 0]) {
      for (const turn of escapeTurns) {
        const angle = outward + turn;
        const motion = this.slide.set(Math.sin(angle) * 0.042, y, Math.cos(angle) * 0.042);
        this.limitStraightMotion(motion, mounted, false);
        const score = -motion.y * 0.45 + Math.hypot(motion.x, motion.z) * (0.85 - Math.abs(turn) * 0.075)
          + motion.dot(this.fallExit) * 0.35;
        if (score <= best) continue;
        best = score;
        this.separation.copy(motion);
      }
      if (best > 0.026) break;
    }
    this.travel.copy(this.separation);
    return best > 0.008;
  }

  private limitUpperBody(motion: Vector3, mounted: boolean, tripping: boolean) {
    if (motion.lengthSq() < 1e-10) return false;
    let terrainContact = false;
    for (let i = 0; i < 3; i++) {
      const hit = this.upperHit(motion, mounted, tripping);
      if (!hit) return terrainContact;
      const terrain = this.physics.isTerrain(hit.collider);
      terrainContact ||= terrain;
      const normal = hit.normal1;
      const remaining = 1 - hit.time_of_impact;
      let clipped = remaining * motion.dot(normal);
      if ((terrain || this.physics.needsEdgeFooting(hit.collider)) && normal.y > 0 && normal.y < flatNormalY && this.velocity.y <= 0) {
        // Remove inward input separately so leaning into a shelf or an NPC's
        // rounded head cannot turn horizontal movement into lift.
        const inward = Math.min(0, motion.x * normal.x + motion.z * normal.z);
        const push = remaining * inward / (normal.x * normal.x + normal.z * normal.z);
        motion.x -= normal.x * push;
        motion.z -= normal.z * push;
        clipped -= remaining * inward;
      }
      if (terrain) clipped -= 0.0002;
      motion.x -= normal.x * clipped;
      motion.y -= normal.y * clipped;
      motion.z -= normal.z * clipped;
      // The corrected direction also has to clear ground-level and neighbouring colliders.
      this.moveCapsule(motion, false);
    }
    // At corners, resolving the capsule can redirect it back towards the head or the mount.
    // Stop the remaining straight motion where the first part of the player makes contact.
    return this.limitStraightMotion(motion, mounted, tripping) || terrainContact;
  }

  private limitStraightMotion(motion: Vector3, mounted: boolean, tripping: boolean) {
    const hit = this.upperHit(motion, mounted, tripping);
    const limit = hit?.time_of_impact ?? 1;
    const feetHit = this.physics.world.castShape(this.position, this.sweepRotation.identity(), motion, this.collider.shape,
      config.skin, limit, false, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.body);
    motion.multiplyScalar(feetHit?.time_of_impact ?? limit);
    return !!(hit && this.physics.isTerrain(hit.collider) || feetHit && this.physics.isTerrain(feetHit.collider));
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

  restSurface(x: number, feet: number, z: number) {
    return this.physics.restSurface(x, feet, z, this.collider);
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
