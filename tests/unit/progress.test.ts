import { describe, expect, it, vi } from 'vitest';
import { flowers, glade, gladeEntry, mountain, quests, river, summitRest } from '../../src/content/world';
import { decodeSave, defaultSettings, fresh, QuestLog, readSave, SAVE_VERSION, writeSave } from '../../src/systems/Progress';

describe('collect and deliver', () => {
  const [yellow, blue, pink] = quests;

  it('starts the available Hazel quest from the first summit flower and saves the pickup', () => {
    const first = mountain.flowers[0];
    const locked = new QuestLog(fresh());
    expect(locked.gather(first.id)).toBe(false);
    const progress = { ...fresh(), checkpoint: summitRest.id, completed: [yellow.id, blue.id],
      collected: [...river.flowers, ...glade.flowers].map(flower => flower.id) };
    const log = new QuestLog(progress);
    expect(log.state(pink)).toBe('available');
    expect(log.canGather(first)).toBe(true);
    expect(log.gather(first.id)).toBe(true);
    expect(log.state(pink)).toBe('active');
    expect(log.gather(first.id)).toBe(false);
    const saved = decodeSave(JSON.stringify({ version: SAVE_VERSION, progress })).progress;
    expect(saved).toEqual(progress);
    expect(saved.inventory.pink).toBe(1);
    expect(saved.checkpoint).toBe(summitRest.id);
  });

  it('starts at Finch and unlocks Pip after the river delivery', () => {
    const log = new QuestLog(fresh());
    expect(log.current?.id).toBe(yellow.id);
    expect(log.unlock('story-complete')).toBe(false);
    expect(log.accept(blue, 'pip')).toBe(false);
    expect(log.accept(pink, 'hazel')).toBe(false);
    expect(log.gather(flowers[0].id)).toBe(false);
    for (const quest of quests) {
      expect(log.accept(quest, 'other-npc')).toBe(false);
      expect(log.accept(quest, quest.giver)).toBe(true);
      expect(log.deliver(quest, quest.receiver)).toBe(false);
      for (const flower of flowers.filter(flower => flower.kind === quest.item)) {
        expect(log.gather(flower.id)).toBe(true);
        expect(log.gather(flower.id)).toBe(false);
      }
      expect(log.state(quest)).toBe('ready');
      expect(log.deliver(quest, 'other-npc')).toBe(false);
      if (quest === pink) {
        expect(log.canDeliver(quest, 'hazel')).toBe(false);
        expect(log.deliver(quest, 'hazel')).toBe(false);
        expect(log.enterCave()).toBe(true);
        expect(log.canDeliver(quest, 'hazel')).toBe(false);
        expect(log.deliver(quest, 'hazel')).toBe(false);
        expect(log.escapeCave()).toBe(true);
        expect(log.canDeliver(quest, 'hazel')).toBe(true);
      }
      expect(log.deliver(quest, quest.receiver)).toBe(true);
      expect(log.deliver(quest, quest.receiver)).toBe(false);
      expect(log.inventory.count(quest.item)).toBe(0);
    }
    expect(log.current).toBeUndefined();
    expect(log.pendingReward).toBe(0);
    expect(log.chooseReward('frog')).toBe(false);
    expect(log.chooseReward('shield')).toBe(true);
    expect(log.pendingReward).toBe(1);
    expect(log.chooseReward('sword')).toBe(false);
    expect(log.chooseReward('frog')).toBe(true);
    expect(log.chooseReward('pogo')).toBe(false);
    expect(log.pendingReward).toBe(-1);
    expect(log.progress.rewards).toEqual(['shield', 'frog']);
    expect(log.hasRod).toBe(false);
    expect(log.claimFishingKit()).toBe(false);
    expect(log.chooseAccessory('bow')).toBe(true);
    expect(log.hasRod).toBe(false);
    const pendingKit = decodeSave(JSON.stringify({ version: SAVE_VERSION, progress: log.progress })).progress;
    expect(pendingKit.accessory).toBe('bow');
    expect(new QuestLog(pendingKit).hasRod).toBe(false);
    expect(log.unlock('story-complete')).toBe(false);
    expect(log.claimFishingKit()).toBe(true);
    expect(log.claimFishingKit()).toBe(false);
    expect(log.unlock('story-complete')).toBe(true);
    expect(log.unlock('story-complete')).toBe(false);
    expect(log.recordFish('willow-roach')).toBe(true);
    expect(log.recordFish('moon-koi')).toBe(true);
    expect(log.recordFish('willow-roach')).toBe(false);
    expect(log.progress.fish).toEqual([{ id: 'willow-roach', count: 2 }, { id: 'moon-koi', count: 1 }]);
    const oldJournal = decodeSave(JSON.stringify({ version: 6, progress: {
      ...log.progress, fish: ['moon-koi', 'willow-roach'],
    } })).progress;
    expect(oldJournal.kitClaimed).toBe(true);
    expect(oldJournal.fish).toEqual([{ id: 'moon-koi', count: 1 }, { id: 'willow-roach', count: 1 }]);
    expect(oldJournal.achievements).toEqual(['summit', 'first-fish', 'legendary-fish']);
    expect(decodeSave(JSON.stringify({ version: SAVE_VERSION, progress: log.progress })).progress).toEqual(log.progress);
    const oldProgress = { ...log.progress, completed: [yellow.id, blue.id],
      collected: log.progress.collected.filter(id => !id.startsWith('pink-')),
      inventory: { blue: 0, yellow: 0 } };
    const upgraded = decodeSave(JSON.stringify({ version: 4, progress: oldProgress })).progress;
    expect(upgraded.rewards).toEqual(['shield', 'frog']);
    expect(upgraded.inventory.pink).toBe(0);
    expect(new QuestLog(upgraded).current?.id).toBe(pink.id);
    const legacy = decodeSave(JSON.stringify({ version: 3, progress: oldProgress })).progress;
    expect(legacy).toEqual({ ...upgraded, rewards: [null, null] });
    expect(new QuestLog(legacy).pendingReward).toBe(0);
  });

  it('saves achievements once and keeps failed first attempts across reloads', () => {
    const log = new QuestLog(fresh());
    expect(log.accept(yellow, 'finch')).toBe(true);
    expect(log.failRun('clean-river')).toBe(true);
    expect(log.failRun('clean-river')).toBe(false);
    expect(log.unlock('clean-river')).toBe(false);
    expect(log.unlock('clean-cave')).toBe(true);
    expect(log.unlock('clean-cave')).toBe(false);
    expect(log.failRun('clean-cave')).toBe(false);
    const reloaded = new QuestLog(decodeSave(JSON.stringify({ version: SAVE_VERSION, progress: log.progress })).progress);
    expect(reloaded.progress.achievements).toEqual(['clean-cave']);
    expect(reloaded.progress.failedRuns).toEqual(['clean-river']);
    expect(reloaded.unlock('clean-river')).toBe(false);
    expect(reloaded.unlock('clean-cave')).toBe(false);
    const old = decodeSave(JSON.stringify({ version: 7, progress: log.progress })).progress;
    expect(old.active).toBe(yellow.id);
    expect(old.failedRuns).toEqual(['clean-river']);
  });

  it('drops unfinished glade specimens only, allowing each one to be picked again', () => {
    const log = new QuestLog(fresh());
    log.accept(yellow, 'finch');
    for (const flower of river.flowers) log.gather(flower.id);
    log.deliver(yellow, 'finch');
    log.accept(blue, 'pip');
    for (const flower of glade.flowers) log.gather(flower.id);
    expect(glade.flowers).toHaveLength(10);
    expect(log.dropFrom(glade.flowers)).toBe(10);
    expect(log.progress.active).toBe(blue.id);
    expect(log.progress.collected).toEqual(river.flowers.map(flower => flower.id));
    expect(log.inventory.count('blue')).toBe(0);
    expect(log.state(blue)).toBe('active');
    for (const flower of glade.flowers) expect(log.gather(flower.id)).toBe(true);
    log.deliver(blue, 'pip');
    expect(log.dropFrom(glade.flowers)).toBe(0);
  });

  it('round trips the new route, preserving settings if saved progress is damaged', () => {
    const log = new QuestLog(fresh());
    log.accept(yellow, 'finch');
    for (const flower of river.flowers) log.gather(flower.id);
    log.deliver(yellow, 'finch');
    log.accept(blue, 'pip');
    log.gather(glade.flowers[0].id);
    log.progress.checkpoint = gladeEntry.id;
    const settings = { ...defaultSettings, music: false };
    const save = { version: SAVE_VERSION, progress: log.progress, settings };
    expect(decodeSave(JSON.stringify(save))).toEqual({ progress: log.progress, settings, hasSave: true });
    log.progress.inventory.blue = 0;
    expect(decodeSave(JSON.stringify(save))).toEqual({ progress: fresh(), settings, hasSave: false });
    expect(decodeSave('{').progress).toEqual(fresh());
    expect(decodeSave(JSON.stringify({ ...save, version: SAVE_VERSION + 1 })).progress).toEqual(fresh());
  });

  it('reopens a completed five-flower save with five of the ten required flowers', () => {
    const picked = [...river.flowers, ...glade.flowers.slice(0, 5)].map(flower => flower.id);
    const old = { version: 2, settings: { music: false }, progress: {
      active: null, completed: ['yellow-flowers', 'blue-flowers'], collected: picked,
      inventory: { blue: 0, yellow: 0 }, checkpoint: gladeEntry.id,
    } };
    const { progress, settings } = decodeSave(JSON.stringify(old));
    expect(settings.music).toBe(false);
    expect(progress).toEqual({
      ...fresh(), ...old.progress, active: blue.id, completed: [yellow.id], inventory: { blue: 5, yellow: 0, pink: 0 }, rewards: [null, null],
      failedRuns: ['clean-glade'],
    });
    expect(new QuestLog(progress).state(blue)).toBe('active');
  });

  it('resumes in Hush Cave when a save has all five flowers and the summit had not collapsed', () => {
    const progress = { ...fresh(), completed: quests.map(quest => quest.id),
      collected: flowers.map(flower => flower.id), rewards: ['shield', 'frog'], checkpoint: 'mountain-entry' };
    const sealed = { ...progress, active: pink.id, completed: [yellow.id, blue.id],
      inventory: { ...progress.inventory, pink: pink.count } };
    for (const [version, saved] of [[5, progress], [SAVE_VERSION, sealed]] as const) {
      const migrated = decodeSave(JSON.stringify({ version, progress: saved })).progress;
      expect(migrated.expedition).toBe('trapped');
      expect(migrated.checkpoint).toBe('cave-entry');
      expect(migrated.inventory.pink).toBe(pink.count);
      expect(migrated.collected).toEqual(progress.collected);
      expect(migrated.failedRuns).not.toContain('clean-cave');
      const log = new QuestLog(migrated);
      expect(log.canDeliver(pink, 'hazel')).toBe(false);
      expect(log.escapeCave()).toBe(true);
      expect(log.canDeliver(pink, 'hazel')).toBe(true);
    }
  });

  it('migrates existing river progress without awarding the redesigned glade quest', () => {
    const old = {
      version: 1, settings: { music: false },
      progress: { active: 'yellow-flowers', completed: ['blue-flowers'],
        collected: [...glade.flowers.slice(0, 5).map(flower => flower.id), river.flowers[0].id],
        inventory: { blue: 0, yellow: 1 }, checkpoint: 'far-bank' },
    };
    const { progress, settings } = decodeSave(JSON.stringify(old));
    expect(settings.music).toBe(false);
    expect(progress).toEqual({
      ...fresh(), active: 'yellow-flowers', completed: [], collected: [river.flowers[0].id],
      inventory: { blue: 0, yellow: 1, pink: 0 }, checkpoint: 'far-bank', rewards: [null, null],
      failedRuns: ['clean-river'],
    });
  });
});

describe('save format compatibility', () => {
  it.each([3, 4])('loads version %i with a blue quest underway and preserves the original reward rules', version => {
    const progress = {
      active: 'blue-flowers', completed: ['yellow-flowers'], checkpoint: gladeEntry.id,
      collected: [...river.flowers, glade.flowers[0]].map(flower => flower.id), inventory: { yellow: 0, blue: 1 },
      ...(version === 4 ? { rewards: ['sword', null] } : {}),
    };
    const loaded = decodeSave(JSON.stringify({ version, progress })).progress;
    expect(loaded).toMatchObject({ ...progress, inventory: { yellow: 0, blue: 1, pink: 0 },
      rewards: [version === 4 ? 'sword' : null, null], failedRuns: ['clean-glade'] });
  });

  it.each([6, 7])('loads version %i while keeping the first-catch order and supported counts', version => {
    const counts = [{ id: 'moon-koi', count: 3 }, { id: 'willow-roach', count: 5 }];
    const progress = {
      active: null, completed: quests.map(quest => quest.id), checkpoint: 'cedar-mouth',
      collected: flowers.map(flower => flower.id), inventory: { yellow: 0, blue: 0, pink: 0 },
      rewards: ['shield', 'pogo'], expedition: 'escaped', accessory: 'shades',
      ...(version === 6 ? { fish: counts.map(caught => caught.id) } : { fish: counts, kitClaimed: true }),
    };
    const loaded = decodeSave(JSON.stringify({ version, progress })).progress;
    expect(loaded).toMatchObject({ ...progress, kitClaimed: true,
      fish: version === 6 ? counts.map(caught => ({ ...caught, count: 1 })) : counts,
      achievements: ['summit', 'first-fish', 'legendary-fish'] });
  });

  it('keeps achievements earned before a quest is delivered or the cave is opened', () => {
    const progress = { ...fresh(), active: 'yellow-flowers', achievements: ['clean-river', 'summit'] };
    expect(decodeSave(JSON.stringify({ version: SAVE_VERSION, progress })).progress).toEqual(progress);
  });

  it('defaults to high graphics unless a valid quality is saved', () => {
    const loadQuality = (quality?: string) =>
      decodeSave(JSON.stringify({ version: SAVE_VERSION, settings: { quality } })).settings.quality;
    expect(decodeSave(null).settings.quality).toBe('high');
    expect(loadQuality()).toBe('high');
    expect(loadQuality('invalid')).toBe('high');
    expect(loadQuality('medium')).toBe('medium');
    expect(loadQuality('low')).toBe('low');
  });

  it('keeps the original mouse speed for existing saves and bounds the new multiplier', () => {
    const load = (version: number, sensitivity?: unknown) =>
      decodeSave(JSON.stringify({ version, settings: { sensitivity } })).settings.sensitivity;
    for (let version = 1; version <= SAVE_VERSION; version++) expect(load(version)).toBe(1);
    expect(load(SAVE_VERSION, 'fast')).toBe(1);
    expect(load(SAVE_VERSION, 1.65)).toBe(1.65);
    expect(load(SAVE_VERSION, 0)).toBe(0.25);
    expect(load(SAVE_VERSION, 3)).toBe(2);
  });

  it('clamps saved volume and tolerates read and write failures from LocalStorage', () => {
    const save = decodeSave(JSON.stringify({ version: SAVE_VERSION, settings: { volume: -1, fxVolume: 4 } }));
    expect(save.settings).toMatchObject({ volume: 0, fxVolume: 1 });
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('Storage unavailable'); },
      setItem: () => { throw new Error('Storage full'); },
    });
    try {
      expect(readSave()).toEqual({ progress: fresh(), settings: defaultSettings, hasSave: false });
      expect(() => writeSave(save.progress, save.settings)).not.toThrow();
    } finally { vi.unstubAllGlobals(); }
  });
});
