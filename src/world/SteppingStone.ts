import { BufferAttribute, BufferGeometry, Mesh } from 'three';
import type { StoneObstacle } from '../content/types';
import { stoneOutline } from '../content/stoneShapes';
import { paint } from './Models';
import { surfaces } from './Textures';

const tones: Record<StoneObstacle['shape'], number> = {
  oval: 0xb1b7ae, shelf: 0xa9a18b, wedge: 0x929d8d, crag: 0xa9adbb,
};

export function steppingStone(stone: StoneObstacle) {
  const outline = stoneOutline(stone);
  const [width, height, depth] = stone.size;
  const layers = [[-0.47, 0.76], [height - 0.12, 1], [height, 0.86]];
  const points: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const [y, scale] of layers) {
    for (const [x, z] of outline) {
      points.push(x * scale, y, z * scale);
      uv.push(x * scale / width + 0.5, z * scale / depth + 0.5 + y * 0.32);
    }
  }
  const sides = outline.length, top = sides * 2;
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    for (const ring of [0, sides]) {
      indices.push(ring + i, ring + sides + i, ring + next,
        ring + next, ring + sides + i, ring + sides + next);
    }
  }
  for (let i = 1; i < sides - 1; i++) {
    indices.push(top, top + i + 1, top + i, 0, i, i + 1);
  }
  const vertices = new Float32Array(points);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { model: new Mesh(geometry, paint(tones[stone.shape], surfaces.stone)), vertices };
}
