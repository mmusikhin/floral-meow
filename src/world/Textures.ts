import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, SRGBColorSpace,
} from 'three';

export type RGB = readonly [number, number, number];
export function mix(a: RGB, b: RGB, amount: number): RGB {
  return [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
}
export function smooth(value: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function texture(name: string, size: number, sample: (u: number, v: number) => RGB, pixelated = false) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = sample((x + 0.5) / size, (y + 0.5) / size);
      const offset = (y * size + x) * 4;
      data[offset] = r; data[offset + 1] = g; data[offset + 2] = b; data[offset + 3] = 255;
    }
  }
  const map = new DataTexture(data, size, size);
  map.name = name;
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = pixelated ? NearestFilter : LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function hash(x: number, y: number) {
  let n = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967295;
}

export function tileNoise(u: number, v: number, columns: number, rows = columns) {
  const x = u * columns, y = v * rows, i = Math.floor(x), j = Math.floor(y);
  const ux = smooth(x - i, 0, 1), vy = smooth(y - j, 0, 1);
  const x0 = (i % columns + columns) % columns, x1 = (x0 + 1) % columns;
  const y0 = (j % rows + rows) % rows, y1 = (y0 + 1) % rows;
  const low = hash(x0, y0) * (1 - ux) + hash(x1, y0) * ux;
  const high = hash(x0, y1) * (1 - ux) + hash(x1, y1) * ux;
  return low * (1 - vy) + high * vy;
}

const tau = Math.PI * 2;
export const surfaces = {
  fur: texture('Animals · soft fur', 64, (u, v) => {
    const mottling = tileNoise(u, v, 8, 8), strokes = tileNoise(u, v, 37, 18);
    return mix([200, 190, 181], [255, 249, 240], 0.18 + mottling * 0.46 + strokes * 0.32);
  }),
  meadow: texture('Meadow · moss and blades', 64, (u, v) => {
    const moss = tileNoise(u, v, 7), blades = tileNoise(u + v, v, 39, 29);
    const fresh = Math.round(smooth(moss + blades * 0.48, 0.43, 1.1) * 5) / 5;
    return mix([189, 194, 171], [244, 244, 212], fresh);
  }, true),
  path: texture('Trail · sand and gravel', 64, (u, v) => {
    const gravel = tileNoise(u, v, 30);
    const tint = 0.35 + tileNoise(u, v, 5) * 0.45 + gravel * 0.2;
    return mix(mix([174, 145, 112], [255, 245, 220], tint), [120, 105, 93], smooth(gravel, 0.84, 1) * 0.3);
  }, true),
  wood: texture('Wood · grain and knots', 64, (u, v) => {
    const warp = tileNoise(u, v, 5, 3);
    const grain = Math.sin(tau * (u * 9 + warp * 0.51));
    const bark = tileNoise(u, v, 32, 5);
    const shade = 0.48 + grain * 0.18 + bark * 0.25 - smooth(bark, 0.71, 0.99) * 0.18;
    return mix([121, 104, 92], [255, 242, 213], shade);
  }, true),
  leaves: texture('Canopy · leaf clusters', 64, (u, v) => {
    const clusters = tileNoise(u, v, 10, 10), glints = tileNoise(u + v, v, 29, 35);
    const t = Math.round((0.21 + clusters * 0.66 + glints * 0.17) * 6) / 6;
    return mix([123, 134, 107], [255, 253, 224], t);
  }, true),
  stone: texture('Stone · flecks and veins', 64, (u, v) => {
    const strata = tileNoise(u, v, 6, 14), grain = tileNoise(u, v, 42);
    const vein = smooth(Math.sin(tau * (v * 3 + strata * 0.39)), 0.96, 1) * 0.13;
    return mix([152, 153, 148], [251, 245, 224], strata * 0.35 + grain * 0.4 + vein + 0.16);
  }, true),
  water: texture('River · reflected ripples', 64, (u, v) => {
    const broad = tileNoise(u, v, 5, 8), little = tileNoise(u, v, 11, 24);
    const ripple = Math.sin(tau * (v * 8 + broad * 0.7 + u));
    const sheen = smooth(ripple, 0.79, 1) * (0.15 + little * 0.28);
    return mix([153, 190, 220], [242, 250, 253], 0.28 + broad * 0.38 + sheen);
  }, true),
};
