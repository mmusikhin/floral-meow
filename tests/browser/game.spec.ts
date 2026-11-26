import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { flowers, gate, npcs, river, water } from '../../src/content/world';
import type { Point } from '../../src/content/types';
import { cameraConfig } from '../../src/game/GameConfig';
import { SAVE_KEY } from '../../src/systems/Progress';
import type { Progress } from '../../src/systems/Progress';

const url = '/arcade/floral-meow/?debug';
type Snapshot = { x: number; y: number; z: number; yaw: number; grounded: boolean; state: string; listening: boolean; progress: Progress; calls: number; triangles: number; frameMs: number };
declare global {
  interface Window { floralDebug: { snapshot(): Snapshot } }
}

const state = (page: Page) => page.evaluate(() => window.floralDebug.snapshot());
async function denyPointerLock(page: Page) {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Pointer lock denied'));
  });
}
async function begin(page: Page) { await page.getByRole('button', { name: 'Begin exploring' }).click(); }

async function moveTo(page: Page, [x, z]: Point, mode: 'walk' | 'jump' | 'fall' = 'walk') {
  return page.evaluate(async ({ x, z, mode, sensitivity }) => {
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const key = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const start = window.floralDebug.snapshot();
    const yaw = Math.atan2(x - start.x, start.z - z);
    const diff = Math.atan2(Math.sin(yaw - start.yaw), Math.cos(yaw - start.yaw));
    const canvas = document.querySelector('canvas#view')!;
    const pointer = { pointerId: 777, button: 0, bubbles: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, clientX: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: diff / sensitivity }));
    window.dispatchEvent(new PointerEvent('pointerup', { ...pointer, clientX: diff / sensitivity }));
    await frame(); await frame();
    if (mode !== 'fall') {
      for (let i = 0; i < 20 && !window.floralDebug.snapshot().grounded; i++) await frame();
    }
    const code = mode === 'jump' ? 'ArrowUp' : 'KeyW';
    key('keydown', code);
    if (mode === 'jump') { key('keydown', 'Space'); key('keyup', 'Space'); }
    const t0 = performance.now();
    let current = window.floralDebug.snapshot(), airborne = false;
    try {
      while (performance.now() - t0 < 23_000) {
        await frame();
        current = window.floralDebug.snapshot();
        if (current.state === 'drowning') {
          if (mode === 'fall') return current;
          throw new Error('Drowned while heading to ' + JSON.stringify({ x, z, mode, current }));
        }
        const remaining = Math.hypot(x - current.x, z - current.z);
        if (mode === 'jump' && !current.grounded) airborne = true;
        if (mode !== 'fall' && remaining < (mode === 'jump' ? 0.42 : 0.62)) break;
        if (mode === 'jump' && airborne && current.grounded) break;
      }
    } finally { key('keyup', code); }
    if (mode === 'fall') throw new Error('Never entered water near ' + JSON.stringify({ x, z, current }));
    const settle = performance.now();
    do {
      await frame();
      current = window.floralDebug.snapshot();
      if (current.state === 'drowning') throw new Error('Drowned after landing near ' + JSON.stringify({ x, z, current }));
    } while (performance.now() - settle < 280 || !current.grounded && performance.now() - settle < 1400);
    return current;
  }, { x, z, mode, sensitivity: cameraConfig.sensitivity });
}
async function visit(page: Page, at: Point, mode: 'walk' | 'jump' = 'walk', tolerance = 0.9) {
  const result = await moveTo(page, at, mode);
  expect(Math.hypot(at[0] - result.x, at[1] - result.z), JSON.stringify({ at, result })).toBeLessThan(tolerance);
  expect(result.grounded).toBe(true);
}
async function interact(page: Page, action: string) {
  await expect(page.locator('#prompt')).toBeVisible();
  await page.keyboard.press('e');
  await page.getByRole('button', { name: action, exact: true }).click();
}

test('plays both quests, crosses both ways and preserves the right bank and flowers', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await denyPointerLock(page);
  await page.goto(url);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByLabel('Graphics quality').selectOption('low');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await begin(page);

  await visit(page, npcs[0].at);
  await expect(page.locator('#prompt')).toContainText('Pip');
  await page.keyboard.press('e');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await interact(page, 'Accept quest');
  await expect(page.locator('#count')).toHaveText('0/5');
  await page.keyboard.press('b');
  const book = page.getByRole('dialog', { name: 'Flower book' });
  await expect(book).toContainText('No flowers collected yet.');
  await page.keyboard.press('b');
  await expect(book).toBeHidden();
  const blues = flowers.filter(flower => flower.kind === 'blue');
  for (const [index, flower] of blues.entries()) {
    await visit(page, flower.at);
    await expect(page.locator('#prompt')).toContainText('Gather');
    await page.keyboard.press('e');
    await expect(page.locator('#count')).toHaveText((index + 1) + '/5');
    if (index === 0) {
      await page.keyboard.press('e');
      expect((await state(page)).progress.collected).toEqual([flower.id]);
      await page.reload();
      await begin(page);
      await expect(page.locator('#count')).toHaveText('1/5');
      await page.keyboard.press('b');
      await expect(book.getByRole('listitem')).toHaveCount(1);
      await expect(book.getByRole('listitem')).toContainText(flower.name);
      await page.keyboard.press('b');
      await expect(book).toBeHidden();
      await visit(page, flower.at);
      await expect(page.locator('#prompt')).toBeHidden();
    }
  }
  await visit(page, npcs[0].at);
  await interact(page, 'Give flowers');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('#objective')).toHaveText('Meet Finch');
  await page.reload();
  await begin(page);
  expect((await state(page)).progress.gates).toEqual([gate.id]);
  await visit(page, [0.5, -15]);
  await visit(page, [0.4, -19.4]);
  await visit(page, npcs[1].at);
  await interact(page, 'Accept quest');

  await visit(page, [0.1, -25.3]);
  await expect.poll(async () => (await state(page)).progress.checkpoint).toBe('near-bank');
  await moveTo(page, [3.5, water.south - 1.6], 'fall');
  await page.keyboard.press('e');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  expect((await state(page)).z).toBeCloseTo(river.checkpoints[0].at[1], 1);
  await visit(page, [0, water.south + 0.75], 'walk', 0.75);
  const stones = river.obstacles.filter(obstacle => obstacle.look === 'stone');
  for (const { at } of stones) await visit(page, at, 'jump');
  await visit(page, [0, water.north - 0.88], 'jump');
  await expect.poll(async () => (await state(page)).progress.checkpoint).toBe('far-bank');

  const yellows = flowers.filter(flower => flower.kind === 'yellow');
  for (const [index, flower] of yellows.entries()) {
    await visit(page, flower.at);
    await expect(page.locator('#prompt')).toContainText('Gather');
    await page.keyboard.press('e');
    await expect(page.locator('#count')).toHaveText((index + 1) + '/4');
  }
  await visit(page, [-3.45, water.north - 1.58]);
  await moveTo(page, [-3.45, water.north + 1.55], 'fall');
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  expect((await state(page)).z).toBeCloseTo(river.checkpoints[1].at[1], 1);
  await expect(page.locator('#count')).toHaveText('4/4');
  await page.reload();
  await begin(page);
  await expect(page.locator('#count')).toHaveText('4/4');
  for (const { at } of [...stones].reverse()) await visit(page, at, 'jump');
  await visit(page, [0, water.south + 0.85], 'jump');
  await expect.poll(async () => (await state(page)).progress.checkpoint).toBe('near-bank');
  await visit(page, npcs[1].at);
  await interact(page, 'Give flowers');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('#objective')).toHaveText('Wander to your heart’s content.');
  expect((await state(page)).progress.completed).toEqual(['blue-flowers', 'yellow-flowers']);
  await page.keyboard.press('b');
  await expect(book.getByRole('listitem')).toHaveCount(flowers.length);
  await expect(book).toContainText('9 / 9 collected');
  await expect(book.getByText('Rare', { exact: true })).toHaveCount(2);
  await page.keyboard.press('b');
  await expect(book).toBeHidden();

  expect((await state(page)).listening).toBe(true);
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).listening).toBe(false);
  await expect(page.getByRole('button', { name: 'Music', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(page.locator('#objective')).toHaveText('Meet Pip');
  await expect(page.getByRole('button', { name: 'Music', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('runs in a sandboxed iframe, supports mouse drag and resizes the HUD', async ({ page }, testInfo) => {
  await page.goto('/fixture');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('button', { name: 'Begin exploring' })).toBeVisible();
  const screens = [[1920, 1080], [1366, 768], [2560, 1440], [3440, 1440], [1024, 640]];
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    const bounds = await frame.locator('#view').boundingBox();
    expect(bounds?.width).toBe(width); expect(bounds?.height).toBe(height);
    const objective = await frame.locator('.objective').boundingBox(), map = await frame.locator('.map-shell').boundingBox();
    expect(objective!.x + objective!.width).toBeLessThan(map!.x);
    await expect(frame.getByRole('button', { name: 'Begin exploring' })).toBeInViewport();
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await frame.getByRole('button', { name: 'Begin exploring' }).screenshot({ path: testInfo.outputPath('start-button.png') });
  await page.screenshot({ path: testInfo.outputPath('meadow.png') });
  const iframe = page.frames()[1];
  const yaw = await iframe.evaluate(() => window.floralDebug.snapshot().yaw);
  await frame.getByRole('button', { name: 'Begin exploring' }).click();
  await expect.poll(() => iframe.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.mouse.move(650, 365); await page.mouse.down(); await page.mouse.move(765, 390, { steps: 6 }); await page.mouse.up();
  await expect.poll(() => iframe.evaluate(() => window.floralDebug.snapshot().yaw)).toBeGreaterThan(yaw);
  for (const key of ['M', 'P', 'B']) await expect(frame.locator('.buttons kbd', { hasText: key })).toBeVisible();
  await page.keyboard.press('p');
  await expect(frame.getByRole('dialog', { name: 'Taking a breather' })).toBeVisible();
  await page.keyboard.press('p');
  await expect(frame.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('b');
  await expect(frame.getByRole('dialog', { name: 'Flower book' })).toBeVisible();
  await page.keyboard.press('b');
  await expect(frame.getByRole('dialog')).toBeHidden();

  await page.keyboard.down('w');
  await iframe.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(frame.getByRole('dialog')).toBeVisible();
  await frame.getByRole('button', { name: 'Resume' }).click();
  const z = await iframe.evaluate(() => window.floralDebug.snapshot().z);
  await page.waitForTimeout(250);
  expect(await iframe.evaluate(() => window.floralDebug.snapshot().z)).toBeCloseTo(z, 1);
  await page.keyboard.up('w');
});

test('recovers from corrupt saves and only jumps once when Space is held', async ({ page }) => {
  await denyPointerLock(page);
  await page.addInitScript(key => localStorage.setItem(key, '{damaged'), SAVE_KEY);
  await page.goto(url);
  await begin(page);
  await expect(page.locator('#objective')).toHaveText('Meet Pip');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.keyboard.down('Space');
  await expect.poll(async () => (await state(page)).state).toBe('jumping');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.keyboard.down('Space');
  await page.waitForTimeout(200);
  expect((await state(page)).state).toBe('idle');
  await page.keyboard.up('Space');
});
