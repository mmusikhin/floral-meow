import { STEP } from '../game/GameConfig';

export class GameLoop {
  private previous?: number;
  private accumulator = 0;
  private request?: number;
  private readonly maxSteps = 5;
  private frame = (now: number) => {
    const request = this.request;
    if (request === undefined) return;
    try {
      const dt = this.previous === undefined ? 0 : Math.min((now - this.previous) / 1000, 0.1);
      this.previous = now;
      this.accumulator = Math.min(this.accumulator + dt, STEP * this.maxSteps);
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.simulate(STEP);
      }
      this.render(dt, this.accumulator / STEP);
    } catch (cause) {
      this.stop();
      this.onError(cause);
    }
    if (this.request === request) this.request = requestAnimationFrame(this.frame);
  };

  constructor(private readonly simulate: (dt: number) => void, private readonly render: (dt: number, alpha: number) => void,
    private readonly onError: (cause: unknown) => void) {}
  start() {
    if (this.request !== undefined) return;
    this.reset();
    this.request = requestAnimationFrame(this.frame);
  }
  stop() {
    if (this.request !== undefined) cancelAnimationFrame(this.request);
    this.request = undefined;
    this.reset();
  }
  reset() { this.previous = undefined; this.accumulator = 0; }
}
