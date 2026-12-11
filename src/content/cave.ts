import type { Checkpoint, Point } from './types';
import { mountainCaveFacing, mountainCaveOpening } from './mountain';

export const caveX = 1200;
export const caveEntry: Checkpoint = { id: 'cave-entry', at: [caveX, 6], facing: Math.PI, radius: 0, cameraPitch: 0.22 };
export const caveBackZ = -49.55;
export const caveFrontZ = 10.7;
export const caveEndDepth = 1.2;
export const caveRoomHeight = 7.6;
export const caveWallX = caveX - 5.40;
export const cavePassageDepth = 1.68;
export const caveOpeningX = caveWallX - cavePassageDepth;
export const caveOpeningZ = -45.20;
export const caveOpeningWidth = 3.08;
export const forestRecessDepth = 2.05;
// Local (side, height, depth) of the cut in Cedar Peak, shared by both views of the passage.
export const cavePassageRows = [
  [[0.924, -0.24, -0.235], [-0.692, -0.24, -0.402]],
  [[1.072, 0.787, -0.299], [-0.786, 0.616, -0.433]],
  [[1.118, 1.885, -0.472], [-0.592, 1.663, -0.504]],
  [[0.919, 2.104, -0.332], [-0.571, 1.931, -0.349]],
  [[0.557, 2.446, -0.407], [-0.127, 2.399, -0.399]],
] as const;
export const cavePassageProfile = [...cavePassageRows.map(([left]) => left), ...cavePassageRows.map(([, right]) => right).reverse()];
export const forestOpening = mountainCaveOpening;
const forestFacing = mountainCaveFacing;
export const forestOutward: Point = [Math.sin(forestFacing), Math.cos(forestFacing)];
export const caveExitTurn = forestFacing + Math.PI / 2;
export const caveMouth: Checkpoint = { id: 'cedar-mouth', at: [forestOpening[0] + forestOutward[0] * 0.28,
  forestOpening[1] + forestOutward[1] * 0.28], facing: forestFacing, radius: 0, cameraPitch: 0.22 };
export const caveExit: Point = [caveOpeningX - 0.60, caveOpeningZ];
export const caveReturn: Point = [caveWallX + 1.55, caveOpeningZ];

export function crossesCaveOpening(x: number, z: number) {
  return x <= caveOpeningX && Math.abs(z - caveOpeningZ) < 1.24;
}

export function forestPosition(x: number, z: number): Point {
  const dx = x - caveOpeningX, dz = z - caveOpeningZ;
  const sin = Math.sin(caveExitTurn), cos = Math.cos(caveExitTurn);
  return [forestOpening[0] + dx * cos + dz * sin, forestOpening[1] - dx * sin + dz * cos];
}

export function entersCaveOpening(x: number, z: number, feet: number) {
  const dx = x - forestOpening[0], dz = z - forestOpening[1];
  const ahead = dx * forestOutward[0] + dz * forestOutward[1];
  const side = dx * forestOutward[1] - dz * forestOutward[0];
  if (feet >= 0.85 || ahead < -forestRecessDepth || ahead > -1.08 || side < -0.61 || side > 0.86) return;
  return Math.max(-0.49, Math.min(0.49, side));
}
export const caveCreatures: readonly Point[] = [
  [caveX - 2.20, 2.75], [caveX + 2.28, 1.03], [caveX + 3.85, -4.20], [caveX - 3.28, -7.18],
  [caveX - 4.32, -10.58], [caveX + 2.09, -12.30], [caveX - 2.87, -14.73],
  [caveX + 4.10, -17.95], [caveX + 3.64, -20.36], [caveX - 4.25, -25.24], [caveX + 2.16, -26.4],
  [caveX - 3.82, -30.14], [caveX + 3.71, -32.18], [caveX - 3.80, -36.4], [caveX + 2.75, -38.64],
  [caveX + 3.61, -43.15], [caveX - 3.65, -47.19],
];
export const caveCreatureRadius = 0.45;
export const caveCreatureHeight = 0.96;
const crystalRows = [
  [2.5, 0, -3.72, -1.35, 2.58, 4.39],
  [1.38, -4.44, -2.83, -0.86, 0.36, 1.84, 3.55],
  [0.25, -4.76, -2.45, -0.36, 2.94, 4.66],
  [-0.78, -4.81, -3.63, -2.85, -1.34, 0.38, 1.89, 3.18, 4.36],
  [-1.65, -3.72, -1.72, 0.11, 2.46, 3.70, 4.88],
  [-2.75, -4.71, -3.02, -1.90, 0.30, 1.89, 2.89, 3.79, 4.86],
  [-3.95, -4.65, -3.73, -2.71, -1.54, -0.31, 2.16, 3.38, 4.65],
  [-7.12, -4.94, -3.98, -2.25, -1.26, 1.95, 2.82, 3.70, 4.76],
  [-8.55, -5.03, -4.13, -3.22, -0.84, 0.10, 1.02, 2.05, 2.97, 3.87, 4.85],
  [-9.67, -4.72, -3.83, -2.87, -1.14, -0.28, 0.69, 1.64, 2.57, 3.46, 4.55],
  [-10.92, -4.88, -3.52, -2.85, -0.60, 0.30, 1.26, 2.30, 3.26, 4.38],
  [-11.92, -4.68, -3.72, -2.75, 1.31, 3.06, 4.05, 4.97],
  [-13.28, -4.89, -3.92, -2.93, -2.03, -1.07, -0.06, 2.51, 3.62, 4.69],
  [-14.33, -4.83, -3.93, -2.85, -1.96, -1.02, 2.52, 3.59, 4.57],
  [-15.46, -4.93, -3.91, -2.87, -2.05, 0.54, 1.46, 2.41, 3.35, 4.40],
  [-18.01, -4.89, -3.96, -2.92, -2.05, 1.05, 2.15, 3.12, 4.91],
  [-19.40, -4.87, -3.86, -2.86, -1.85, -0.92, 0.19, 1.03, 3.64, 4.77],
  [-20.50, -4.78, -3.83, -2.91, -1.96, -1.02, 0.03, 1.28, 4.72],
  [-21.54, -4.76, -3.80, -2.89, -1.93, -1.00, -0.06, 3.14, 4.16, 5.03],
  [-22.47, -4.96, -4.02, -3.01, -2.08, 0.57, 1.70, 2.74, 3.72, 4.66],
  [-25.54, -4.98, -3.32, -2.32, 0.31, 1.38, 2.39, 3.46, 4.65],
  [-26.76, -4.74, -3.74, -2.84, -1.94, 0.87, 1.79, 2.85, 3.88, 4.88],
  [-28.10, -4.78, -3.85, -2.94, -1.97, -0.98, 0.99, 2.01, 2.97, 3.98, 4.89],
  [-29.36, -4.85, -3.78, -2.89, -1.94, -1.03, 2.64, 3.65, 4.72],
  [-30.64, -4.91, -3.91, -2.84, -1.89, -0.90, 0.15, 1.12, 3.06, 4.07, 5.03],
  [-31.76, -4.89, -3.88, -2.82, -1.97, -1.02, 0.10, 1.12, 3.16, 4.83],
  [-33.02, -4.84, -3.78, -2.77, -1.81, -0.65, 2.40, 3.41, 4.60],
  [-35.86, -4.86, -4.05, -3.03, -2.16, -1.22, 2.14, 3.07, 4.10, 4.94],
  [-37.15, -4.91, -3.87, -2.94, -0.88, 0.08, 1.07, 2.14, 3.10, 4.06, 5.03],
  [-38.38, -4.92, -3.87, -2.88, -0.83, 0.13, 1.11, 3.74, 4.81],
  [-39.66, -4.81, -3.72, -2.75, 0.32, 1.31, 2.32, 3.27, 4.24, 5.01],
  [-42.87, -4.88, -3.86, -2.88, 0.41, 1.44, 2.43, 4.67],
  [-44.0, -4.91, -3.8, -2.79, -1.92, 0.66, 1.68, 2.59, 3.58, 4.62],
  [-45.45, -0.02, 1.03, 2.08, 3.06, 4.14, 5.02],
  [-46.53, -4.88, -3.84, -2.84, -1.9, -0.92, 0.21, 1.24, 2.39, 3.49, 4.58],
] as const;
const scatteredCrystals = crystalRows.flatMap(([z, ...offsets], row) => offsets.map((x, column) => ({
  at: [caveX + x, z + (row === 0 && column === 0 ? 0 : Math.sin(row * 2.3 + column * 3.1) * 0.18)] as Point,
  radius: 0.25 + (row * 3 + column) % 4 * 0.021,
  height: 0.28 + (row + column * 2) % 5 * 0.022,
}))).filter(({ at: [x, z] }) => caveCreatures.every(([cx, cz]) => Math.hypot(x - cx, z - cz) > 0.69));

// Paired crystal rows span the corridor. The clear ground between bands gives room to line up the next jump.
const crystalBands = [-5.24, -5.94, -16.31, -17.05, -23.43, -24.14, -33.90, -34.64, -41.10, -41.84].flatMap((z, row) =>
  Array.from({ length: 13 }, (_, i) => ({
    at: [caveX + (i - 6) * 0.865 + (row % 2 ? 0.06 : -0.06), z + Math.sin(i * 1.7 + row) * 0.08] as Point,
    radius: 0.365 + (i + row) % 3 * 0.016,
    height: 0.34 + (i * 2 + row) % 5 * 0.023,
  })));
export const caveCrystals = [...scatteredCrystals, ...crystalBands];
