import type { Point, StoneObstacle } from './types';

const shapes = {
  oval: [[-0.5, -0.04], [-0.33, -0.41], [0, -0.5], [0.35, -0.39], [0.5, -0.06],
    [0.39, 0.33], [0.08, 0.5], [-0.31, 0.39]],
  shelf: [[-0.5, -0.34], [-0.32, -0.48], [0.43, -0.39], [0.5, 0.04], [0.36, 0.45],
    [-0.25, 0.5], [-0.49, 0.28]],
  wedge: [[-0.5, -0.35], [-0.28, -0.5], [0.45, -0.18], [0.5, 0.2], [0.17, 0.49], [-0.43, 0.27]],
  crag: [[-0.5, -0.13], [-0.27, -0.5], [0.23, -0.42], [0.5, -0.18], [0.44, 0.41],
    [-0.08, 0.5], [-0.41, 0.28]],
} as const satisfies Record<StoneObstacle['shape'], readonly Point[]>;

export const stoneTopScale = 0.98;
const footprint = Object.fromEntries(Object.entries(shapes).map(([key, outline]) => [key,
  Math.abs(outline.reduce((sum, [x, z], i) => {
    const [nextX, nextZ] = outline[(i + 1) % outline.length];
    return sum + x * nextZ - z * nextX;
  }, 0)) / 2,
]));

export function stoneFootprintArea(stone: StoneObstacle) {
  return footprint[stone.shape] * stone.size[0] * stone.size[2];
}

export function stoneOutline(stone: Pick<StoneObstacle, 'size' | 'angle' | 'shape'>): Point[] {
  const [width, , depth] = stone.size;
  const sin = Math.sin(stone.angle), cos = Math.cos(stone.angle);
  return shapes[stone.shape].map(([x, z]) => {
    const dx = x * width, dz = z * depth;
    return [cos * dx + sin * dz, cos * dz - sin * dx];
  });
}
