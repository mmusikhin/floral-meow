import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial } from 'three';
import type { StoneObstacle } from '../content/types';
import { stoneOutline, stoneTopScale } from '../content/stoneShapes';
import { surfaces } from './Textures';

const tones: Record<StoneObstacle['shape'], number> = {
  oval: 0xb5ad9b, shelf: 0xbca88e, wedge: 0xaaa79c, crag: 0xa7a4a8,
};

const stoneMaterial = new MeshLambertMaterial({ vertexColors: true, map: surfaces.stone });
const wetFoot = new Color(0x607a83), dryTop = new Color(0xe4caa2), coolFace = new Color(0x898c95);
type StoneForm = Pick<StoneObstacle, 'at' | 'size' | 'shape' | 'angle'>;
type Bevel = { y: number; scale: number; wet?: number; light: number };

export function steppingStone(stone: StoneObstacle) {
  const outline = stoneOutline(stone);
  const [, height] = stone.size;
  const layers = [[-0.47, 0.76], [height - 0.12, 1], [height, stoneTopScale]];
  const vertices = new Float32Array(layers.flatMap(([y, scale]) => outline.flatMap(([x, z]) => [x * scale, y, z * scale])));
  const { model } = stoneMesh(stone, outline, [
    { y: -0.47, scale: 0.76, wet: 0.72, light: 0 },
    { y: height - 0.22, scale: 0.94, wet: 0.32, light: 0.02 },
    { y: height - 0.12, scale: 0.986, wet: 0, light: 0.10 },
    { y: height - 0.037, scale: stoneTopScale + (1 - stoneTopScale) * 0.23, wet: 0, light: 0.40 },
    { y: height, scale: stoneTopScale, wet: 0, light: 0.63 },
  ]);
  return { model, vertices };
}

export function trailRock(obstacle: Pick<StoneObstacle, 'at' | 'size'>) {
  const [, height] = obstacle.size;
  const stone: StoneForm = { ...obstacle, shape: 'crag', angle: obstacle.at[0] > 0 ? 0.16 : -0.13 };
  return stoneMesh(stone, stoneOutline(stone), [
    { y: -0.045, scale: 0.85, light: 0.02 },
    { y: 0.045, scale: 1, light: 0.08 },
    { y: height - 0.060, scale: 0.97, light: 0.24 },
    { y: height, scale: 0.77, light: 0.53 },
  ]);
}

function stoneMesh(stone: StoneForm, outline: ReturnType<typeof stoneOutline>, bevel: readonly Bevel[]) {
  const [width, , depth] = stone.size;
  const points: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  const tone = new Color();
  for (const { y, scale, wet = 0, light } of bevel) {
    for (const [i, [x, z]] of outline.entries()) {
      const shade = 0.5 + 0.5 * Math.sin(i * 1.93 + stone.at[0]);
      tone.setHex(tones[stone.shape]).lerp(coolFace, shade * 0.28)
        .lerp(wetFoot, wet).lerp(dryTop, light);
      colors.push(tone.r, tone.g, tone.b);
      points.push(x * scale, y, z * scale);
      uv.push(x * scale / width + 0.5, z * scale / depth + 0.5 + y * 0.32);
    }
  }
  const sides = outline.length, top = sides * (bevel.length - 1);
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    for (let ring = 0; ring < top; ring += sides) {
      indices.push(ring + i, ring + sides + i, ring + next,
        ring + next, ring + sides + i, ring + sides + next);
    }
  }
  for (let i = 1; i < sides - 1; i++) {
    indices.push(top, top + i + 1, top + i, 0, i, i + 1);
  }
  const geometry = new BufferGeometry();
  const vertices = new Float32Array(points);
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { model: new Mesh(geometry, stoneMaterial), vertices };
}
