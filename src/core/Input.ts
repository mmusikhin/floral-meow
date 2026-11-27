import { slotKeys } from '../content/equipment';
import { shortcuts } from '../game/GameConfig';

const globalCodes = new Set(['Escape', ...Object.values(shortcuts).map(key => 'Key' + key)]);
const codes = new Set([...globalCodes, ...slotKeys, 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'Space', 'KeyE', 'ShiftLeft', 'ShiftRight']);
export class Input {
  readonly keys = new Set<string>();
  private readonly presses = new Set<string>();
  private dx = 0; private dy = 0; private zoom = 0;
  private drag: number | null = null;
  private lastX = 0; private lastY = 0;
  private dragDistance = 0;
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
      this.dragDistance = 0;
      this.lastX = event.clientX; this.lastY = event.clientY;
      try { surface.setPointerCapture(event.pointerId); } catch { /* Old or restricted browser. */ }
    });
    window.addEventListener('pointermove', event => {
      if (!this.enabled) return;
      if (this.locked) {
        this.dx += event.movementX; this.dy += event.movementY;
      } else if (event.pointerId === this.drag) {
        const x = event.clientX - this.lastX, y = event.clientY - this.lastY;
        this.dragDistance += Math.hypot(x, y);
        this.dx += x; this.dy += y;
        this.lastX = event.clientX; this.lastY = event.clientY;
      }
    });
    window.addEventListener('pointerup', event => {
      if (event.pointerId !== this.drag || event.button !== 0) return;
      if (this.enabled && (this.locked || this.dragDistance < 5)) this.presses.add('MouseLeft');
      this.drag = null;
    });
    for (const name of ['pointercancel', 'lostpointercapture']) {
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
  get locked() { return document.pointerLockElement === this.surface; }
  lock() {
    if (this.locked) return;
    try { void this.surface.requestPointerLock?.()?.catch(() => undefined); }
    catch { /* Drag remains available when pointer lock is forbidden. */ }
  }
  release() {
    if (this.locked) document.exitPointerLock?.();
  }
}
