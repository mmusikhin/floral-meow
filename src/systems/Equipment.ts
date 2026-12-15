import type { Point } from '../content/types';
import { shieldPose } from '../content/equipment';

function relativeAngle(x: number, z: number, facing: number, [tx, tz]: Point) {
  const dx = tx - x, dz = tz - z;
  const sin = Math.sin(facing), cos = Math.cos(facing);
  return Math.atan2(dx * cos - dz * sin, dx * sin + dz * cos);
}

export function shieldBlocks(x: number, z: number, facing: number, attacker: Point) {
  const angle = relativeAngle(x, z, facing, attacker);
  // The shield covers the flank of the carrying paw, up to a square side hit.
  return angle >= -Math.PI / 4 && angle <= Math.PI / 2 + 1e-10;
}

export function shieldReach(facing: number, attackHeading: number) {
  const approach = attackHeading + Math.PI - facing;
  const edge = approach - shieldPose.yaw;
  return Math.max(0.44, shieldPose.x * Math.sin(approach) + shieldPose.z * Math.cos(approach)
    + shieldPose.halfWidth * Math.abs(Math.sin(edge)) + shieldPose.faceDepth * Math.max(0, Math.cos(edge)));
}

export function swordReaches(x: number, z: number, facing: number, target: Point) {
  return Math.hypot(target[0] - x, target[1] - z) <= 1.9
    && Math.abs(relativeAngle(x, z, facing, target)) <= Math.PI / 3;
}

