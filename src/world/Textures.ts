import {
  ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace,
} from 'three';

type RGB = readonly [number, number, number];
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

// Bake small, curved leaf strokes once. Write through the tile edges so tufts never get cut in half.
function meadowTexture() {
  const size = 512;
  const strokes = new Float32Array(size * size);
  function blade(x: number, y: number, angle: number, length: number, width: number, shade: number) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const reach = Math.ceil(length + width);
    for (let j = Math.floor(y) - reach; j <= y + reach; j++) {
      for (let i = Math.floor(x) - reach; i <= x + reach; i++) {
        const t = ((i - x) * dx + (j - y) * dy) / length;
        if (t <= 0 || t >= 1) continue;
        const arc = 4 * t * (1 - t);
        const across = Math.abs((j - y) * dx - (i - x) * dy - arc * width * 0.48);
        const radius = width * arc * (1.25 - 0.65 * t);
        const coverage = 1 - smooth(across, radius - 0.65, radius + 0.65);
        const index = ((j + size) % size) * size + (i + size) % size;
        strokes[index] += coverage * (shade * (0.55 + t) - 0.11 * (1 - t));
      }
    }
  }

  for (let i = 1; i <= 1050; i++) {
    const x = hash(i, 1) * size, y = hash(i, 2) * size;
    const angle = hash(i, 3) * tau;
    const length = 4 + hash(i, 4) * 7;
    const shade = (hash(i, 5) - 0.49) * 0.46;
    blade(x, y, angle, length, length * 0.16, shade);
    if (i % 4 === 0) {
      blade(x, y, angle - 0.74, length * 0.82, length * 0.14, shade - 0.055);
      blade(x, y, angle + 0.83, length * 0.67, length * 0.12, shade + 0.045);
    }
  }

  return texture('Meadow · painted grass', size, (u, v) => {
    const wash = washes(u, v);
    const grain = tileNoise(u + v * 2, v, 47, 67);
    const moss = tileNoise(u + 0.045 * wash, v + 0.035 * grain, 15, 17);
    const leaf = strokes[Math.floor(v * size) * size + Math.floor(u * size)];
    const shade = 0.14 + 0.36 * wash + 0.26 * moss + 0.10 * grain + leaf;
    return mix([153, 183, 162], [241, 252, 192], Math.max(0, Math.min(1, shade)));
  });
}

export const surfaces = {
  fur: texture('Animals · soft fur', 64, (u, v) => {
    const shade = tileNoise(u, v, 7) * 0.69 + tileNoise(u, v, 13, 9) * 0.31;
    return mix([220, 212, 206], [255, 250, 243], shade);
  }),
  meadow: meadowTexture(),
  path: texture('Trail · brushed sand', 128, (u, v) => {
    const patches = washes(u, v) * 0.68 + tileNoise(u + v, v, 14, 11) * 0.2;
    const grit = smooth(tileNoise(u, v, 84), 0.30, 0.82);
    return mix([217, 191, 157], [255, 249, 226], patches + 0.12 * grit);
  }),
  bark: texture('Tree · painted bark', 128, (u, v) => {
    const drift = tileNoise(u, v, 3, 5);
    const ridges = smooth(tileNoise(u + drift * 0.11, v, 14, 3), 0.27, 0.81);
    return mix([166, 140, 123], [255, 235, 208], 0.15 + ridges * 0.63 + washes(u, v) * 0.22);
  }),
  canopy: texture('Tree · overlapping leaves', 128, (u, v) => {
    const row = Math.floor(v * 8), column = u * 9 + (row % 2) * 0.5;
    const x = (column % 1 - 0.5) * 2, y = (v * 8 % 1 - 0.5) * 2;
    const leaf = 1 - smooth(Math.hypot((x + 0.34 * y) * 1.65, y * 1.05), 0.52, 0.93);
    const wash = 0.17 + washes(u, v) * 0.56 + leaf * 0.27;
    return mix([186, 202, 172], [255, 255, 231], wash);
  }),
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
    const vein = smooth(Math.cos(tau * (2 * v + u + 0.39 * tileNoise(u, v, 5, 3))), 0.55, 0.99);
    const grain = tileNoise(u, v, 24, 21);
    return mix([186, 186, 196], [255, 247, 232], 0.12 + tint * 0.62 + vein * 0.16 + grain * 0.10);
  }),
  caveStone: texture('Cave · fractured slate', 128, (u, v) => {
    const x = (u + 0.091 * tileNoise(u, v, 4, 5)) * 7;
    const y = (v + 0.089 * tileNoise(u, v, 6, 4)) * 6;
    const col = Math.floor(x), row = Math.floor(y);
    let nearest = Infinity, next = Infinity, shade = 0;
    for (let j = row - 1; j <= row + 1; j++) for (let i = col - 1; i <= col + 1; i++) {
      const a = (i % 7 + 7) % 7, b = (j % 6 + 6) % 6;
      const tone = hash(a + 13, b + 7);
      const distance = (x - i - 0.14 - 0.72 * tone) ** 2 + (y - j - 0.14 - 0.72 * hash(b, a + 8)) ** 2;
      if (distance < nearest) {
        next = nearest; nearest = distance; shade = tone;
      } else next = Math.min(next, distance);
    }
    const fracture = 1 - smooth(next - nearest, 0.018, 0.16);
    const patches = washes(u, v), grit = tileNoise(u, v, 41);
    const erosion = smooth(tileNoise(u + 0.37, v, 15, 17), 0.18, 0.64);
    const stone = 0.44 + 0.09 * shade + 0.33 * patches + 0.10 * grit - fracture * erosion * 0.28;
    return mix([151, 145, 156], [251, 246, 232], stone);
  }),
  water: texture('River · tapered glints', 256, (u, v) => {
    let crest = 0, sparkle = 0;
    for (const [x, y, length] of ripples) {
      const dx = u - x - Math.round(u - x);
      const dz = v - y - Math.round(v - y);
      const taper = 1 - (dx / length) ** 2;
      const arc = 0.052 * (1 - taper) + 0.012 * Math.sin(dx * 22);
      const distance = Math.abs(dz - arc);
      crest = Math.max(crest, smooth(taper, 0, 0.51) * (1 - smooth(distance, 0.003, 0.027)));
      sparkle = Math.max(sparkle, (1 - smooth(Math.abs(dx), 0.006, 0.047))
        * (1 - smooth(distance, 0.002, 0.019)));
    }
    const shade = 155 + 84 * washes(u, v);
    return [shade, 255 * crest, 255 * sparkle];
  }),
};
surfaces.endGrain.wrapS = surfaces.endGrain.wrapT = ClampToEdgeWrapping;

// Alpha maps sample the green channel as linear coverage.
export const softMask = texture('Soft radial falloff', 32, (u, v) => {
  const radius = Math.hypot(u * 2 - 1, v * 2 - 1);
  const opacity = 255 * (1 - smooth(radius, 0.17, 0.98));
  return [opacity, opacity, opacity];
});
softMask.colorSpace = NoColorSpace;

const crownShadows = [
  [-0.46, 0.26, 0.36, 0.28], [-0.18, 0.44, 0.37, 0.31], [0.20, 0.49, 0.42, 0.29],
  [0.52, 0.30, 0.37, 0.32], [0.26, 0.05, 0.43, 0.34], [-0.21, 0.08, 0.40, 0.31],
  [0.60, 0.03, 0.25, 0.22], [-0.52, -0.02, 0.25, 0.28],
];
export const canopyShadow = texture('Canopy · dappled shade', 64, (u, v) => {
  const x = u * 2 - 1, y = v * 2 - 1;
  const edge = 1 - smooth(Math.hypot(x, y), 0.81, 1);
  let shape = 0;
  for (const [cx, cy, width, length] of crownShadows) {
    const distance = Math.hypot((x - cx) / width, (y - cy) / length);
    shape = Math.max(shape, 1 - smooth(distance, 0.47, 1.10));
  }
  const holes = smooth(tileNoise(u, v, 8, 7), 0.37, 0.71);
  const opacity = 255 * edge * shape * (1 - holes * 0.75);
  return [opacity, opacity, opacity];
});
canopyShadow.colorSpace = NoColorSpace;
