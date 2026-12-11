import { Vector3 } from 'three';
import type { BufferGeometry, Matrix4 } from 'three';

// Average only the duplicate vertices of a smooth surface. Keep their UVs on either side of the wrap.
const sum = new Vector3(), next = new Vector3();

export function transformedVertices(geometry: BufferGeometry, transform: Matrix4) {
  const positions = geometry.getAttribute('position'), vertex = new Vector3();
  const vertices = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    vertex.fromBufferAttribute(positions, i).applyMatrix4(transform).toArray(vertices, i * 3);
  }
  return vertices;
}
export function smoothWrappedNormals(geometry: BufferGeometry, rows: number, columns: number, poles = false) {
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  for (let row = 0; row <= rows; row++) {
    const first = row * (columns + 1);
    if (poles && (row === 0 || row === rows)) {
      sum.set(0, 0, 0);
      for (let i = first; i <= first + columns; i++) sum.add(next.fromBufferAttribute(normal, i));
      sum.normalize();
      for (let i = first; i <= first + columns; i++) normal.setXYZ(i, sum.x, sum.y, sum.z);
    } else {
      const last = first + columns;
      sum.fromBufferAttribute(normal, first).add(next.fromBufferAttribute(normal, last)).normalize();
      normal.setXYZ(first, sum.x, sum.y, sum.z);
      normal.setXYZ(last, sum.x, sum.y, sum.z);
    }
  }
}

// Project across the whole prop so vertices shared by several faces sample the same texel.
export function projectSurface<T extends BufferGeometry>(geometry: T) {
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    uv.setXY(i, 0.53 * x + 0.25 * z + 0.16 * y, 0.45 * y + 0.37 * z);
  }
  return geometry;
}
