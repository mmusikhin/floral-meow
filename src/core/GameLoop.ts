import { STEP } from '../game/GameConfig';

export class GameLoop {
  private previous = 0;
  private accumulator = 0;
  private readonly maxSteps = 5;
  private frame = (now: number) => {
    const dt = this.previous ? Math.min((now - this.previous) / 1000, 0.1) : 0;
    this.previous = now;
    this.accumulator = Math.min(this.accumulator + dt, STEP * this.maxSteps);
    while (this.accumulator >= STEP) {
      this.simulate(STEP);
      this.accumulator -= STEP;
    }
    this.render(dt, this.accumulator / STEP);
    requestAnimationFrame(this.frame);
  };

  constructor(private readonly simulate: (dt: number) => void, private readonly render: (dt: number, alpha: number) => void) {}
  start() { requestAnimationFrame(this.frame); }
  reset() { this.previous = this.accumulator = 0; }
}
