import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshLambertMaterial, Shape, ShapeGeometry } from 'three';
import { caveOpeningWidth, caveOpeningX, caveOpeningZ, cavePassageProfile, cavePassageRows, caveRoomHeight, caveWallX } from '../content/cave';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { surfaces } from './Textures';

export function cavePassagePane(mirror = false) {
  const shape = new Shape();
  const sign = mirror ? -1 : 1;
  for (const [i, [side, height]] of cavePassageProfile.entries()) {
    if (i === 0) shape.moveTo(sign * side, height);
    else shape.lineTo(sign * side, height);
  }
  shape.closePath();
  return new ShapeGeometry(shape);
}

export function cavePassageWalls(physics: PhysicsWorld) {
  const points: number[] = [], indices: number[] = [], uv: number[] = [], colors: number[] = [];
  const edge = caveOpeningWidth / 2 + 0.05;
  const stone = new Color(0x586776), lip = new Color(0x8c786b), tunnel = new Color(0xb29a7d);
  const vertex = (x: number, y: number, side: number, tone: Color) => {
    const i = points.length / 3;
    points.push(x, y, caveOpeningZ + side);
    uv.push(side * 0.44 + (x - caveWallX) * 0.55, y * 0.42);
    colors.push(tone.r, tone.g, tone.b);
    return i;
  };
  const face = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, c, b, d);
  const rows = cavePassageRows.map(([left, right]) => [
    vertex(caveWallX, left[1], edge, stone), vertex(caveWallX - left[2] - 0.38, left[1], left[0], lip),
    vertex(caveWallX - right[2] - 0.38, right[1], right[0], lip), vertex(caveWallX, right[1], -edge, stone),
  ]);
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    face(a[0], a[1], b[0], b[1]); face(a[2], a[3], b[2], b[3]);
  }
  const top = rows.at(-1)!;
  const roofLeft = vertex(caveWallX, caveRoomHeight + 0.10, cavePassageRows.at(-1)![0][0], stone);
  const roofRight = vertex(caveWallX, caveRoomHeight + 0.10, cavePassageRows.at(-1)![1][0], stone);
  face(top[0], top[1], vertex(caveWallX, caveRoomHeight + 0.10, edge, stone), roofLeft);
  face(top[1], top[2], roofLeft, roofRight);
  face(top[2], top[3], roofRight, vertex(caveWallX, caveRoomHeight + 0.10, -edge, stone));

  const rim = [...rows.map(row => row[1]), ...rows.map(row => row[2]).reverse()];
  const far = cavePassageProfile.map(([side, y]) => vertex(caveOpeningX, y, side, tunnel));
  for (let i = 0; i < rim.length; i++) {
    const next = (i + 1) % rim.length;
    face(rim[i], far[i], rim[next], far[next]);
  }
  const geometry = new BufferGeometry();
  const positions = new Float32Array(points);
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  physics.terrainBody(positions, new Uint32Array(indices), false, true);
  const walls = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, map: surfaces.caveStone, side: DoubleSide }));
  walls.name = 'cave-passage-walls';
  return walls;
}
