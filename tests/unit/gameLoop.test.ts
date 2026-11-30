import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { STEP } from '../../src/game/GameConfig';

const callbacks = new Map<number, FrameRequestCallback>();
let request = 0;
beforeEach(() => {
  callbacks.clear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callbacks.set(++request, callback);
    return request;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
});
afterEach(() => vi.unstubAllGlobals());

function frame(now: number) {
  expect(callbacks.size).toBe(1);
  const [[id, callback]] = callbacks;
  callbacks.delete(id);
  callback(now);
}

it('runs one loop, bounds fixed steps and starts fresh after a stop or focus reset', () => {
  const simulate = vi.fn(), render = vi.fn(), error = vi.fn();
  const loop = new GameLoop(simulate, render, error);
  loop.start(); loop.start();
  frame(0);
  expect(render).toHaveBeenLastCalledWith(0, 0);
  frame(20);
  expect(simulate).toHaveBeenCalledExactlyOnceWith(STEP);
  frame(200);
  expect(simulate).toHaveBeenCalledTimes(6);
  loop.reset();
  frame(2000);
  expect(render).toHaveBeenLastCalledWith(0, 0);
  loop.stop();
  expect(callbacks.size).toBe(0);
  loop.start();
  frame(4000);
  expect(simulate).toHaveBeenCalledTimes(6);
  expect(error).not.toHaveBeenCalled();
});

it('reports a first-frame renderer failure and stops scheduling work', () => {
  const cause = new Error('first render');
  const error = vi.fn();
  const loop = new GameLoop(vi.fn(), () => { throw cause; }, error);
  loop.start();
  frame(12);
  expect(error).toHaveBeenCalledExactlyOnceWith(cause);
  expect(callbacks.size).toBe(0);
});
