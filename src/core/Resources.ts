import type { Group } from 'three';

export class Resources {
  private readonly models = new Map<string, Promise<Group>>();
  async model(path: string, fallback: () => Group): Promise<Group> {
    let url: string;
    try { url = new URL(path, new URL(import.meta.env.BASE_URL, document.baseURI)).href; }
    catch { return fallback(); }
    let pending = this.models.get(url);
    if (!pending) {
      pending = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) =>
        new GLTFLoader().loadAsync(url)).then(asset => asset.scene);
      this.models.set(url, pending);
    }
    try {
      const [model, { clone }] = await Promise.all([pending, import('three/addons/utils/SkeletonUtils.js')]);
      return clone(model) as Group;
    }
    catch {
      if (this.models.get(url) === pending) this.models.delete(url);
      return fallback();
    }
  }
}
