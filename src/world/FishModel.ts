import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, ExtrudeGeometry, Group, Mesh, MeshLambertMaterial,
  QuadraticBezierCurve3, Shape, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import type { Fish } from '../content/fish';
import { drawFish, eelCurl, fishArtHeight, fishArtWidth, fishFins, fishSections } from './FishArt';

const unit = 0.0054;
const xAt = (x: number) => (x - 63) * unit;
const yAt = (y: number) => (44 - y) * unit;

function bodyGeometry(fish: Fish) {
  const sections = fishSections(fish);
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const sides = 14;
  sections.forEach(([x, top, bottom], ring) => {
    const half = (bottom - top) * 0.5, center = (bottom + top) * 0.5;
    for (let j = 0; j < sides; j++) {
      const angle = Math.PI * 2 * j / sides;
      const y = center - Math.cos(angle) * half;
      positions.push(xAt(x), yAt(y), Math.sin(angle) * half * unit * (fish.form === 'eel' ? 0.83 : 0.58));
      uv.push(x / fishArtWidth, 1 - y / fishArtHeight);
      if (ring === 0) continue;
      const previous = (ring - 1) * sides + j, next = (ring - 1) * sides + (j + 1) % sides;
      indices.push(previous, next, previous + sides, next, next + sides, previous + sides);
    }
  });
  const last = (sections.length - 1) * sides;
  for (let j = 1; j < sides - 1; j++) indices.push(0, j + 1, j, last, last + j, last + j + 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function finGeometry(points: readonly (readonly [number, number])[], pivot: number, base: string, highlight: string) {
  const outline = new Shape();
  const [lx, ly] = points[points.length - 1], [fx, fy] = points[0];
  outline.moveTo(xAt((lx + fx) / 2) - pivot, yAt((ly + fy) / 2));
  points.forEach(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    outline.quadraticCurveTo(xAt(x) - pivot, yAt(y), xAt((x + nx) / 2) - pivot, yAt((y + ny) / 2));
  });
  const geometry = new ExtrudeGeometry(outline, {
    depth: 0.015, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 3,
  });
  geometry.translate(0, 0, -0.0075);
  const color = new Color(), deep = new Color(base), light = new Color(highlight);
  const positions = geometry.getAttribute('position'), colors = [];
  for (let i = 0; i < positions.count; i++) {
    const tint = 0.24 + 0.65 * Math.min(1, Math.abs(positions.getY(i)) * 5.3);
    color.copy(deep).lerp(light, tint);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

const finsMaterial = new MeshLambertMaterial({ vertexColors: true });

export function fishModel(fish: Fish) {
  const root = new Group(), tail = new Group();
  root.name = fish.id; tail.name = 'tail';
  const material = new MeshLambertMaterial({ color: fish.tint });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 336; canvas.height = 172;
    drawFish(canvas, fish, true);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    material.map = texture; material.color.set(0xffffff);
  }
  root.add(new Mesh(bodyGeometry(fish), material), tail);
  const { tail: tailOutline, fins } = fishFins(fish);
  tail.position.x = xAt(fish.form === 'eel' ? 130 : 104);
  tail.add(new Mesh(finGeometry(tailOutline, tail.position.x, fish.fins, fish.finLight), finsMaterial));
  if (fish.form === 'eel') {
    const curl = new Mesh(finGeometry(eelCurl, tail.position.x, fish.back, fish.tint), finsMaterial);
    curl.scale.z = 1.65;
    tail.add(curl);
  }
  fins.slice(0, -1).forEach(points => root.add(new Mesh(finGeometry(points, 0, fish.fins, fish.finLight), finsMaterial)));
  const pectoral = finGeometry(fins[fins.length - 1], 0, fish.fins, fish.finLight);
  for (const side of [-1, 1]) {
    const fin = new Mesh(pectoral, finsMaterial);
    fin.position.z = side * (fish.form === 'eel' ? 0.047 : 0.055 * fish.depth);
    fin.rotation.x = side * -0.23;
    root.add(fin);
  }
  if ('barbels' in fish) {
    const y = fish.form === 'eel' ? 56 : 49;
    const whisker = new MeshLambertMaterial({ color: fish.fins });
    for (const side of [-1, 1]) {
      const curve = new QuadraticBezierCurve3(new Vector3(xAt(17), yAt(y - 1), side * 0.018),
        new Vector3(xAt(9), yAt(y + 2), side * 0.046), new Vector3(xAt(5), yAt(y + 12), side * 0.064));
      root.add(new Mesh(new TubeGeometry(curve, 6, 0.0046, 5, false), whisker));
    }
  }
  return { root, tail, mouth: new Vector3(xAt(fish.form === 'eel' ? 14 : 10), yAt(fish.form === 'eel' ? 52 : 44), 0) };
}
