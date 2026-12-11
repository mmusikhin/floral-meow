import { CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import type { Animal } from '../content/types';
import { smooth, tileNoise } from './Textures';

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
  // Fine, low-contrast marks follow the coat's UVs without a second texture or lighting pass.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height;
    const fibers = 0.64 * tileNoise(u + v * 0.17, v, Math.floor(width * 0.67), Math.floor(height * 0.31))
      + 0.36 * tileNoise(u, v, Math.floor(width * 0.45), Math.floor(height * 0.54));
    const border = smooth(Math.min(x, y, width - x - 1, height - y - 1), 0, 5);
    const offset = (y * width + x) * 4;
    const brightness = pixels.data[offset] * 0.25 + pixels.data[offset + 1] * 0.75;
    const relief = (fibers - 0.5) * 18 * border * smooth(brightness, 43, 122);
    for (let channel = 0; channel < 3; channel++) pixels.data[offset + channel] += relief;
  }
  context.putImageData(pixels, 0, 0);
  const map = new CanvasTexture(canvas);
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
