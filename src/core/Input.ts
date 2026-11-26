import { shortcuts } from '../game/GameConfig';

const globalCodes = new Set(['Escape', ...Object.values(shortcuts).map(key => 'Key' + key)]);
const codes = new Set([...globalCodes, 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'Space', 'KeyE', 'ShiftLeft', 'ShiftRight']);
export class Input {
  readonly keys = new Set<string>();
  private readonly presses = new Set<string>();
  private dx = 0; private dy = 0; private zoom = 0;
  private drag: number | null = null;
  private lastX = 0; private lastY = 0;
  enabled = false;

  constructor(readonly surface: HTMLCanvasElement) {
    window.addEventListener('keydown', event => {
      if (!codes.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
      const control = event.target instanceof HTMLElement && !!event.target.closest('input,select,button,textarea,[tabindex="0"]');
      if (control && !this.enabled && !globalCodes.has(event.code)) return;
      event.preventDefault();
      if (!event.repeat && !this.keys.has(event.code)) this.presses.add(event.code);
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    surface.addEventListener('pointerdown', event => {
      if (!this.enabled || event.button !== 0) return;
      this.drag = event.pointerId;
      this.lastX = event.clientX; this.lastY = event.clientY;
      try { surface.setPointerCapture(event.pointerId); } catch { /* Old or restricted browser. */ }
    });
    window.addEventListener('pointermove', event => {
      if (!this.enabled) return;
      if (document.pointerLockElement === surface) {
        this.dx += event.movementX; this.dy += event.movementY;
      } else if (event.pointerId === this.drag) {
        this.dx += event.clientX - this.lastX; this.dy += event.clientY - this.lastY;
        this.lastX = event.clientX; this.lastY = event.clientY;
      }
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      window.addEventListener(name, () => { this.drag = null; });
    }
    surface.addEventListener('wheel', event => {
      if (!this.enabled) return;
      event.preventDefault();
      this.zoom += Math.sign(event.deltaY);
    }, { passive: false });
  }

  take(code: string) { return this.presses.delete(code); }
  axis() {
    const has = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    return {
      x: has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'),
      z: has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'),
      sprint: Boolean(has('ShiftLeft', 'ShiftRight')),
    };
  }
  orbit() {
    const result = { dx: this.dx, dy: this.dy, zoom: this.zoom };
    this.dx = this.dy = this.zoom = 0;
    return result;
  }
  clear() {
    this.keys.clear(); this.presses.clear(); this.drag = null;
    this.dx = this.dy = this.zoom = 0;
  }
  lock() {
    if (document.pointerLockElement === this.surface) return;
    try { void this.surface.requestPointerLock?.()?.catch(() => undefined); }
    catch { /* Drag remains available when pointer lock is forbidden. */ }
  }
  release() {
    if (document.pointerLockElement === this.surface) document.exitPointerLock?.();
  }
}
