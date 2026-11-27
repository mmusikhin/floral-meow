import type { Checkpoint, Point } from './types';

export const caveX = 1200;
export const caveEntry: Checkpoint = { id: 'cave-entry', at: [caveX, 6], facing: Math.PI, radius: 0, cameraPitch: 0.22 };
export const caveOpeningZ = -30.06;
export const forestOpening: Point = [50, 25.28];
export const caveMouth: Checkpoint = { id: 'cedar-mouth', at: [forestOpening[0], forestOpening[1] + 0.18],
  facing: 0, radius: 0, cameraPitch: 0.22 };
export const caveExit: Point = [caveX, caveOpeningZ - 0.60];

export function crossesCaveOpening(x: number, z: number) {
  return z <= caveOpeningZ && Math.abs(x - caveX) < 1.24;
}

export function forestPosition(x: number, z: number): Point {
  return [forestOpening[0] - (x - caveX), forestOpening[1] - (z - caveOpeningZ)];
}
export const caveCreatures: readonly Point[] = [
  [caveX - 2.20, 2.75], [caveX + 2.28, 1.03], [caveX + 3.85, -4.45], [caveX - 2.78, -6.25],
  [caveX - 4.32, -10.58], [caveX + 2.09, -12.30], [caveX - 2.87, -14.73],
  [caveX + 4.10, -17.95], [caveX + 2.22, -20.36], [caveX - 4.25, -24.60], [caveX + 2.16, -26.4],
];
// Each rib of stone leaves one gap on an alternating side of the passage.
export const caveGates = [
  { z: -3.9, left: 1.05, right: 4.73 },
  { z: -10.1, left: -4.70, right: -1.02 },
  { z: -16.65, left: 0.93, right: 4.68 },
  { z: -22.70, left: -4.62, right: -0.95 },
] as const;
export const twigs: readonly Point[] = [
  [caveX - 0.55, 2.5], [caveX + 0.47, 0.7], [caveX - 2.78, -0.65], [caveX + 2.65, -1.65],
  [caveX + 1.11, -3.45], [caveX + 2.27, -4.9], [caveX - 0.70, -6.0], [caveX - 2.75, -7.25],
  [caveX - 1.63, -8.95], [caveX + 0.28, -9.9], [caveX + 2.61, -11.05],
  [caveX + 1.53, -12.55], [caveX - 0.46, -13.6], [caveX - 2.72, -14.9],
  [caveX - 1.1, -16.1], [caveX + 0.87, -17.0], [caveX + 2.70, -18.3],
  [caveX + 1.55, -19.75], [caveX - 0.44, -20.85], [caveX - 2.50, -22.15],
  [caveX - 0.98, -23.45], [caveX + 1.28, -24.55], [caveX + 0.26, -26.32],
  [caveX + 1.64, -4.48], [caveX + 3.72, -3.62], [caveX - 3.52, -9.98], [caveX - 1.39, -10.87],
  [caveX + 1.58, -16.89], [caveX + 3.54, -16.20], [caveX - 3.61, -22.3], [caveX - 1.40, -22.95],
];
