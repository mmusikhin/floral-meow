import { caveExit, caveX } from '../../src/content/cave';
import type { Point } from '../../src/content/types';

export const caveRoute: readonly Point[] = [
  [caveX + 1.10, 3.80], [caveX + 1.10, -4.55], [caveX - 0.92, -5.80],
  [caveX - 0.92, -11.90], [caveX + 0.91, -13.15], [caveX + 0.91, -18.97],
  [caveX - 0.16, -20.02], [caveX - 0.16, -21.16], [caveX - 0.89, -21.91],
  [caveX - 0.85, -26.02], [caveX + 0.06, -27.86], caveExit,
];
