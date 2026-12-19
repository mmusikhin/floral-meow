import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fish, rarityName } from '../../src/content/fish';
import { soundClips } from '../../src/content/soundClips';
import { foleyClips } from '../../src/content/foleyClips';
import { caveX, forestOpening, forestOutward } from '../../src/content/cave';
import { summit } from '../../src/content/mountain';
import { flowers, glade, gladeEntry, mountain, mountainEntry, nearBank, farBank, npcs, quests, river, summitRest, water } from '../../src/content/world';
import type { Point, Quest } from '../../src/content/types';
import { cameraConfig } from '../../src/game/GameConfig';
import { defaultSettings, fresh, SAVE_KEY, SAVE_VERSION } from '../../src/systems/Progress';
import type { Progress } from '../../src/systems/Progress';
import { caveRoute } from '../shared/caveRoute';

const url = '/arcade/floral-meow/?debug';
type Snapshot = { x: number; y: number; z: number; yaw: number; grounded: boolean; state: string; listening: boolean; cave: boolean; caveAttack: number; fishing: string; progress: Progress; plants: string[]; chunks: number; calls: number; triangles: number; frameMs: number };
declare global {
  interface Window { floralDebug: { snapshot(): Snapshot; checkpoint(id: string): boolean } }
  interface Window {
    playedEffects: { offset: number; bank: 'foley' | 'effects' }[];
    rejectedEffectOffset?: number;
    rejectedEffectCount: number;
    caveThemeStart?: { requestedAt: number; playedAt?: number };
    caveReveal?: { darkAt: number; revealedAt: number; state: string; color: string; shadeAboveZone: boolean };
    summitDrop?: { x: number; z: number };
    summitLanding?: { impact: Snapshot; resting: Snapshot };
    musicElements?: HTMLMediaElement[];
    overlappingThemes?: string[];
    summitFadeSamples?: { opacity: number; cave: boolean }[];
  }
}

const state = (page: Page) => page.evaluate(() => window.floralDebug.snapshot());
async function trackEffects(page: Page) {
  const bankEnd = Math.max(...Object.values(foleyClips).flat().map(([start, duration]) => start + duration));
  await page.addInitScript(foleyEnd => {
    window.playedEffects = [];
    window.rejectedEffectCount = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      const [, offset, duration] = args;
      const bank = this.buffer && Math.abs(this.buffer.duration - foleyEnd) < 0.25 ? 'foley' : 'effects';
      if (bank === 'foley' && offset !== undefined && offset === window.rejectedEffectOffset) {
        window.rejectedEffectCount++;
        throw new DOMException('Audio device rejected playback', 'InvalidStateError');
      }
      if (offset !== undefined && duration !== undefined) window.playedEffects.push({ offset, bank });
      return start.apply(this, args);
    };
  }, bankEnd);
}
async function expectEffect(page: Page, name: keyof typeof soundClips) {
  const revised = foleyClips[name];
  const offsets = (revised ?? soundClips[name]).map(([offset]) => offset);
  const bank = revised ? 'foley' : 'effects';
  await expect.poll(() => page.evaluate(({ offsets, bank }) =>
    window.playedEffects.some(effect => effect.bank === bank && offsets.includes(effect.offset)), { offsets, bank }),
    { message: `Audio cue ${name}` }).toBe(true);
}
const questNotifications = (page: Page) => page.evaluate(offset =>
  window.playedEffects.filter(e => e.bank === 'foley' && e.offset === offset).length, foleyClips.quest![0][0]);

async function denyPointerLock(page: Page) {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Pointer lock denied'));
  });
}
async function begin(page: Page) {
  const start = page.locator('#start');
  const newGame = start.getByRole('button', { name: 'New game', exact: true });
  const resume = start.getByRole('button', { name: 'Continue', exact: true });
  await expect(newGame).toBeVisible();
  await ((await resume.isVisible()) ? resume : newGame).click();
}

async function trackMusic(page: Page) {
  await page.addInitScript(() => {
    const themes: HTMLMediaElement[] = window.musicElements = [];
    const overlaps: string[] = window.overlappingThemes = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const name = new URL(this.src).pathname.split('/').at(-1);
      if (name?.endsWith('-theme.mp3')) {
        const previous = themes.find(audio => audio !== this && !audio.paused);
        if (previous) overlaps.push(`${previous.src} → ${this.src}`);
        if (!themes.includes(this)) themes.push(this);
      }
      return play.call(this);
    };
  });
}

async function expectTheme(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => window.musicElements!
    .filter(audio => !audio.paused && audio.currentTime > 0)
    .map(audio => ({ name: new URL(audio.src).pathname.split('/').at(-1), loop: audio.loop }))))
    .toEqual([{ name: name + '-theme.mp3', loop: true }]);
  expect(await page.evaluate(() => window.overlappingThemes)).toEqual([]);
}

async function moveTo(page: Page, [x, z]: Point, mode: 'walk' | 'jump' | 'fall' = 'walk', reach = mode === 'jump' ? 0.35 : 0.72) {
  return page.evaluate(async ({ x, z, mode, reach, sensitivity, onRiver }) => {
    const originalFrame = window.requestAnimationFrame;
    const nativeFrame = originalFrame.bind(window);
    const frame = () => new Promise<void>(resolve => nativeFrame(() => resolve()));
    const key = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const canvas = document.querySelector('canvas#view')!;
    const pointer = { pointerId: 777, button: 0, bubbles: true, isPrimary: true };
    const aim = (current: Snapshot) => {
      const yaw = Math.atan2(x - current.x, current.z - z);
      const diff = Math.atan2(Math.sin(yaw - current.yaw), Math.cos(yaw - current.yaw));
      if (Math.abs(diff) < 0.001) return;
      canvas.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, clientX: 0 }));
      window.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: diff / sensitivity }));
      canvas.dispatchEvent(new PointerEvent('pointercancel', pointer));
    };
    if (mode === 'walk' && onRiver && reach < 0.2) {
      // Allow the test to steer before the player crosses a narrow stone in one slow frame.
      let routeTime: number | undefined;
      window.requestAnimationFrame = callback => nativeFrame(now => {
        routeTime = routeTime === undefined ? now : Math.min(now, routeTime + 1000 / 30);
        callback(routeTime);
      });
    }
    try {
      aim(window.floralDebug.snapshot());
      await frame();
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
          if (mode !== 'fall' && remaining < reach) break;
          if (mode === 'jump' && airborne && current.grounded) break;
          if (mode === 'jump' || mode === 'walk' && reach < 0.2) aim(current);
        }
      } finally { key('keyup', code); }
      if (mode === 'fall') throw new Error('Never entered water near ' + JSON.stringify({ x, z, current }));
      const settle = performance.now();
      do {
        await frame();
        current = window.floralDebug.snapshot();
        if (current.state === 'drowning') throw new Error('Drowned after landing near ' + JSON.stringify({ x, z, current }));
      } while ((!onRiver && performance.now() - settle < 280) || !current.grounded && performance.now() - settle < 1400);
      return current;
    } finally { window.requestAnimationFrame = originalFrame; }
  }, { x, z, mode, reach, sensitivity: cameraConfig.sensitivity, onRiver: z > water.north && z < water.south });
}
async function visit(page: Page, at: Point, mode: 'walk' | 'jump' = 'walk', tolerance = 0.9) {
  const result = await moveTo(page, at, mode);
  expect(Math.hypot(at[0] - result.x, at[1] - result.z), JSON.stringify({ at, result })).toBeLessThan(tolerance);
  expect(result.grounded).toBe(true);
}
async function crossStones(page: Page, route: readonly Point[]) {
  for (const [i, at] of route.entries()) {
    await visit(page, at, 'jump');
    // Set up long jumps on the side of the stone that faces the next landing.
    const next = route[i + 1];
    const dx = next ? next[0] - at[0] : 0, dz = next ? next[1] - at[1] : 0;
    const gap = Math.hypot(dx, dz), lead = gap > 2.75 ? 0.20 / gap : 0;
    const launch: Point = [at[0] + dx * lead, at[1] + dz * lead];
    const landing = await state(page);
    if (Math.hypot(launch[0] - landing.x, launch[1] - landing.z) > 0.18) {
      const settled = await moveTo(page, launch, 'walk', 0.14);
      expect(settled.grounded).toBe(true);
      expect(Math.hypot(launch[0] - settled.x, launch[1] - settled.z)).toBeLessThan(0.28);
    }
  }
}

async function approachNpc(page: Page, [x, z]: Point) {
  const start = await state(page);
  const dx = start.x - x, dz = start.z - z;
  const distance = Math.hypot(dx, dz);
  if (distance > 1.22) {
    // Dialogue is triggered from beside the character, with space for both heads.
    const at = [x + dx / distance * 1.22, z + dz / distance * 1.22] as const;
    const result = await moveTo(page, at, 'walk', 0.19);
    expect(Math.hypot(result.x - at[0], result.z - at[1])).toBeLessThan(0.55);
  }
  await expect(page.locator('#prompt')).toContainText('Talk');
}
async function interact(page: Page, action: string) {
  await expect(page.locator('#prompt')).toBeVisible();
  await page.keyboard.press('e');
  await page.getByRole('button', { name: action, exact: true }).click();
}

async function acceptQuest(page: Page, quest: Quest, first = 0, second = 0) {
  const { intro, offer } = quest.dialogue;
  const answer = intro.answers[first], followUp = answer.followUp[second];
  await interact(page, answer.label);
  await expect(page.locator('#line')).toHaveText(answer.reply);
  for (const choice of answer.followUp) await expect(page.getByRole('button', { name: choice.label, exact: true })).toBeVisible();
  await page.getByRole('button', { name: followUp.label, exact: true }).click();
  await expect(page.locator('#line')).toContainText(followUp.reply);
  await expect(page.locator('#line')).toContainText(offer);
  await page.getByRole('button', { name: 'Accept quest', exact: true }).click();
}

test('shows a startup screen and gives Finch distinct replies that lead to the same quest', async ({ page }) => {
  let load!: () => void;
  const assets = new Promise<void>(resolve => { load = resolve; });
  await page.route('**/assets/*.js', async route => {
    await assets;
    await route.continue();
  });
  await denyPointerLock(page);
  await page.goto(url, { waitUntil: 'commit' });
  try {
    await expect(page.getByRole('region', { name: 'Loading FLORAL MEOW' })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Loading progress' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New game' })).toHaveCount(0);
  } finally { load(); }
  await expect(page.locator('.brand')).toBeVisible();
  await begin(page);
  await expect(page.locator('#boot')).toHaveCount(0);
  await expect(page.locator('.brand')).toBeHidden();
  await approachNpc(page, npcs[0].at);
  const { intro, offer } = quests[0].dialogue;
  await expect(page.locator('#prompt')).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.locator('#line')).toHaveText(intro.line);
  for (const answer of intro.answers) await expect(page.getByRole('button', { name: answer.label })).toBeVisible();
  await expect(page.locator('.dialog-card .portrait')).toHaveAttribute('data-animal', 'fox');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: intro.answers[1].label })).not.toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('button', { name: intro.answers[0].label })).not.toBeFocused();
  await page.getByRole('button', { name: intro.answers[0].label }).click();
  await expect(page.locator('#line')).toHaveText(intro.answers[0].reply);
  for (const choice of intro.answers[0].followUp) await expect(page.getByRole('button', { name: choice.label, exact: true })).toBeVisible();
  await page.getByRole('button', { name: intro.answers[0].followUp[1].label }).click();
  await expect(page.locator('#line')).toContainText(intro.answers[0].followUp[1].reply);
  await expect(page.locator('#line')).toContainText(offer);
  await page.keyboard.press('e');
  await expect(page.locator('.dialog-card')).toBeHidden();
  expect((await state(page)).progress.active).toBeNull();
  await acceptQuest(page, quests[0], 1, 1);
  expect((await state(page)).progress.active).toBe(quests[0].id);
});

test('lands beside Finch with forward held through the jump', async ({ page }) => {
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  const [x, z] = river.npcs[0].at;
  const start = await moveTo(page, [x, z], 'walk', 1.7);
  await page.keyboard.down('w');
  try {
    await page.keyboard.press('Space');
    await page.waitForFunction(({ x, z, y }) => {
      const cat = window.floralDebug.snapshot();
      return cat.y > y + 0.4 && Math.hypot(cat.x - x, cat.z - z) < 1;
    }, { x, z, y: start.y }, { timeout: 3000 });
    await page.waitForFunction(y => {
      const cat = window.floralDebug.snapshot();
      return cat.grounded && Math.abs(cat.y - y) < 0.05;
    }, start.y, { timeout: 3000 });
  } finally { await page.keyboard.up('w'); }
});

test('switches menu and game music and continues saved progress from the main menu', async ({ page }) => {
  await trackMusic(page);
  await trackEffects(page);
  await denyPointerLock(page);
  await page.goto(url);
  const start = page.locator('#start');
  const resume = start.getByRole('button', { name: 'Continue' });
  const newGame = start.getByRole('button', { name: 'New game' });
  const backdrop = page.locator('video#menu-backdrop');
  await expect(resume).toBeHidden();
  await expect.poll(() => backdrop.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
  expect(await backdrop.evaluate((video: HTMLVideoElement) => [video.videoWidth, video.videoHeight, video.duration]))
    .toEqual([1920, 1080, 6]);
  const clip = await backdrop.evaluate((video: HTMLVideoElement) => {
    video.currentTime = video.duration - 0.1;
    return video.currentSrc;
  });
  await expect.poll(() => backdrop.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeLessThan(3);
  await page.mouse.click(775, 300);
  await expect(page.locator('.kitten-heart')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.playedEffects.map(e => e.offset))).toContain(foleyClips.meow![0][0]);
  await expect(page.locator('.kitten-heart')).toHaveCount(0);
  await expect(page.locator('.brand img')).toHaveCount(0);
  await page.locator('.wordmark').click();
  await page.evaluate(() => { window.playedEffects = []; });
  await page.mouse.move(775, 300);
  expect(await page.evaluate(() => window.playedEffects.map(e => e.offset))).not.toContain(foleyClips.hint![0][0]);
  await newGame.hover();
  expect(await newGame.evaluate(button => getComputedStyle(button, '::after').content)).toBe('none');
  await expect.poll(() => page.evaluate(() => window.playedEffects.map(e => e.offset))).toContain(foleyClips.hint![0][0]);
  await expectTheme(page, 'main-menu');
  await begin(page);
  await expect(backdrop).toBeHidden();
  expect(await backdrop.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await expectTheme(page, 'main');
  await approachNpc(page, npcs[0].at);
  await acceptQuest(page, quests[0]);
  await expectTheme(page, 'main');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expectTheme(page, 'main-menu');
  await expect(backdrop).toBeVisible();
  await expect.poll(() => backdrop.evaluate((video: HTMLVideoElement) => video.paused)).toBe(false);
  expect(await backdrop.evaluate((video: HTMLVideoElement) => video.currentSrc)).toBe(clip);
  await expect(page.locator('.navigation')).toBeHidden();
  await expect(page.locator('.npc-label')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(backdrop).not.toHaveAttribute('src');
  await expect(backdrop).toHaveAttribute('poster', /menu-fishing.*\.webp$/);
  await expect(resume).toBeEnabled();
  expect(await resume.evaluate(button => getComputedStyle(button, '::after').content)).toBe('none');
  const saved = await state(page);
  await newGame.click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await resume.click();
  await expectTheme(page, 'main');
  expect((await state(page)).progress).toEqual(saved.progress);
  expect((await state(page)).z).toBeCloseTo(saved.z, 1);
  await page.reload();
  await resume.click();
  expect((await state(page)).progress.active).toBe(quests[0].id);
});

test('drowning returns to the departure bank even with Hazel’s checkpoint saved', async ({ page }) => {
  const progress = { ...fresh(), checkpoint: mountainEntry.id };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }),
  });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  for (const [bank, direction] of [[nearBank, -1], [farBank, 1]] as const) {
    expect(await page.evaluate(id => window.floralDebug.checkpoint(id), bank.id)).toBe(true);
    const edge = direction < 0 ? water.south : water.north;
    await moveTo(page, [direction < 0 ? 3.4 : -3.45, edge + direction * 1.65], 'fall');
    await expect.poll(async () => (await state(page)).state).toBe('idle');
    const landed = await state(page);
    expect(landed.x).toBeCloseTo(bank.at[0], 1);
    expect(landed.z).toBeCloseTo(bank.at[1], 1);
  }
});

test('drowns and returns to the bank if the kitten stays on a sinking stone', async ({ page }) => {
  await trackEffects(page);
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  expect(await page.evaluate(id => window.floralDebug.checkpoint(id), nearBank.id)).toBe(true);
  await moveTo(page, [0, water.south + 0.72], 'walk', 0.22);
  const stones = river.obstacles.filter(obstacle => obstacle.look === 'stone');
  await crossStones(page, [stones[0].at, stones[1].at]);
  await expectEffect(page, 'stone');
  const landed = await state(page);
  const transition = await page.evaluate(async landingY => {
    const end = performance.now() + 5000;
    const shade = document.querySelector<HTMLElement>('#shade')!;
    let began = 0, fadeDelay = Infinity;
    while (performance.now() < end) {
      const { state, y } = window.floralDebug.snapshot();
      const now = performance.now();
      if (state === 'drowning' && y < landingY - 0.13) {
        began ||= now;
        if (Number(shade.style.opacity) > 0.05) fadeDelay = Math.min(fadeDelay, now - began);
      }
      if (state === 'respawning' && began) return { fadeDelay, duration: now - began };
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    throw new Error('The sinking stone did not return the kitten to the bank.');
  }, landed.y);
  expect(transition.fadeDelay).toBeLessThan(200);
  expect(transition.duration).toBeLessThan(800);
  await expect(page.locator('#notice')).toContainText('Back to the bank');
  await expect.poll(async () => (await state(page)).z).toBeCloseTo(nearBank.at[1], 1);
});

test('plays the river quest first, crosses both ways and opens Pip’s quest', async ({ page }) => {
  test.setTimeout(290_000);
  await trackEffects(page);
  const errors: string[] = [];
  await trackMusic(page);
  page.on('pageerror', error => errors.push(error.message));
  await denyPointerLock(page);
  await page.goto(url);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'High' })).toBeChecked();
  await page.getByRole('radio', { name: 'Low' }).check();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await begin(page);

  await expect(page.locator('#objective')).toHaveText('Meet Finch');
  await expect(page.locator('.gear-slot')).toHaveCount(4);
  await expect(page.locator('.flower-slot svg')).toBeHidden();
  await approachNpc(page, npcs[0].at);
  await acceptQuest(page, quests[0]);
  await expect(page.locator('#count')).toHaveText('0/4');
  expect(await questNotifications(page)).toBe(1);
  await visit(page, [0.1, -25.3]);
  await expect.poll(async () => (await state(page)).progress.checkpoint).toBe('near-bank');
  await moveTo(page, [3.5, water.south - 1.6], 'fall');
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  expect((await state(page)).z).toBeCloseTo(river.checkpoints[1].at[1], 1);
  await expect(page.locator('#notice')).toHaveText('Oops! Back to the bank.');
  expect((await state(page)).progress.failedRuns).toContain('clean-river');
  await moveTo(page, [0, water.south + 0.72], 'walk', 0.22);

  const stones = river.obstacles.filter(obstacle => obstacle.look === 'stone');
  await crossStones(page, stones.map(stone => stone.at));
  await visit(page, [0, water.north - 0.88], 'jump');
  for (const [index, flower] of river.flowers.entries()) {
    await visit(page, flower.at);
    await expect(page.locator('#prompt')).toContainText('Gather');
    await page.keyboard.press('e');
    await expect(page.locator('#count')).toHaveText((index + 1) + '/4');
    await expect(page.locator('.blossoms .picked')).toHaveCount(index + 1);
    expect(await questNotifications(page)).toBe(index + 1 === quests[0].count ? 2 : 1);
  }
  await visit(page, [-3.45, water.north - 1.58]);
  await moveTo(page, [-3.45, water.north + 1.55], 'fall');
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  expect((await state(page)).progress.checkpoint).toBe('far-bank');
  await expect(page.locator('#count')).toHaveText('4/4');
  await page.reload();
  await begin(page);
  await expect(page.locator('#count')).toHaveText('4/4');

  await crossStones(page, [...stones].reverse().map(stone => stone.at));
  await visit(page, [0, water.south + 0.85], 'jump');
  await expect.poll(async () => (await state(page)).progress.checkpoint).toBe('near-bank');
  await approachNpc(page, npcs[0].at);
  await interact(page, 'Give flowers');
  const reward = page.getByRole('dialog', { name: 'Choose a gift' });
  await expect(reward.getByRole('button')).toHaveCount(2);
  await expect(reward.getByRole('button', { name: /Wooden Shield/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reward).toBeVisible();
  await reward.getByRole('button', { name: /Wooden Sword/ }).click();
  const sword = page.getByRole('button', { name: '1 · Wooden Sword' });
  await expect(sword).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(page.getByRole('button', { name: '3 · Empty' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(sword).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#objective')).toHaveText('Meet Pip');
  await expect(page.locator('#waypoint')).toBeVisible();
  await visit(page, [3.3, -21]);
  await approachNpc(page, npcs[1].at);
  await acceptQuest(page, quests[1], 1);
  await expect(page.locator('#waypoint')).toBeHidden();
  await expectTheme(page, 'pip');
  await expect(page.locator('#count')).toHaveText('0/10');
  expect((await state(page)).progress.completed).toEqual(['yellow-flowers']);
  await page.keyboard.press('b');
  await expect(page.getByRole('dialog', { name: 'Fish journal' })).toBeHidden();
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).listening).toBe(false);
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  await expect(page.locator('#objective')).toHaveText('Meet Finch');
  await expect.poll(async () => (await state(page)).listening).toBe(false);
  expect((await state(page)).progress).toEqual(fresh());
  expect(errors).toEqual([]);
});

test('a snapflower takes the glade haul, revives the kitten at the entrance and allows a retry', async ({ page }) => {
  await trackEffects(page);
  const progress: Progress = { ...fresh(), active: 'blue-flowers', completed: ['yellow-flowers'],
    checkpoint: gladeEntry.id, collected: river.flowers.map(flower => flower.id), rewards: ['sword', null] };
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, save);
  }, { key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }) });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);

  const first = glade.flowers[0];
  const pickup: Point = [first.at[0], first.at[1] + 1.19];
  await visit(page, pickup);
  await expect(page.locator('#prompt')).toContainText('Gather');
  await page.keyboard.press('e');
  await expect(page.locator('#count')).toHaveText('1/10');
  await moveTo(page, [22.45, -18.99]);
  await expect(page.locator('#notice')).toContainText('Lost 1 glade flower');
  await expect.poll(() => page.evaluate(() => window.playedEffects.map(e => e.offset))).toContain(foleyClips.meow![0][0]);
  for (const cue of ['turf', 'warning', 'lunge', 'bite'] as const) await expectEffect(page, cue);
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  expect((await state(page)).x).toBeCloseTo(gladeEntry.at[0], 1);
  expect((await state(page)).progress.collected).toEqual(river.flowers.map(flower => flower.id));

  await page.reload();
  await begin(page);
  await expect(page.locator('#count')).toHaveText('0/10');
  expect((await state(page)).progress.failedRuns).toContain('clean-glade');
  await visit(page, pickup);
  await page.keyboard.press('e');
  await expect(page.locator('#count')).toHaveText('1/10');
  await expect(page.locator('.flower-slot')).toHaveAttribute('data-flower', 'blue');
  const petals = page.locator('.flower-slot [fill="currentColor"]');
  await expect(petals).toHaveCSS('fill', 'rgb(158, 172, 255)');
  await page.keyboard.press('4');
  await expect(page.locator('.flower-slot')).toHaveAttribute('aria-pressed', 'true');
  await expect(petals).toHaveCSS('fill', 'rgb(158, 172, 255)');
  await expect(page.locator('.slot-count')).toHaveText('1');
});

async function clickWithFeedback(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true });
  await page.mouse.move(2, 2);
  await page.evaluate(() => { window.playedEffects = []; });
  await button.hover();
  await expect(button).toHaveCSS('cursor', /, pointer$/);
  await button.click();
  const cues = await page.evaluate(() => window.playedEffects.filter(e => e.bank === 'foley').map(e => e.offset));
  expect(cues).toEqual([foleyClips.hint![0][0], foleyClips.ui![0][0]]);
}

test('returns pointer lock after dialogue and after resuming from pause', async ({ page }) => {
  await trackEffects(page);
  await page.goto(url);
  const locked = () => page.evaluate(() => document.pointerLockElement?.id ?? '');
  await begin(page);
  await expect.poll(locked).toBe('view');

  await page.keyboard.down('w');
  try {
    await expect(page.locator('#prompt')).toContainText('Talk · Finch');
    await page.keyboard.press('e');
    await expect(page.getByRole('button', { name: quests[0].dialogue.intro.answers[0].label })).toBeVisible();
    const stopped = await state(page);
    expect(stopped.state).toBe('idle');
    await page.waitForTimeout(170);
    const still = await state(page);
    expect([still.x, still.z]).toEqual([stopped.x, stopped.z]);
  } finally {
    await page.keyboard.up('w');
  }

  await expect.poll(locked).toBe('');
  await page.getByRole('button', { name: quests[0].dialogue.intro.answers[0].label }).click();
  await page.getByRole('button', { name: quests[0].dialogue.intro.answers[0].followUp[0].label }).click();
  await page.getByRole('button', { name: 'Accept quest' }).click();
  await expect.poll(locked).toBe('view');

  await page.keyboard.press('e');
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  await expect.poll(locked).toBe('');
  await clickWithFeedback(page, 'Continue');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(locked).toBe('view');

  // The browser can release the mouse before pause opens, for example after Escape.
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(locked).toBe('');
  await page.keyboard.press('Tab');
  await clickWithFeedback(page, 'Resume');
  await expect(page.locator('#view')).toBeFocused();
  await expect.poll(locked).toBe('view');
});

test('returns mouse control when closing the fish journal with the keyboard', async ({ page }) => {
  await trackEffects(page);
  const progress: Progress = {
    ...fresh(), checkpoint: nearBank.id, expedition: 'escaped', accessory: 'bow', kitClaimed: true,
    completed: quests.map(quest => quest.id),
    collected: quests.flatMap(quest => flowers.filter(flower => flower.quest === quest.id).slice(0, quest.count).map(flower => flower.id)),
    rewards: ['shield', 'frog'],
  };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }),
  });
  await page.goto(url);
  await begin(page);
  const locked = () => page.evaluate(() => document.pointerLockElement?.id ?? '');
  const book = page.getByRole('dialog', { name: 'Fish journal' });
  await expect.poll(locked).toBe('view');
  await page.keyboard.press('b');
  await expect(book).toBeVisible();
  await expect(book).toHaveCSS('background-image', /^url\(["']?data:image\/svg\+xml/);
  for (const leaf of await book.locator('.fish-page').all()) {
    await expect(leaf.locator('.fish-slot')).toHaveCount(6);
    await expect(leaf).toHaveCSS('grid-template-rows', /^([\d.]+px ){2}[\d.]+px$/);
    await expect(leaf).toHaveCSS('grid-template-columns', /^[\d.]+px [\d.]+px$/);
  }
  await expect(book.getByRole('button', { name: 'Close' })).not.toBeFocused();
  await expect.poll(locked).toBe('');
  await page.evaluate(() => { window.playedEffects = []; });
  await page.keyboard.press('b');
  await expect(book).toBeHidden();
  await expectEffect(page, 'ui');
  await expect.poll(locked).toBe('view');

  await page.keyboard.press('b');
  await expect(book).toBeVisible();
  await expect.poll(locked).toBe('');
  await page.waitForFunction(() => !navigator.userActivation.isActive, undefined, { timeout: 12_000 });
  await page.keyboard.press('Escape');
  await expect(book).toBeHidden();
  await expect(page.locator('#view')).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id === 'view'
    || getComputedStyle(document.querySelector('#view')!).cursor === 'none')).toBe(true);
  const yaw = (await state(page)).yaw;
  await page.mouse.move(720, 310, { steps: 3 });
  await expect.poll(async () => Math.abs((await state(page)).yaw - yaw)).toBeGreaterThan(0.025);
  await page.keyboard.press('ArrowRight');
  await expect.poll(locked).toBe('view');

  await page.setViewportSize({ width: 390, height: 640 });
  await page.keyboard.press('b');
  const leaves = book.locator('.book-leaf');
  await expect(leaves).toHaveCount(2);
  const first = leaves.first(), second = leaves.last();
  await expect(first).toBeVisible();
  await expect(second).toBeHidden();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(first).toBeVisible();
  await book.getByRole('button', { name: /Next page/ }).click();
  await expect(first).toBeHidden();
  await expect(second).toBeVisible();
  await book.getByRole('button', { name: /Previous page/ }).click();
  await expect(first).toBeVisible();
  await clickWithFeedback(page, 'Close');
  await expect(book).toBeHidden();
});

test('chooses Pip’s mobility gift and keeps both gifts after reloading', async ({ page }) => {
  await trackEffects(page);
  const progress: Progress = { ...fresh(), active: 'blue-flowers', completed: ['yellow-flowers'],
    checkpoint: gladeEntry.id, collected: [...river.flowers, ...glade.flowers].map(flower => flower.id),
    inventory: { yellow: 0, blue: 10, pink: 0 }, rewards: ['shield', null] };
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, save);
  }, { key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }) });
  await denyPointerLock(page);
  await trackMusic(page);
  await page.goto(url);
  await begin(page);
  await expectTheme(page, 'pip');
  await approachNpc(page, npcs[1].at);
  await interact(page, 'Give flowers');
  const reward = page.getByRole('dialog', { name: 'Choose a gift' });
  await expect(reward.getByRole('button', { name: /Pogo Stick/ })).toBeVisible();
  const beforeChoice = await page.evaluate(() => window.playedEffects);
  expect(beforeChoice).not.toContainEqual({ bank: 'effects', offset: soundClips.turnIn[0][0] });
  expect(beforeChoice).not.toContainEqual({ bank: 'foley', offset: foleyClips.reward![0][0] });
  await page.keyboard.press('ArrowRight');
  await expect(reward.getByRole('button', { name: /Riding Frog/ })).not.toBeFocused();
  await reward.getByRole('button', { name: /Riding Frog/ }).click();
  await expectEffect(page, 'reward');
  const frog = page.getByRole('button', { name: '2 · Riding Frog' });
  const frogVisible = () => frog.locator('canvas').evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3] > 0);
  await expect(frog).toHaveAttribute('aria-pressed', 'true');
  expect(await frogVisible()).toBe(true);
  await expect(page.locator('#objective')).toHaveText('Meet Hazel');
  await page.reload();
  await begin(page);
  await expect(page.getByRole('button', { name: '1 · Wooden Shield' })).toBeVisible();
  await expect(frog).toBeVisible();
  expect(await frogVisible()).toBe(true);
  expect((await state(page)).progress.rewards).toEqual(['shield', 'frog']);
  expect(await page.evaluate(id => window.floralDebug.checkpoint(id), mountainEntry.id)).toBe(true);
  await approachNpc(page, mountain.npcs[0].at);
  await acceptQuest(page, quests[2]);
  await expectTheme(page, 'hazel');
});

test('survives the summit collapse and cave, chooses Hazel’s accessory, and catches a fish', async ({ page }) => {
  await trackEffects(page);
  await trackMusic(page);
  await page.addInitScript(() => {
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const playback = originalPlay.call(this);
      if (this.src.endsWith('/cave-theme.mp3')) {
        const start: NonNullable<Window['caveThemeStart']> = { requestedAt: performance.now() };
        window.caveThemeStart = start;
        void playback.then(() => { start.playedAt = performance.now(); }, () => undefined);
      }
      return playback;
    };
  });
  const progress: Progress = { ...fresh(), completed: ['yellow-flowers', 'blue-flowers'], checkpoint: summitRest.id,
    collected: [...river.flowers, ...glade.flowers].map(flower => flower.id), rewards: ['sword', 'frog'] };
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, save);
  }, { key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }) });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  const book = page.getByRole('dialog', { name: 'Fish journal' });
  await expect(page.getByRole('button', { name: 'Fish journal' })).toBeHidden();
  expect(await page.evaluate(() => window.floralDebug.checkpoint('cave-entry'))).toBe(false);
  await expect(page.locator('#objective')).toHaveText('Meet Hazel');
  await moveTo(page, summit.at, 'walk', 0.12);
  for (let picked = 1; picked < 5; picked++) {
    await expect(page.locator('#prompt')).toContainText('Gather');
    await page.keyboard.press('e');
    await expect(page.locator('#count')).toHaveText(`${picked}/5`);
    await expect.poll(async () => (await state(page)).state).toBe('idle');
  }
  expect((await state(page)).progress.active).toBe('pink-flowers');
  expect(await questNotifications(page)).toBe(1);
  await expectTheme(page, 'hazel');
  const beforeCollapse = await state(page);
  await expect(page.locator('#prompt')).toContainText('Gather');
  await page.evaluate(() => {
    const sampleDrop = () => {
      const { cave, state, x, z } = window.floralDebug.snapshot();
      if (!cave && state === 'falling') window.summitDrop = { x, z };
      else if (!cave) requestAnimationFrame(sampleDrop);
    };
    requestAnimationFrame(sampleDrop);
    let impact: Snapshot | undefined, restUntil = 0;
    const sampleLanding = (now: number) => {
      const current = window.floralDebug.snapshot();
      if (!impact && current.cave && current.state === 'tripping') {
        impact = current;
        restUntil = now + 225;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
      } else if (impact && now >= restUntil) {
        window.summitLanding = { impact, resting: current };
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
        return;
      }
      requestAnimationFrame(sampleLanding);
    };
    requestAnimationFrame(sampleLanding);
    const shade = document.querySelector<HTMLElement>('#shade')!;
    let darkAt: number | undefined;
    let color = '';
    const observer = new MutationObserver(() => {
      if (Number(shade.style.opacity) === 1 && darkAt === undefined) {
        darkAt = performance.now();
        color = getComputedStyle(shade).backgroundColor;
      } else if (Number(shade.style.opacity) < 1 && darkAt !== undefined) {
        // Include noninteractive layers in the hit test to verify paint order over the zone label.
        const zone = document.querySelector<HTMLElement>('#zone')!;
        const { x, y, width, height } = zone.getBoundingClientRect();
        shade.style.pointerEvents = zone.style.pointerEvents = 'auto';
        const layers = document.elementsFromPoint(x + width / 2, y + height / 2);
        shade.style.pointerEvents = zone.style.pointerEvents = '';
        const shadeAboveZone = layers.includes(zone) && layers[0] === shade;
        window.caveReveal = { darkAt, revealedAt: performance.now(), state: window.floralDebug.snapshot().state, color, shadeAboveZone };
        observer.disconnect();
      }
    });
    observer.observe(shade, { attributes: true, attributeFilter: ['style'] });
  });
  await page.keyboard.press('e');
  await expect(page.locator('#notice')).toContainText('summit is crumbling');
  expect(await questNotifications(page)).toBe(2);
  const dropPoint = () => page.evaluate(() => window.summitDrop);
  await expect.poll(dropPoint).toBeDefined();
  const falling = (await dropPoint())!;
  expect(Math.hypot(falling.x - beforeCollapse.x, falling.z - beforeCollapse.z)).toBeLessThan(0.10);
  const landing = () => page.evaluate(() => window.summitLanding);
  await expect.poll(landing).toBeDefined();
  const { impact, resting } = (await landing())!;
  const fallCues = await page.evaluate(({ meow, collapse }) => window.playedEffects
    .filter(e => e.bank === 'foley' && e.offset === meow || e.bank === 'effects' && e.offset === collapse)
    .map(e => e.offset), { meow: foleyClips.meow![0][0], collapse: soundClips.collapse[0][0] });
  expect(fallCues).toEqual([soundClips.collapse[0][0], foleyClips.meow![0][0]]);
  expect(impact.grounded).toBe(true);
  expect(impact.y).toBeCloseTo(0.57, 1);
  expect(resting.state).toBe('tripping');
  expect(Math.hypot(resting.x - impact.x, resting.z - impact.z)).toBeLessThan(0.03);
  await expect(page.locator('#notice')).toContainText('A sword and shield can’t protect you here');
  await expect.poll(async () => (await state(page)).state).toBe('idle');
  const timing = await page.evaluate(() => ({ theme: window.caveThemeStart!, reveal: window.caveReveal! }));
  expect(timing.reveal.color).toBe('rgb(7, 8, 16)');
  expect(timing.reveal.shadeAboveZone).toBe(true);
  expect(timing.reveal.state).toBe('tripping');
  expect(timing.reveal.revealedAt - timing.reveal.darkAt).toBeGreaterThan(1900);
  expect(timing.theme.requestedAt).toBeGreaterThan(timing.reveal.darkAt);
  expect(timing.theme.playedAt).toBeLessThan(timing.reveal.revealedAt);
  await expect(page.locator('#objective')).toContainText('Find the side passage');
  await page.keyboard.down('w');
  try {
    await expect(page.locator('#notice')).toContainText('Back at the start');
  } finally {
    await page.keyboard.up('w');
  }
  await expect.poll(async () => (await state(page)).z).toBeCloseTo(6, 1);
  expect((await state(page)).progress.inventory.pink).toBe(5);
  for (const cue of ['gather', 'stone', 'crystal', 'caveLunge', 'caveBite'] as const) await expectEffect(page, cue);
  await page.reload();
  await begin(page);
  await expect.poll(async () => (await state(page)).cave).toBe(true);
  const savedCaveRun = (await state(page)).progress;
  expect(savedCaveRun.achievements).toContain('summit');
  expect(savedCaveRun.failedRuns).toContain('clean-cave');
  await moveTo(page, [caveX - 1.78, 3.96], 'walk', 0.15);
  expect((await state(page)).caveAttack).toBe(0);
  await page.locator('#view').click();
  await expectEffect(page, 'caveLunge');
  await expect(page.locator('#notice')).toContainText('Back at the start');
  await expect.poll(async () => (await state(page)).z).toBeCloseTo(6, 1);

  await page.evaluate(async ({ route, sensitivity }) => {
    const send = (type: string, code = 'KeyW') => window.dispatchEvent(new KeyboardEvent(type, { code }));
    const nativeFrame = window.requestAnimationFrame.bind(window);
    const frame = () => new Promise<void>(resolve => nativeFrame(() => resolve()));
    // Allow the navigation code to steer between fixed steps on slower software renderers.
    const originalFrame = window.requestAnimationFrame;
    let routeTime: number | undefined;
    window.requestAnimationFrame = callback => nativeFrame(now => {
      routeTime = routeTime === undefined ? now : routeTime + 1000 / 60 + 0.00001;
      callback(routeTime);
    });
    const canvas = document.querySelector('canvas#view')!;
    const pointer = { pointerId: 778, button: 0, bubbles: true, isPrimary: true };
    const aim = (dx: number, dz: number, yaw: number) => {
      const delta = Math.atan2(dx, -dz) - yaw;
      const span = Math.atan2(Math.sin(delta), Math.cos(delta)) / sensitivity;
      canvas.dispatchEvent(new PointerEvent('pointerdown', pointer));
      window.dispatchEvent(new PointerEvent('pointermove', { ...pointer, clientX: span }));
      canvas.dispatchEvent(new PointerEvent('pointercancel', pointer));
    };
    let walking = false;
    try {
      for (const { at: [x, z], jump } of route) {
        let jumpSent = false;
        const until = performance.now() + 22000;
        while (performance.now() < until) {
          const next = window.floralDebug.snapshot();
          if (!next.cave) return;
          if (next.caveAttack || next.state === 'eaten') throw new Error('The player woke the cave creatures at ' + [next.x, next.z]);
          const dx = x - next.x, dz = z - next.z;
          if (Math.hypot(dx, dz) < 0.13) break;
          const walk: boolean = next.grounded || walking;
          if (walk) aim(dx, dz, next.yaw);
          if (walk !== walking) {
            walking = walk; send(walking ? 'keydown' : 'keyup');
          }
          if (jump && next.grounded && !jumpSent) {
            send('keydown', 'Space'); send('keyup', 'Space'); jumpSent = true;
          }
          await frame();
        }
      }
      throw new Error('Could not find the cave exit.');
    } finally { send('keyup'); window.requestAnimationFrame = originalFrame; }
  }, { route: caveRoute, sensitivity: cameraConfig.sensitivity });

  await expect(page.locator('#objective')).toHaveText('Return to Hazel');
  await expectTheme(page, 'main');
  expect((await state(page)).progress.expedition).toBe('escaped');
  expect((await state(page)).progress.achievements).not.toContain('clean-cave');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  expect((await state(page)).y).toBeCloseTo(0.57, 1);
  const mouthPoint = (depth: number): Point => [forestOpening[0] + forestOutward[0] * depth, forestOpening[1] + forestOutward[1] * depth];
  await moveTo(page, mouthPoint(2.1), 'walk', 0.19);
  await moveTo(page, mouthPoint(-0.65), 'walk', 0.12);
  await expect(page.locator('#prompt')).toBeHidden();
  await page.keyboard.press('e');
  expect((await state(page)).cave).toBe(false);
  await page.keyboard.down('w');
  try { await expect.poll(async () => (await state(page)).cave).toBe(true); }
  finally { await page.keyboard.up('w'); }
  await page.keyboard.down('s');
  try { await expect.poll(async () => (await state(page)).cave).toBe(false); }
  finally { await page.keyboard.up('s'); }
  await visit(page, mouthPoint(2.1));
  await visit(page, [34.0, 22.9]);
  await visit(page, [31.4, 17.4]);
  await visit(page, [29.0, 6.3]);
  await approachNpc(page, mountain.npcs[0].at);
  await interact(page, 'Give flowers');
  const accessory = page.getByRole('dialog', { name: 'Choose an accessory' });
  await expect(accessory.getByRole('button', { name: /Black Sunglasses/ })).toBeVisible();
  await accessory.getByRole('button', { name: /Ribbon Bow/ }).click();
  const kit = page.getByRole('dialog', { name: 'Fishing rod & journal' });
  const story = page.locator('[data-achievement="story-complete"]');
  await expect(kit).toBeVisible();
  await expect(story).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fish journal' })).toBeHidden();
  await page.reload();
  await begin(page);
  await kit.getByRole('button', { name: /Take the fishing rod and journal/ }).click();
  await expect(story.locator('strong')).toHaveText('A Meadow in Bloom');
  await expect(page.getByRole('button', { name: '3 · Fishing Rod' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.slot-count')).toBeHidden();
  await page.keyboard.press('b');
  await expect(book.locator('.fish-page')).toHaveCount(2);
  await expect(book.locator('.fish-slot:empty')).toHaveCount(12);
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.floralDebug.checkpoint('near-bank'))).toBe(true);
  await expect(page.locator('#prompt')).toContainText('Cast the line');
  await page.mouse.click(520, 310);
  await expect.poll(async () => (await state(page)).fishing).toBe('casting');
  await page.waitForFunction(() => window.floralDebug.snapshot().fishing === 'bite');
  await page.mouse.click(520, 310);
  await expect.poll(async () => (await state(page)).progress.fish.length).toBe(1);
  const caughtFish = page.getByRole('dialog', { name: 'Fish caught!' });
  const journal = caughtFish.getByRole('button', { name: 'Fish journal' });
  await expect(journal.locator('kbd')).toHaveText('B');
  await journal.click();
  await expect(book.locator('.fish-count')).toHaveText('×1');
  await page.keyboard.press('b');
  await expect(book).toBeHidden();
  await expect(caughtFish).toBeHidden();
  await page.reload();
  await begin(page);
  await expect(story).toHaveCount(0);
  expect((await state(page)).progress.achievements).toContain('story-complete');
  await page.keyboard.press('b');
  await expect(book.locator('.fish-slot:empty')).toHaveCount(11);
  await expect(book.locator('.fish-count')).toHaveText('×1');
  expect((await state(page)).progress.accessory).toBe('bow');
});

test('fades out before the second drop through the summit opening and fades back in underground', async ({ page }) => {
  await trackMusic(page);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.endsWith('/cave-theme.mp3')) {
        HTMLMediaElement.prototype.play = play;
        return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
      }
      return play.call(this);
    };
  });
  const progress: Progress = {
    ...fresh(), active: 'pink-flowers', completed: ['yellow-flowers', 'blue-flowers'],
    checkpoint: summitRest.id, collected: flowers.map(flower => flower.id), inventory: { yellow: 0, blue: 0, pink: 5 },
    rewards: ['shield', 'frog'], expedition: 'escaped',
  };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }),
  });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.evaluate(() => {
    const shade = document.querySelector<HTMLElement>('#shade')!;
    window.summitFadeSamples = [];
    new MutationObserver(() => {
      if (shade.classList.contains('cave-transition')) {
        window.summitFadeSamples!.push({ opacity: Number(shade.style.opacity), cave: window.floralDebug.snapshot().cave });
      }
    }).observe(shade, { attributes: true, attributeFilter: ['style'] });
  });
  await page.keyboard.down('w');
  try { await expect.poll(async () => (await state(page)).cave).toBe(true); }
  finally { await page.keyboard.up('w'); }
  await expect(page.locator('#shade')).toHaveCSS('opacity', '0');
  const samples = await page.evaluate(() => window.summitFadeSamples!);
  const partial = ({ opacity }: { opacity: number }) => opacity > 0.02 && opacity < 0.98;
  expect(samples.filter(sample => !sample.cave && partial(sample)).length).toBeGreaterThan(1);
  expect(samples.some(sample => !sample.cave && sample.opacity === 1)).toBe(true);
  expect(samples.filter(sample => sample.cave && partial(sample)).length).toBeGreaterThan(1);
  await page.keyboard.press('Shift');
  await expectTheme(page, 'cave');
});

test('animates an empty retrieve and reveals the caught fish before returning to play', async ({ page }) => {
  await trackEffects(page);
  const progress: Progress = {
    ...fresh(), checkpoint: nearBank.id, expedition: 'escaped', accessory: 'bow', kitClaimed: true,
    completed: quests.map(quest => quest.id),
    collected: quests.flatMap(quest => flowers.filter(flower => flower.quest === quest.id).slice(0, quest.count).map(flower => flower.id)),
    rewards: ['shield', 'frog'],
  };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY, save: JSON.stringify({ version: SAVE_VERSION, progress, settings: { ...defaultSettings, quality: 'low' } }),
  });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  await expect(page.locator('[data-achievement="story-complete"] strong')).toHaveText('A Meadow in Bloom');
  await page.keyboard.press('3');
  const prompt = page.locator('#prompt');
  const reel = () => page.mouse.click(520, 310);
  const result = page.getByRole('dialog', { name: 'Fish caught!' });
  await expect(prompt).toContainText('Cast the line');
  await reel();
  await expect(prompt).toContainText('Wait for a bite');
  await page.evaluate(() => { window.playedEffects = []; });
  await reel();
  await expect(prompt).toContainText('Reeling in');
  await expectEffect(page, 'reel');
  expect(await page.evaluate(() => window.playedEffects.filter(e => e.bank === 'effects'))).toEqual([]);
  await expect(prompt).toContainText('Cast the line');
  await expect(result).toBeHidden();
  expect((await state(page)).progress.fish).toEqual([]);

  await reel();
  await expect(prompt).toContainText('Reel in!', { timeout: 10_000 });
  await page.evaluate(offset => { window.rejectedEffectOffset = offset; }, foleyClips.reel![0][0]);
  await reel();
  await expect(prompt).toContainText('Reeling in');
  const achievement = page.locator('[data-achievement="first-fish"]');
  await expect(achievement.locator('.achievement-detail')).toBeVisible();
  const notice = await achievement.evaluate(card => ({
    title: card.querySelector('strong')?.textContent,
    detail: card.querySelector('.achievement-detail')?.textContent,
    medal: card.querySelector('.achievement-medal')?.textContent,
  }));
  expect(notice).toEqual({ title: 'First Catch', detail: 'Land your first fish.', medal: '' });
  const medal = achievement.locator('.achievement-medal span');
  await expect(medal).toHaveCSS('background-position', '100% 50%');
  await expect(medal).toHaveCSS('background-image', /achievement-medals.*\.webp/);
  await expect(result).toBeVisible();
  expect(await page.evaluate(() => window.rejectedEffectCount)).toBe(1);
  for (const cue of ['cast', 'floatLand', 'floatBite', 'reel', 'catchSplash', 'catchFish'] as const) await expectEffect(page, cue);
  expect((await state(page)).progress.achievements).toContain('first-fish');
  const [caught] = (await state(page)).progress.fish;
  const entry = fish.find(fish => fish.id === caught.id)!;
  expect(caught.count).toBe(1);
  await expect(result.locator('canvas')).toBeVisible();
  await expect(result.getByText(entry.name, { exact: true })).toBeVisible();
  await expect(result.getByText(rarityName[entry.rarity], { exact: true })).toBeVisible();
  await expect(result.getByText('New entry in your fish journal')).toBeVisible();
  const nice = result.getByRole('button', { name: 'Nice!' });
  await expect(nice).not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nice).not.toBeFocused();
  await expect(nice).toHaveCSS('outline-style', 'none');
  await nice.click();
  await expect(prompt).toContainText('Cast the line');
  await page.keyboard.press('b');
  const slot = page.locator('.fish-slot').first();
  await expect(slot).toContainText(entry.name);
  await expect(slot).toContainText('×1');

  await page.keyboard.press('b');
  await page.keyboard.press('1');
  await moveTo(page, [0, water.south + 0.72], 'walk', 0.22);
  // Cross the first sinking rock to fish from the next stable one.
  await crossStones(page, river.obstacles.slice(0, 3).map(stone => stone.at));
  await page.keyboard.press('3');
  await expect(prompt).toContainText('Cast the line');
  await reel();
  await expect(prompt).toContainText('Wait for a bite');
  await expect(prompt).toContainText('Reel in!', { timeout: 10_000 });
  await reel();
  await expect(result).toBeVisible();
  await page.keyboard.press('b');
  await expect(page.getByRole('dialog', { name: 'Fish journal' })).toBeVisible();
  await expect(result).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(prompt).toContainText('Cast the line');
});

test('runs in a sandboxed iframe, supports mouse drag and resizes the HUD', async ({ page }, testInfo) => {
  const external: string[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:4173') return route.continue();
    external.push(url.href);
    return route.abort();
  });
  await page.goto('/fixture');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('button', { name: 'New game' })).toBeVisible();
  const backdrop = frame.locator('video#menu-backdrop');
  await expect.poll(() => backdrop.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
  const screens = [[1920, 1080], [1366, 768], [2560, 1440], [3440, 1440], [1024, 640], [390, 640]];
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    const bounds = await frame.locator('#view').boundingBox();
    expect(bounds?.width).toBe(width); expect(bounds?.height).toBe(height);
    const video = await backdrop.boundingBox();
    expect(video?.width).toBe(width); expect(video?.height).toBe(height);
    await expect(frame.getByRole('button', { name: 'New game' })).toBeInViewport();
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await frame.getByRole('button', { name: 'New game' }).screenshot({ path: testInfo.outputPath('start-button.png') });
  await page.screenshot({ path: testInfo.outputPath('meadow.png') });
  const iframe = page.frames()[1];
  const yaw = await iframe.evaluate(() => window.floralDebug.snapshot().yaw);
  await frame.getByRole('button', { name: 'New game' }).click();
  for (const [width, height] of screens) {
    await page.setViewportSize({ width, height });
    const objective = await frame.locator('.objective').boundingBox(), map = await frame.locator('.map-shell').boundingBox();
    expect(objective!.x + objective!.width).toBeLessThan(map!.x);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(() => iframe.evaluate(() => document.pointerLockElement)).toBeNull();
  const view = frame.locator('#view');
  await expect(view).toHaveCSS('cursor', /, grab$/);
  await page.mouse.move(650, 365); await page.mouse.down();
  await expect(view).toHaveCSS('cursor', /, grabbing$/);
  await page.mouse.move(765, 390, { steps: 6 }); await page.mouse.up();
  await expect(view).toHaveCSS('cursor', /, grab$/);
  await expect.poll(() => iframe.evaluate(() => window.floralDebug.snapshot().yaw)).toBeGreaterThan(yaw);
  for (const key of ['M', 'Tab']) await expect(frame.locator('.buttons kbd', { hasText: key })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(frame.getByRole('dialog', { name: 'Taking a breather' })).toBeVisible();
  const resume = frame.getByRole('button', { name: 'Resume' });
  await expect(resume).not.toBeFocused();
  await expect(resume).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await expect(frame.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('b');
  await expect(frame.getByRole('dialog', { name: 'Fish journal' })).toBeHidden();

  await page.keyboard.down('w');
  await iframe.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(frame.getByRole('dialog')).toBeVisible();
  await frame.getByRole('button', { name: 'Resume' }).click();
  const z = await iframe.evaluate(() => window.floralDebug.snapshot().z);
  await page.waitForTimeout(250);
  expect(await iframe.evaluate(() => window.floralDebug.snapshot().z)).toBeCloseTo(z, 1);
  await page.keyboard.up('w');
  expect(external).toEqual([]);
});

test('keeps mouse sensitivity after reload and applies it to camera dragging', async ({ page }) => {
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  await page.keyboard.press('Tab');
  const sensitivity = page.getByLabel('Mouse sensitivity');
  await expect(sensitivity).toHaveValue('1');
  await sensitivity.click({ position: { x: 8, y: 7 } });
  await expect(sensitivity).toHaveValue('0.25');
  await expect(sensitivity).toHaveAttribute('aria-valuetext', '25%');
  await page.reload();
  await begin(page);
  await page.keyboard.press('Tab');
  await expect(sensitivity).toHaveValue('0.25');
  await page.keyboard.press('Tab');
  const yaw = (await state(page)).yaw;
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(520, 300, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).yaw - yaw).toBeCloseTo(120 * cameraConfig.sensitivity * 0.25, 4);
});

test('plays one sound per UI interaction and keeps only direct game shortcuts', async ({ page }) => {
  await trackEffects(page);
  await denyPointerLock(page);
  await page.goto(url);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expectEffect(page, 'ui');
  await clickWithFeedback(page, 'Resume');
  await begin(page);
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  const pouch = page.getByRole('button', { name: '4 · Flower pouch' });
  await expectEffect(page, 'ui');
  await page.evaluate(() => { window.playedEffects = []; });
  await pouch.hover();
  await expect(page.locator('.gear-slot .hint, .gear-slot[title]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.playedEffects.map(e => e.offset))).toContain(foleyClips.hint![0][0]);
  await pouch.click();
  await expect(pouch).toHaveAttribute('aria-pressed', 'true');
  expect((await state(page)).grounded).toBe(true);
  const firstSlot = page.getByRole('button', { name: '1 · Empty' });
  await page.keyboard.press('1');
  await expect(firstSlot).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('dialog', { name: 'Taking a breather' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#view')).toBeFocused();
  await page.keyboard.press('4');
  await expect(pouch).toHaveAttribute('aria-pressed', 'true');

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  const menu = page.getByRole('dialog', { name: 'Taking a breather' });
  const music = menu.getByLabel('Music', { exact: true });
  const newGame = menu.getByRole('button', { name: 'New game' });
  await expect(menu).toBeVisible();
  await expect(page.locator('#hud')).toHaveAttribute('inert', '');
  await music.focus();
  await page.keyboard.press('Space');
  await expect(music).toBeChecked();
  await page.evaluate(() => { window.playedEffects = []; });
  await music.locator('..').click({ position: { x: 8, y: 12 } });
  await expect(music).not.toBeChecked();
  expect(await page.evaluate(offset => window.playedEffects.filter(e => e.bank === 'foley' && e.offset === offset).length,
    foleyClips.ui![0][0])).toBe(1);
  const effects = menu.getByLabel('Sound effects', { exact: true });
  await effects.uncheck();
  await page.evaluate(() => { window.playedEffects = []; });
  await effects.check();
  expect(await page.evaluate(() => window.playedEffects.map(e => e.offset))).toEqual([foleyClips.ui![0][0]]);
  const volume = menu.getByLabel('Music volume');
  const before = await volume.inputValue();
  await page.keyboard.press('ArrowRight');
  expect(await volume.inputValue()).toBe(before);
  await volume.click({ position: { x: 9, y: 7 } });
  await expect(menu.locator('.volume-field span').first()).toHaveText(Math.round(Number(await volume.inputValue()) * 100) + '%');
  await menu.getByRole('radio', { name: 'Low' }).check();
  await newGame.click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toBeVisible();
  const cancel = confirmation.getByRole('button', { name: 'Cancel' });
  const reset = confirmation.getByRole('button', { name: 'New game' });
  await expect(cancel).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(reset).not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(menu).toBeHidden();
  await expect(page.locator('#view')).toBeFocused();
});

test('continues inside Hush Cave when a migrated save already has all five flowers', async ({ page }) => {
  await trackMusic(page);
  await page.route('**/audio/cave-theme.mp3', route => route.abort('failed'), { times: 1 });
  const progress = { ...fresh(), completed: quests.map(quest => quest.id), checkpoint: mountainEntry.id,
    collected: flowers.map(flower => flower.id), rewards: ['shield', 'frog'] };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY, save: JSON.stringify({ version: 5, progress, settings: { ...defaultSettings, quality: 'low' } }),
  });
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  await expect(page.locator('#objective')).toContainText('Find the side passage');
  const resumed = await state(page);
  expect(resumed.cave).toBe(true);
  expect(resumed.progress.expedition).toBe('trapped');
  expect(resumed.progress.checkpoint).toBe('cave-entry');
  expect(resumed.progress.inventory.pink).toBe(5);
  await expectTheme(page, 'cave');
});

test('shows a retry screen when WebGL throws during the first rendered frame', async ({ page }) => {
  await page.addInitScript(() => {
    WebGL2RenderingContext.prototype.drawElements = () => { throw new Error('first frame draw failed'); };
  });
  await page.goto(url);
  await expect(page.locator('.boot-error')).toBeVisible();
  await expect(page.locator('.boot-error button')).toBeEnabled();
  await expect(page.locator('#boot')).toHaveCount(0);
});

test('resumes simulation after Chromium restores a lost WebGL context', async ({ page }) => {
  await denyPointerLock(page);
  await page.goto(url);
  await begin(page);
  const menu = page.getByRole('dialog', { name: 'Taking a breather' });
  await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
    const extension = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    await new Promise<void>(resolve => {
      canvas.addEventListener('webglcontextlost', () => setTimeout(resolve, 0), { once: true });
      extension.loseContext();
    });
    await new Promise<void>(resolve => {
      canvas.addEventListener('webglcontextrestored', () => resolve(), { once: true });
      extension.restoreContext();
    });
  });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Resume' }).click();
  const before = (await state(page)).z;
  await page.keyboard.down('w');
  try { await expect.poll(async () => (await state(page)).z).toBeLessThan(before - 0.3); }
  finally { await page.keyboard.up('w'); }
});

test('serves valid local assets after malformed paths and decodes every audio-bank clip', async ({ page, request }) => {
  expect((await request.get('/arcade/floral-meow/%ZZ')).status()).toBe(400);
  expect((await request.get('/arcade/floral-meow/..%2f..%2fpackage.json')).status()).toBe(404);
  expect((await request.get('/arcade/floral-meow/audio/sword-swing.mp3')).status()).toBe(404);
  await page.goto(url);
  for (const [bank, index] of [['effects', soundClips], ['foley', foleyClips]] as const) {
    const duration = await page.evaluate(async bank => {
      const response = await fetch('./audio/' + bank + '.mp3');
      const context = new OfflineAudioContext(1, 1, 48_000);
      return (await context.decodeAudioData(await response.arrayBuffer())).duration;
    }, bank);
    let previousEnd = 0;
    const { shield, caveBite, bouquet, catchFish, ...unique } = foleyClips;
    if (bank === 'foley') {
      expect(shield).toEqual(index.snap);
      expect(caveBite).toEqual(index.bite);
      expect(bouquet).toEqual(foleyClips.quest);
      expect(catchFish).toEqual(foleyClips.reward);
    }
    for (const [start, length] of Object.values(bank === 'foley' ? unique : index).flat()) {
      expect(start).toBeGreaterThanOrEqual(previousEnd);
      expect(length).toBeGreaterThan(0);
      previousEnd = start + length;
    }
    expect(duration).toBeGreaterThanOrEqual(previousEnd);
  }
});

test('recovers from corrupt saves and only jumps once when Space is held', async ({ page }) => {
  await trackEffects(page);
  await denyPointerLock(page);
  await page.addInitScript(key => localStorage.setItem(key, '{damaged'), SAVE_KEY);
  await page.goto(url);
  await begin(page);
  await expectEffect(page, 'ui');
  await expect(page.locator('#objective')).toHaveText('Meet Finch');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.evaluate(() => { window.playedEffects = []; });
  await page.keyboard.down('Space');
  await expect.poll(async () => (await state(page)).state).toBe('jumping');
  await expect.poll(async () => (await state(page)).grounded).toBe(true);
  await page.keyboard.down('Space');
  await page.waitForTimeout(200);
  expect((await state(page)).state).toBe('idle');
  await page.keyboard.up('Space');
  const played = await page.evaluate(() => window.playedEffects);
  const [takeoff, landing] = foleyClips.turf!;
  expect(played).toEqual([takeoff, foleyClips.jump![0], landing].map(([offset]) => ({ bank: 'foley', offset })));
});
