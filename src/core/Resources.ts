import type { Group } from 'three';



export class Resources {
  private readonly models = new Map<string, Promise<Group>>();
  async model(path: string, fallback: () => Group): Promise<Group> {
    const url = new URL(path, new URL(import.meta.env.BASE_URL, document.baseURI)).href;
    let pending = this.models.get(url);
    if (!pending) {
      pending = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) =>
        new GLTFLoader().loadAsync(url)).then(asset => asset.scene);
      this.models.set(url, pending);
    }
    try {
      const { clone } = await import('three/addons/utils/SkeletonUtils.js');
      return clone(await pending) as Group;
    }
    catch { this.models.delete(url); return fallback(); }
  }
}
