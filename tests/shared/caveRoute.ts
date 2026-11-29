import { caveExit, caveX } from '../../src/content/cave';
import type { Point } from '../../src/content/types';

const waypoint = (x: number, z: number, jump = false): { at: Point; jump: boolean } => ({ at: [caveX + x, z], jump });

export const caveRoute = [
  waypoint(1.10, 3.80), waypoint(1.10, -2.85), waypoint(0.90, -4.34), waypoint(0.90, -7.04, true),
  waypoint(0.45, -7.57), waypoint(-2.05, -8.02), waypoint(-2.05, -10.83), waypoint(-1.72, -11.51),
  waypoint(0.63, -12.22), waypoint(1.35, -13.68), waypoint(0.62, -14.55), waypoint(-0.80, -15.42),
  waypoint(-0.80, -18.12, true), waypoint(0.26, -18.71), waypoint(2.10, -19.04),
  waypoint(2.22, -21.28), waypoint(0.66, -21.97), waypoint(-0.95, -22.55), waypoint(-0.95, -25.25, true),
  waypoint(-0.95, -26.40), waypoint(0, -27.65), waypoint(0, -28.72), waypoint(2.05, -29.40),
  waypoint(2.05, -32.05), waypoint(0.92, -33.0), waypoint(0.92, -35.73, true),
  waypoint(0.10, -36.10), waypoint(-1.96, -36.58), waypoint(-1.96, -39.23),
  waypoint(-1.10, -40.18), waypoint(-1.10, -42.94, true), waypoint(-1.02, -44.65),
  waypoint(-2.35, -45.13), { at: caveExit, jump: false },
];
