import { CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import type { Animal } from '../content/types';
import { smooth, tileNoise } from './Textures';
import { sculptSphere } from './Models';

type Character = Animal | 'cat';
const sources: Record<Character, string> = {
  cat: new URL('../art/cat.webp', import.meta.url).href,
  fox: new URL('../art/fox.webp', import.meta.url).href,
  rabbit: new URL('../art/rabbit.webp', import.meta.url).href,
  squirrel: new URL('../art/squirrel.webp', import.meta.url).href,
};
// Rectangles in the 256 × 256 reference-derived WebP atlases, measured from the top left.
const regions = {
  head: [0, 0, 256, 144], body: [0, 144, 128, 112],
  paw: [128, 144, 64, 56], ear: [192, 144, 64, 56], tail: [128, 200, 128, 56],
} as const;
type Region = keyof typeof regions;
const parts = Object.keys(regions) as Region[];
const coats: Partial<Record<Character, Record<Region, CanvasTexture>>> = {};

// Project the face from the front. Longitude alone pulls eyes sideways over the cheeks.
export function plushHead(animal: Character) {
  const cat = animal === 'cat';
  const geometry = sculptSphere(cat ? 28 : 26, cat ? 16 : 14, (x, y, z) => {
    const cheek = Math.exp(-7 * (y + 0.36) ** 2);
    const muzzle = Math.max(0, z) * Math.exp(-6 * x * x - 12 * (y + 0.43) ** 2);
    const width = animal === 'fox' ? 0.116 : cat ? 0.067 : 0.054;
    return [x * (1 + cheek * width - y * 0.046), y * (1.13 - 0.13 * y * y),
      z + (animal === 'fox' ? 0.21 : 0.165) * muzzle];
  });
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const weight = smooth(position.getZ(i), 0.12, 0.73);
    const u = ((cat ? 67.5 : 64.8) + x * (cat ? 46 : 47.5)) / 256;
    const v = 1 - ((cat ? 70.5 : 71.5) - 48 * y) / 144;
    uv.setXY(i, uv.getX(i) * (1 - weight) + u * weight, uv.getY(i) * (1 - weight) + v * weight);
  }
  return geometry;
}

// Eye highlights and warm reflected light are part of the coat, with no transparent overlay meshes.
function faceDetails(canvas: HTMLCanvasElement, animal: Character) {
  // A little extra resolution only on the faces, for the eyelights and fine mouth line.
  const detail = document.createElement('canvas');
  detail.width = canvas.width * 1.5;
  detail.height = canvas.height * 1.5;
  const context = detail.getContext('2d')!;
  context.scale(1.5, 1.5);
  context.drawImage(canvas, 0, 0);
  const eyes = { cat: [48.5, 86.8, 80.4], fox: [44.5, 81.8, 80], rabbit: [44.3, 82.4, 80.6], squirrel: [43.4, 84.9, 81.4] };
  const [left, right, y] = eyes[animal];
  for (const x of [left, right]) {
    context.save();
    context.translate(x, y);
    const side = x < 64 ? -1 : 1;
    const cheek = context.createRadialGradient(side * 4, 12, 0, side * 4, 12, 11);
    cheek.addColorStop(0, animal === 'rabbit' ? '#ef93764d' : '#f2976e38');
    cheek.addColorStop(1, '#f1887500');
    context.fillStyle = cheek;
    context.fillRect(-16, 1, 32, 23);
    context.scale(0.87, 0.98);
    const iris = context.createRadialGradient(0, -2, 1, 0, 0, 10);
    iris.addColorStop(0, '#503c4a');
    iris.addColorStop(0.58, '#57414c');
    iris.addColorStop(0.8, '#68474fdc');
    iris.addColorStop(1, '#6d424100');
    context.fillStyle = iris;
    context.fillRect(-10, -10, 20, 20);
    const glint = -side * 2.65;
    const light = context.createRadialGradient(glint, -3.1, 0, glint, -3.1, 2.27);
    light.addColorStop(0, '#e3ccddcf');
    light.addColorStop(0.35, '#dac5d894');
    light.addColorStop(1, '#f3d9ff00');
    context.fillStyle = light;
    context.fillRect(glint - 3, -6, 6, 6);
    context.restore();
  }
  context.translate(animal === 'cat' ? 67.5 : 64.8, animal === 'cat' ? 96.2 : 94.5);
  const muzzle = context.createRadialGradient(0, 3, 3.9, 0, 3, 12);
  muzzle.addColorStop(0, animal === 'rabbit' ? '#fff1e0' : animal === 'cat' ? '#ebcabb' : '#fcd4ae');
  muzzle.addColorStop(1, '#f4cbaa00');
  context.fillStyle = muzzle;
  context.fillRect(-13, -10, 26, 26);
  const nose = context.createLinearGradient(0, -3, 0, 3);
  nose.addColorStop(0, animal === 'rabbit' ? '#da9484' : '#975e51');
  nose.addColorStop(1, animal === 'rabbit' ? '#a26361' : '#593632');
  context.fillStyle = nose;
  context.beginPath();
  context.moveTo(-3.9, -1.5);
  context.bezierCurveTo(-3.7, -3, 3.7, -3, 3.9, -1.5);
  context.bezierCurveTo(3.9, -0.5, 1, 2.8, 0, 2.8);
  context.bezierCurveTo(-1, 2.8, -3.9, -0.5, -3.9, -1.5);
  context.fill();
  context.lineWidth = 0.77;
  context.lineCap = 'round';
  context.strokeStyle = animal === 'rabbit' ? '#a66f6cbb' : '#653c329e';
  context.beginPath();
  context.moveTo(0, 2);
  context.lineTo(0, 5);
  context.quadraticCurveTo(-1, 6, -4.1, 7.1);
  context.moveTo(0, 5);
  context.quadraticCurveTo(1, 6, 4.1, 7.1);
  context.stroke();
  return detail;
}

// Colour the underside of the curl in tube coordinates, including the rounded tip.
function brushMarkings(animal: Character, u: number, v: number, channel: number, value: number) {
  const turn = v * 2 * Math.PI;
  if (animal === 'squirrel') {
    const inner = Math.sin(turn) + 0.28 * Math.cos(4 * u) + 1.4 * smooth(u, 0.8, 1);
    const cream = smooth(inner, -0.43, -0.04) * smooth(u, 0.05, 0.25);
    return [182, 91, 52][channel] + [52, 77, 74][channel] * cream + (value - 130) * 0.065;
  }
  if (animal === 'fox') {
    const tip = smooth(u + 0.042 * Math.cos(6 * turn), 0.53, 0.596);
    return [204, 97, 49][channel] + [43, 102, 120][channel] * tip + (value - 130) * 0.06;
  }
  return value * (1 + 0.088 * Math.cos(u * Math.PI * 8));
}

// The reference art has a sharp horizontal band outside the face. Soften it without blurring facial details.
function softenHead(pixels: ImageData) {
  const { width, height, data } = pixels;
  const source = data.slice();
  const weights = [1, 6, 15, 20, 15, 6, 1];
  for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width;
    const face = smooth(u, 0.045, 0.13) * (1 - smooth(u, 0.37, 0.47));
    if (face === 1) continue;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        let blurred = 0;
        for (const [tap, weight] of weights.entries()) {
          const row = Math.max(0, Math.min(height - 1, y + (tap - 3) * 6));
          blurred += weight * source[(row * width + x) * 4 + channel];
        }
        data[i + channel] = face * source[i + channel] + (1 - face) * blurred / 64;
      }
    }
  }
}

function extractCoat(image: HTMLImageElement, animal: Character, region: Region) {
  const [left, top, width, height] = regions[region];
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, left, top, width, height, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  if (region === 'head') softenHead(pixels);
  const source = pixels.data.slice();
  // Spheres wrap in U, while TubeGeometry wraps in V. Each part gets its own mip chain.
  const tail = region === 'tail' && animal !== 'rabbit';
  const around = tail ? height : width, along = tail ? width : height;
  const offset = tail ? (u: number, v: number) => 4 * (u * width + v)
    : (u: number, v: number) => 4 * (v * width + u);
  for (let v = 0; v < along; v++) {
    const pole = 1 - smooth(Math.min(v, along - 1 - v), 0, along * 0.13);
    for (let channel = 0; channel < 3; channel++) {
      let average = 0;
      for (let u = 0; u < around; u++) average += source[offset(u, v) + channel] / around;
      for (let u = 0; u < around; u++) {
        const i = offset(u, v) + channel;
        const edge = 0.5 * (1 - smooth(Math.min(u, around - 1 - u), 0, around * 0.17));
        const blend = source[i] * (1 - edge) + source[offset(around - 1 - u, v) + channel] * edge;
        pixels.data[i] = blend * (1 - pole) + average * pole;
      }
    }
  }
  const warmth = animal === 'rabbit' ? 1.1 : 1.045;
  const chinTint = [33, 23, 16];
  // Fine, low-contrast marks follow the coat's UVs without a second texture or lighting pass.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height;
    const fibers = 0.64 * tileNoise(u + v * 0.17, v, Math.floor(width * 0.67), Math.floor(height * 0.31))
      + 0.36 * tileNoise(u, v, Math.floor(width * 0.45), Math.floor(height * 0.54));
    const border = smooth(Math.min(x, y, width - x - 1, height - y - 1), 0, 5);
    const offset = (y * width + x) * 4;
    const brightness = pixels.data[offset] * 0.25 + pixels.data[offset + 1] * 0.75;
    const relief = (fibers - 0.5) * 11 * border * smooth(brightness, 43, 122);
    // Keep the pale chin and cheeks visible in the shadow of the head.
    const chin = region === 'head' ? smooth(y, 78, 105) * (1 - smooth(Math.abs(x - 64), 30, 60))
      * smooth(brightness, 75, 135) : 0;
    const shade = region === 'paw' ? 0.83 + 0.18 * smooth(v, 0.12, 0.7) : 1;
    for (let channel = 0; channel < 3; channel++) {
      let value = pixels.data[offset + channel];
      if (tail) value = brushMarkings(animal, u, v, channel, value);
      pixels.data[offset + channel] = value * warmth * shade + relief + chin * chinTint[channel];
    }
  }
  context.putImageData(pixels, 0, 0);
  const map = new CanvasTexture(region === 'head' ? faceDetails(canvas, animal) : canvas);
  map.name = animal + ' · ' + region;
  map.colorSpace = SRGBColorSpace;
  if (tail) map.wrapT = RepeatWrapping;
  else map.wrapS = RepeatWrapping;
  return map;
}

export async function loadCharacterCoats() {
  const loader = new TextureLoader();
  await Promise.allSettled((Object.entries(sources) as [Character, string][]).map(async ([animal, url]) => {
    const coat = await loader.loadAsync(url);
    const textures = {} as Record<Region, CanvasTexture>;
    for (const part of parts) textures[part] = extractCoat(coat.image, animal, part);
    coats[animal] = textures;
    coat.dispose();
  }));
}
export function characterCoat(animal: Character) { return coats[animal]; }
