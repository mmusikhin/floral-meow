import { slotKeys } from '../content/equipment';
import { shortcuts } from '../game/GameConfig';

const globalCodes = new Set(['Escape', 'Key' + shortcuts.music, 'Key' + shortcuts.book]);
const slotCodes = new Set<string>(slotKeys);
const codes = new Set([...globalCodes, ...slotKeys, 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
  'Space', 'KeyE', 'ShiftLeft', 'ShiftRight']);
export class Input {
  readonly keys = new Set<string>();
  private readonly presses = new Set<string>();
  private dx = 0; private dy = 0; private zoom = 0;
  private drag: number | null = null;
  private lastX = 0; private lastY = 0;
  private dragDistance = 0;
  private pressedWhileLocked = false;
  private clickedOnPress = false;
  private restoringLock = false;
  private hadPointerLock = false;
  private lockPending = false;
  private unlockPending = false;
  enabled = false;

  constructor(readonly surface: HTMLCanvasElement, onShortcut: (code: string) => boolean, immediateClick: () => boolean) {
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === shortcuts.pause || (!this.enabled && event.code === 'KeyE')) {
        event.preventDefault();
        if (!event.repeat) onShortcut(event.code);
        return;
      }
      if (!codes.has(event.code)) return;
      const control = event.target instanceof Element
        ? event.target.closest('input,select,button,textarea,a[href],[contenteditable],[tabindex="0"]') : null;
      const slotShortcut = slotCodes.has(event.code) && control instanceof HTMLButtonElement;
      if ((!this.enabled || control && !slotShortcut) && !globalCodes.has(event.code)) return;
      if (control?.matches('textarea,[contenteditable],input:not([type="range"]):not([type="checkbox"])')
        && event.code !== 'Escape') return;
      event.preventDefault();
      if (event.repeat || this.keys.has(event.code) || onShortcut(event.code)) return;
      if (this.enabled && !control && this.restoringLock && event.isTrusted && !globalCodes.has(event.code)) this.lock();
      this.presses.add(event.code);
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    document.addEventListener('focusin', event => { if (event.target !== surface) this.clear(); });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) {
        this.unlockPending = false;
        if (this.restoringLock) this.lock();
        return;
      }
      this.lockPending = false;
      this.hadPointerLock = true;
      this.surface.classList.remove('dragging-view');
      this.setRestoringLock(false);
      if (!this.enabled) this.release();
    });
    document.addEventListener('pointerlockerror', () => { this.lockPending = false; });
    surface.addEventListener('pointerdown', event => {
      if (!this.enabled || event.button !== 0 || this.drag !== null || !event.isPrimary) return;
      this.drag = event.pointerId;
      this.dragDistance = 0;
      this.pressedWhileLocked = this.locked;
      if (!this.pressedWhileLocked && event.pointerType !== 'touch') surface.classList.add('dragging-view');
      this.clickedOnPress = this.pressedWhileLocked && immediateClick();
      if (this.clickedOnPress) this.presses.add('MouseLeft');
      this.lastX = event.clientX; this.lastY = event.clientY;
      try { surface.setPointerCapture(event.pointerId); } catch { /* Old or restricted browser. */ }
    });
    window.addEventListener('pointermove', event => {
      if (!this.enabled || !event.isPrimary || this.drag !== null && event.pointerId !== this.drag) return;
      const overGame = this.restoringLock && event.target instanceof Node && surface.parentElement?.contains(event.target);
      const dragging = event.pointerId === this.drag;
      if (!this.locked && !overGame && !dragging) return;
      const x = this.locked || overGame ? event.movementX : event.clientX - this.lastX;
      const y = this.locked || overGame ? event.movementY : event.clientY - this.lastY;
      if (dragging) this.dragDistance += Math.hypot(x, y);
      this.dx += x; this.dy += y;
      this.lastX = event.clientX; this.lastY = event.clientY;
    });
    window.addEventListener('pointerup', event => {
      if (event.pointerId !== this.drag || event.button !== 0) return;
      if (this.enabled && !this.clickedOnPress && (this.pressedWhileLocked || this.dragDistance < 5)) this.presses.add('MouseLeft');
      this.endDrag();
    });
    for (const name of ['pointercancel', 'lostpointercapture']) {
      window.addEventListener(name, event => {
        if ((event as PointerEvent).pointerId === this.drag) this.endDrag();
      });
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
    const pointer = this.drag;
    this.keys.clear(); this.presses.clear(); this.endDrag();
    if (pointer !== null && this.surface.hasPointerCapture?.(pointer)) this.surface.releasePointerCapture(pointer);
    this.dx = this.dy = this.zoom = 0;
  }
  private endDrag() {
    this.drag = null;
    this.surface.classList.remove('dragging-view');
  }
  get locked() { return document.pointerLockElement === this.surface; }
  get hasMouseLook() { return this.locked || this.restoringLock; }
  restoreLock() {
    // Escape may close a modal without granting the activation required for native mouse capture.
    this.setRestoringLock(this.hadPointerLock && (!this.locked || this.unlockPending)
      && typeof this.surface.requestPointerLock === 'function');
    this.lock();
  }
  lock() {
    if (!this.enabled || this.locked || this.lockPending || this.unlockPending || !this.surface.requestPointerLock) return;
    this.lockPending = true;
    try {
      void this.surface.requestPointerLock()?.catch(() => { this.lockPending = false; });
    } catch { this.lockPending = false; }
  }
  release() {
    this.setRestoringLock(false);
    if (!this.locked || this.unlockPending || !document.exitPointerLock) return;
    this.unlockPending = true;
    document.exitPointerLock();
  }
  private setRestoringLock(value: boolean) {
    this.restoringLock = value;
    this.surface.parentElement?.classList.toggle('restoring-pointer-lock', value);
  }
}
