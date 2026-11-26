import { BufferAttribute, Matrix4, Mesh, MeshLambertMaterial } from 'three';
import type { Group, Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const material = new MeshLambertMaterial({ vertexColors: true });

function isPart(object: Object3D): object is Mesh & { material: MeshLambertMaterial } {
  return object instanceof Mesh && !('isInstancedMesh' in object)
    && object.material instanceof MeshLambertMaterial && !object.material.vertexColors
    && !object.material.transparent;
}

// Bake still parts at their existing pivot. Animated groups keep their hierarchy.
export function bake(root: Group, flatten = false) {
  const meshes: (Mesh & { material: MeshLambertMaterial })[] = [];
  if (flatten) root.traverse(object => { if (isPart(object)) meshes.push(object); });
  else for (const object of root.children) if (isPart(object)) meshes.push(object);
  if (meshes.length < 2) return;
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const transform = new Matrix4();
  const geometries = meshes.map(mesh => {
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const attribute of Object.keys(geometry.attributes)) {
      if (attribute !== 'position' && attribute !== 'normal') geometry.deleteAttribute(attribute);
    }
    geometry.applyMatrix4(transform.multiplyMatrices(inverse, mesh.matrixWorld));
    const values = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < values.length; i += 3) mesh.material.color.toArray(values, i);
    geometry.setAttribute('color', new BufferAttribute(values, 3));
    return geometry;
  });
  const merged = mergeGeometries(geometries);
  for (const geometry of geometries) geometry.dispose();
  if (!merged) return;
  for (const mesh of meshes) mesh.removeFromParent();
  root.add(new Mesh(merged, material));
}
