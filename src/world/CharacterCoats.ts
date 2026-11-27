import { MathUtils, SRGBColorSpace, TextureLoader } from 'three';
import type { BufferGeometry, Texture } from 'three';
import type { Animal } from '../content/types';

type Character = Animal | 'cat';
const sources: Record<Character, string> = {
  cat: new URL('../art/cat.webp', import.meta.url).href,
  fox: new URL('../art/fox.webp', import.meta.url).href,
  rabbit: new URL('../art/rabbit.webp', import.meta.url).href,
  squirrel: new URL('../art/squirrel.webp', import.meta.url).href,
};
const coats: Partial<Record<Character, Texture>> = {};
// Rectangles in the 256 × 256 reference-derived WebP atlases, measured from the top left.
const regions = {
  head: [0, 0, 256, 144], body: [0, 144, 128, 112],
  paw: [128, 144, 64, 56], ear: [192, 144, 64, 56], tail: [128, 200, 128, 56],
} as const;

export async function loadCharacterCoats() {
  const loader = new TextureLoader();
  await Promise.allSettled((Object.entries(sources) as [Character, string][]).map(async ([animal, url]) => {
    const coat = await loader.loadAsync(url);
    coat.name = animal + ' · reference coat';
    coat.colorSpace = SRGBColorSpace;
    coats[animal] = coat;
  }));
}
export function characterCoat(animal: Character) { return coats[animal]; }

export function coatUV<T extends BufferGeometry>(geometry: T, region: keyof typeof regions) {
  const [left, top, width, height] = regions[region];
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = MathUtils.clamp(uv.getX(i), 0, 1), v = uv.getY(i);
    uv.setXY(i, (left + 1.5 + u * (width - 3)) / 256, 1 - (top + 1.5 + (1 - v) * (height - 3)) / 256);
  }
  return geometry;
}
