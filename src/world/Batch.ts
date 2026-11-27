import { BufferAttribute, FrontSide, Matrix4, Mesh, MeshLambertMaterial } from 'three';
import type { Group, Object3D, Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Part = Mesh & { material: MeshLambertMaterial };
const materials = new Map<Texture | null, MeshLambertMaterial>();

function isPart(object: Object3D): object is Part {
  return object instanceof Mesh && !('isInstancedMesh' in object)
    && object.material instanceof MeshLambertMaterial && !object.material.vertexColors
    && !object.material.transparent && object.material.side === FrontSide;
}

// Bake still parts at their existing pivot. Animated groups and shared texture maps stay separate.
export function bake(root: Group, flatten = false) {
  const batches = new Map<Texture | null, Part[]>();
  const add = (object: Object3D) => {
    if (!isPart(object)) return;
    const map = object.material.map;
    if (map && !object.geometry.hasAttribute('uv')) return;
    const batch = batches.get(map);
    if (batch) batch.push(object);
    else batches.set(map, [object]);
  };
  if (flatten) root.traverse(add);
  else root.children.forEach(add);

  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const transform = new Matrix4();
  for (const [map, meshes] of batches) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const attribute of Object.keys(geometry.attributes)) {
        if (attribute !== 'position' && attribute !== 'normal' && !(map && attribute === 'uv')) {
          geometry.deleteAttribute(attribute);
        }
      }
      geometry.applyMatrix4(transform.multiplyMatrices(inverse, mesh.matrixWorld));
      const values = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) mesh.material.color.toArray(values, i);
      geometry.setAttribute('color', new BufferAttribute(values, 3));
      return geometry;
    });
    const merged = mergeGeometries(geometries);
    for (const geometry of geometries) geometry.dispose();
    if (!merged) continue;
    let material = materials.get(map);
    if (!material) {
      material = new MeshLambertMaterial({ vertexColors: true, map });
      materials.set(map, material);
    }
    for (const mesh of meshes) mesh.removeFromParent();
    root.add(new Mesh(merged, material));
  }
}
