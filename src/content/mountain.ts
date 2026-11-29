import type { Point } from './types';

type Terrace = { at: Point; size: Point; elevation: number; angle?: number };
const center: Point = [50, 9];
export const summit: Terrace = { at: center, size: [11.8, 11], elevation: 21.55 };
export const peakRings: readonly Terrace[] = [
  { at: center, size: [29.5, 29], elevation: -0.24 },
  { at: center, size: [29.5, 29], elevation: 2.8 },
  { at: center, size: [27.7, 26.7], elevation: 6.6 },
  { at: center, size: [24.5, 23.8], elevation: 10.6 },
  { at: center, size: [21, 20.3], elevation: 14.7 },
  { at: center, size: [17.5, 16.3], elevation: 17.9 },
  { at: center, size: [14, 13], elevation: 20.4 },
  summit,
];
const crags = [[-0.49, -0.15], [-0.36, -0.40], [-0.02, -0.49], [0.30, -0.43],
  [0.46, -0.27], [0.51, 0.12], [0.35, 0.42], [0.05, 0.48], [-0.33, 0.43], [-0.5, 0.22]] as const;
const shelves = [[-0.5, -0.44], [0.42, -0.48], [0.50, 0.18], [0.31, 0.49],
  [-0.23, 0.53], [-0.48, 0.28]] as const;

export function terraceOutline({ at, size, angle = 0 }: Terrace, shelf = false, scale = 1): Point[] {
  const sin = Math.sin(angle), cos = Math.cos(angle);
  return (shelf ? shelves : crags).map(([x, z]) => {
    const dx = x * size[0] * scale, dz = z * size[1] * scale;
    return [at[0] + dx * cos + dz * sin, at[1] - dx * sin + dz * cos];
  });
}

export const mountainFaceDivisions = 5;
const mouthFace = 7, mouthSegment = 4;
export const mouthColumn = mouthFace * mountainFaceDivisions + mouthSegment;
const mouthRim = terraceOutline(peakRings[0]);
const [mouthX, mouthZ] = mouthRim[mouthFace], [nextX, nextZ] = mouthRim[mouthFace + 1];
const mouthT = (mouthSegment + 0.5) / mountainFaceDivisions;
export const mountainCaveOpening: Point = [mouthX + (nextX - mouthX) * mouthT, mouthZ + (nextZ - mouthZ) * mouthT];
export const mountainCaveFacing = Math.atan2(nextZ - mouthZ, mouthX - nextX);

function shelf(angle: number, elevation: number, width: number, depth: number): Terrace {
  const upper = peakRings.findIndex(ring => ring.elevation >= elevation);
  const low = peakRings[upper - 1], high = peakRings[upper];
  const t = (elevation - low.elevation) / (high.elevation - low.elevation);
  const size: Point = [low.size[0] + (high.size[0] - low.size[0]) * t, low.size[1] + (high.size[1] - low.size[1]) * t];
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const outline = terraceOutline({ at: [0, 0], size, elevation });
  const edge = Math.min(...outline.map(([x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length];
    const ex = nx - x, ez = nz - z;
    const normal = ez * dx - ex * dz;
    return normal > 0 ? (ez * x - ex * z) / normal : Infinity;
  }));
  const radius = edge + depth * 0.5 - 0.50;
  return { at: [center[0] + dx * radius, center[1] + dz * radius], elevation, size: [width, depth], angle };
}

export const ledges = [
  shelf(-1.88, 1.68, 3.30, 2.85),
  shelf(-2.018, 3.39, 2.10, 2.30),
  shelf(-2.254, 4.52, 3.42, 2.15),
  shelf(-2.478, 6.38, 2.42, 2.87),
  shelf(-2.636, 7.88, 2.68, 2.16),
  shelf(-2.925, 9.36, 3.22, 2.88),
  shelf(-2.728, 10.65, 2.50, 1.94),
  shelf(-2.487, 11.96, 2.81, 2.30),
  shelf(-2.766, 13.23, 2.58, 2.52),
  shelf(-3.069, 14.36, 2.34, 2.67),
  shelf(-3.446, 15.62, 2.86, 2.58),
  shelf(-3.747, 17.07, 2.61, 2.15),
  shelf(-3.506, 18.26, 2.65, 2.55),
  shelf(-3.909, 19.28, 2.84, 2.29),
  shelf(-4.308, 20.25, 3.08, 2.60),
];

// Include the lowest ledges, which extend beyond the main rock, in the tree clearance.
const lowRockOutlines = [terraceOutline(peakRings[0]),
  ...ledges.filter(ledge => ledge.elevation < 5).map(ledge => terraceOutline(ledge, true))];
export function clearsCedarPeak(x: number, z: number, clearance = 3.2) {
  if (Math.abs(x - center[0]) > 20 + clearance || Math.abs(z - center[1]) > 17 + clearance) return true;
  return lowRockOutlines.every(outline => {
    if (outline.every(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length];
      return (bx - ax) * (z - az) >= (bz - az) * (x - ax);
    })) return false;
    return outline.every(([ax, az], i) => {
      const [bx, bz] = outline[(i + 1) % outline.length], dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      return (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 > clearance ** 2;
    });
  });
}

export const mountainLaunch: Point = [32.10, 3.43];
export const summitHole = 0.37;
export const summitDropAt = 0.43;
const opening = terraceOutline(summit, false, summitHole);

export function insideSummitOpening(x: number, z: number) {
  return opening.every(([ax, az], i) => {
    const [bx, bz] = opening[(i + 1) % opening.length];
    return (bx - ax) * (z - az) - (bz - az) * (x - ax) >= 0;
  });
}
