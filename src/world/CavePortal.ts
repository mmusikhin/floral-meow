import { MathUtils, Mesh, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import type { Scene, WebGLRenderer } from 'three';
import { caveOpeningZ, caveX, forestOpening, forestPosition } from '../content/cave';

const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
// Keep the part of the outdoor scene on the forest side of the opening.
const clipping = [new Plane(new Vector3(0, 0, 1), -forestOpening[1])];

export class CavePortal {
  private readonly buffer = new WebGLRenderTarget(1, 1);
  private readonly viewport = new Vector2();
  private readonly outside = new PerspectiveCamera();
  private readonly direction = new Vector3();
  readonly mesh = new Mesh(new PlaneGeometry(3.14, 3.28), new ShaderMaterial({
    uniforms: { forest: { value: this.buffer.texture }, viewport: { value: this.viewport }, viewBlend: { value: 0 } },
    vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D forest;
      uniform vec2 viewport;
      uniform float viewBlend;
      void main() {
        vec3 light = vec3(1.8, 1.55, 1.1);
        if (viewBlend > 0.0) light = mix(light, texture2D(forest, gl_FragCoord.xy / viewport).rgb, viewBlend);
        gl_FragColor = vec4(light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));

  constructor() {
    this.mesh.name = 'forest-opening';
    this.mesh.position.set(caveX, 1.62, caveOpeningZ);
  }

  visibleFrom(camera: PerspectiveCamera) {
    const ahead = camera.position.z - caveOpeningZ;
    camera.getWorldDirection(this.direction);
    const facingOpening = this.direction.x * (caveX - camera.position.x) + this.direction.y * (1.55 - camera.position.y)
      - this.direction.z * ahead > 0;
    const showView = ahead > 0 && ahead < 18 && facingOpening;
    this.mesh.material.uniforms.viewBlend.value = showView ? 1 - MathUtils.smoothstep(ahead, 12, 18) : 0;
    return showView;
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    renderer.getDrawingBufferSize(this.viewport);
    const width = Math.max(1, Math.round(this.viewport.x * 0.66));
    const height = Math.max(1, Math.round(this.viewport.y * 0.66));
    if (this.buffer.width !== width || this.buffer.height !== height) this.buffer.setSize(width, height);
    this.outside.copy(camera, false);
    const [x, z] = forestPosition(camera.position.x, camera.position.z);
    this.outside.position.set(x, camera.position.y, z);
    this.outside.quaternion.premultiply(turn);
    const lastTarget = renderer.getRenderTarget();
    const lastClipping = renderer.clippingPlanes;
    try {
      renderer.clippingPlanes = clipping;
      renderer.setRenderTarget(this.buffer);
      renderer.render(scene, this.outside);
    } finally {
      renderer.setRenderTarget(lastTarget);
      renderer.clippingPlanes = lastClipping;
    }
  }
}
