import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial } from 'three';
import type { StoneObstacle } from '../content/types';
import { stoneOutline, stoneTopScale } from '../content/stoneShapes';
import { surfaces } from './Textures';

const tones: Record<StoneObstacle['shape'], number> = {
  oval: 0xb7b9b0, shelf: 0xbcb29f, wedge: 0xabaeaa, crag: 0xaeb1bf,
};

const stoneMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone });
const wetFoot = new Color(0x719297), dryTop = new Color(0xd2c5b1);

export function steppingStone(stone: StoneObstacle) {
  const outline = stoneOutline(stone);
  const [width, height, depth] = stone.size;
  const layers = [[-0.47, 0.76], [height - 0.12, 1], [height, stoneTopScale]];
  const points: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  const tone = new Color();
  for (const [layer, [y, scale]] of layers.entries()) {
    for (const [i, [x, z]] of outline.entries()) {
      tone.setHex(tones[stone.shape]);
      if (layer === 0) tone.lerp(wetFoot, 0.54);
      if (layer === 2) tone.lerp(dryTop, 0.32);
      tone.multiplyScalar(0.95 + 0.10 * (0.5 + 0.5 * Math.sin(i * 1.93 + stone.at[0])));
      colors.push(tone.r, tone.g, tone.b);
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
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { model: new Mesh(geometry, stoneMaterial), vertices };
}
