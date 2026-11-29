import { MathUtils, Mesh, PerspectiveCamera, Plane, Quaternion, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
import type { Scene, WebGLRenderer } from 'three';
import { caveExitTurn, caveOpeningX, caveOpeningZ, forestOpening, forestOutward, forestPosition } from '../content/cave';
import { cavePassagePane } from './CavePassage';

const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), caveExitTurn);
// Keep the part of the outdoor scene on the forest side of the opening.
const clipping = [new Plane(new Vector3(forestOutward[0], 0, forestOutward[1]),
  -forestOpening[0] * forestOutward[0] - forestOpening[1] * forestOutward[1])];

export class CavePortal {
  private readonly buffer = new WebGLRenderTarget(1, 1);
  private readonly viewport = new Vector2();
  private readonly outside = new PerspectiveCamera();
  private readonly direction = new Vector3();
  readonly mesh = new Mesh(cavePassagePane(true), new ShaderMaterial({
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
    this.mesh.position.set(caveOpeningX, 0, caveOpeningZ);
    this.mesh.rotation.y = Math.PI / 2;
  }

  visibleFrom(camera: PerspectiveCamera) {
    const ahead = camera.position.x - caveOpeningX;
    camera.getWorldDirection(this.direction);
    const offsetZ = caveOpeningZ - camera.position.z;
    const facingOpening = -this.direction.x * ahead + this.direction.y * (1.16 - camera.position.y) + this.direction.z * offsetZ > 0;
    const distance = Math.hypot(ahead, offsetZ);
    const showView = ahead > 0 && distance < 18 && facingOpening;
    this.mesh.material.uniforms.viewBlend.value = showView ? 1 - MathUtils.smoothstep(distance, 12, 18) : 0;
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
