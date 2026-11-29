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
export const caveCreatureRadius = 0.45;
export const caveCreatureHeight = 0.96;
const crystalRows = [
  [2.5, 0, -3.72, -1.35, 2.58, 4.39],
  [0.25, -4.76, -2.45, -0.36, 2.94, 4.66],
  [-1.65, -3.72, -1.72, 0.11, 2.46, 3.70],
  [-3.9, -4.63, -2.71, -1.28, -0.17, 2.53],
  [-6.35, -4.21, -2.16, 0.23, 1.48, 4.54],
  [-8.75, -4.70, -2.46, 0.14, 1.76, 3.16, 4.76],
  [-11.2, -3.22, -1.99, 0.13, 1.40, 3.55],
  [-13.75, -4.75, -3.23, -1.52, -0.40, 2.31, 4.67],
  [-15.95, -4.30, -2.01, 0.04, 2.49, 4.13],
  [-18.35, -4.66, -2.68, -0.37, 2.43, 3.27],
  [-20.55, -4.10, -2.01, -0.98, 0.99, 3.74, 4.71],
  [-22.65, -4.76, -2.49, 0.14, 1.57, 2.98],
  [-24.8, -3.47, -2.17, 0.26, 2.30, 4.69],
  [-27.1, -4.7, -2.85, -1.63, 0.92, 3.46],
  [1.38, -4.44, -2.83, -0.86, 0.36, 1.84, 3.55],
  [-0.78, -3.63, -2.85, -1.34, 0.38, 1.89, 4.36],
  [-2.75, -4.71, -3.02, -1.90, 0.38, 1.87, 3.49, 4.78],
  [-5.02, -3.45, -2.14, -1.49, 2.13, 3.42, 4.60],
  [-7.55, -4.64, -3.18, -1.65, -0.18, 1.03, 2.75, 4.41],
  [-9.93, -4.25, -2.79, -1.61, -0.17, 2.20, 3.88],
  [-12.55, -4.72, -3.15, -1.55, 1.69, 3.08, 4.66],
  [-14.82, -3.60, -2.12, -0.97, 0.19, 1.70, 3.61],
  [-17.20, -4.72, -3.17, -1.42, 0.12, 1.69, 3.45, 4.69],
  [-19.38, -3.74, -2.11, -1.28, 1.70, 3.28, 4.66],
  [-21.73, -4.11, -2.72, -1.73, 0.88, 2.47, 4.62],
  [-23.80, -4.74, -3.04, -1.64, -0.13, 2.08, 3.84],
  [-25.84, -3.60, -2.65, -1.60, 0.06, 1.49, 3.79],
  [-28.23, -4.32, -2.50, -0.82, 0.85, 2.02, 4.54],
] as const;
export const caveCrystals = crystalRows.flatMap(([z, ...offsets], row) => offsets.map((x, column) => ({
  at: [caveX + x, z + (row === 0 && column === 0 ? 0 : Math.sin(row * 2.3 + column * 3.1) * 0.34)] as Point,
  radius: 0.25 + (row * 3 + column) % 4 * 0.021,
  height: 0.28 + (row + column * 2) % 5 * 0.022,
}))).filter(({ at: [x, z] }) => caveCreatures.every(([cx, cz]) => Math.hypot(x - cx, z - cz) > 0.69));
