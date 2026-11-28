import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace,
} from 'three';

export type RGB = readonly [number, number, number];
export function mix(a: RGB, b: RGB, amount: number): RGB {
  return [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
}
export function smooth(value: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function texture(name: string, size: number, sample: (u: number, v: number) => RGB) {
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
  map.magFilter = LinearFilter;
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

// Warp the broad patches in two directions so the small repeating maps have no straight grid.
function washes(u: number, v: number) {
  const x = u + 0.17 * tileNoise(u, v, 3, 4);
  const y = v + 0.19 * tileNoise(u + 0.41, v, 4, 3);
  return smooth(tileNoise(x, y, 4) * 0.8 + tileNoise(u, v, 8, 7) * 0.2, 0.17, 0.76);
}

const tau = Math.PI * 2;
const ripples = [
  [0.17, 0.21, 0.113], [0.60, 0.09, 0.086], [0.38, 0.47, 0.094],
  [0.80, 0.35, 0.12], [0.13, 0.76, 0.073], [0.64, 0.72, 0.148], [0.97, 0.91, 0.10],
];

export const surfaces = {
  fur: texture('Animals · soft fur', 64, (u, v) => {
    const shade = tileNoise(u, v, 7) * 0.69 + tileNoise(u, v, 13, 9) * 0.31;
    return mix([220, 212, 206], [255, 250, 243], shade);
  }),
  meadow: texture('Meadow · painted washes', 64, (u, v) =>
    mix([231, 238, 213], [255, 255, 246], washes(u, v))),
  path: texture('Trail · warm sand', 64, (u, v) =>
    mix([232, 222, 201], [255, 251, 236], washes(u, v))),
  wood: texture('Wood · satin grain', 64, (u, v) => {
    const drift = tileNoise(u, v, 3, 2);
    const grain = Math.cos(tau * (u * 5 + drift * 0.46));
    return mix([211, 182, 157], [255, 247, 225], 0.43 + drift * 0.36 + grain * 0.15);
  }),
  endGrain: texture('Wood · growth rings', 32, (u, v) => {
    const x = u - 0.47, z = v - 0.51;
    const radius = Math.hypot(x, z) + 0.019 * Math.sin(x * 9 + z * 5);
    const rings = smooth(Math.cos(tau * radius * 10), 0.32, 1);
    return mix([253, 225, 180], [198, 156, 119], 0.31 * rings);
  }),
  birch: texture('Birch · bark marks', 64, (u, v) => {
    const band = v * 7, row = Math.floor(band);
    const offset = (row * 0.381966 + 0.12) % 1;
    const wrapped = u - offset - Math.round(u - offset);
    const distance = Math.abs(wrapped);
    const length = 0.062 + row % 3 * 0.03;
    const mark = (1 - smooth(distance, length * 0.67, length))
      * (1 - smooth(Math.abs(band % 1 - 0.5 + wrapped * 0.23), 0.04, 0.15));
    const bark = mix([226, 219, 207], [255, 251, 232], washes(u, v));
    return mix(bark, [159, 137, 127], mark);
  }),
  leaves: texture('Canopy · soft clusters', 64, (u, v) =>
    mix([221, 232, 211], [255, 255, 244], washes(u, v))),
  stone: texture('Stone · mineral washes', 64, (u, v) => {
    const tint = washes(u, v);
    const seam = smooth(Math.cos(tau * (v + 0.31 * tileNoise(u, v, 4, 3))), 0.83, 0.99);
    return mix([207, 207, 212], [255, 247, 231], 0.18 + tint * 0.68 + seam * 0.12);
  }),
  water: texture('River · tapered glints', 64, (u, v) => {
    let crest = 0;
    for (const [x, y, length] of ripples) {
      const dx = u - x - Math.round(u - x);
      const dz = v - y - Math.round(v - y);
      const taper = 1 - (dx / length) ** 2;
      const arc = 0.029 * (1 - taper);
      crest = Math.max(crest, smooth(taper, 0, 0.37)
        * (1 - smooth(Math.abs(dz - arc), 0.006, 0.021)));
    }
    const shade = 155 + 84 * washes(u, v);
    return [shade, 255 * crest, shade];
  }),
};

// Alpha maps sample the green channel as linear coverage.
export const softMask = texture('Soft radial falloff', 32, (u, v) => {
  const radius = Math.hypot(u * 2 - 1, v * 2 - 1);
  const opacity = 255 * (1 - smooth(radius, 0.17, 0.98));
  return [opacity, opacity, opacity];
});
softMask.colorSpace = NoColorSpace;
