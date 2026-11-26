import { describe, expect, it } from 'vitest';
import { flowers, quests } from '../../src/content/world';
import { decodeSave, defaultSettings, fresh, QuestLog } from '../../src/systems/Progress';

describe('collect and deliver', () => {
  const [blue, yellow] = quests;
  it('keeps rewards and collections single-use and respects prerequisites', () => {
    const log = new QuestLog(fresh());
    expect(log.state(yellow)).toBe('locked');
    expect(log.accept(yellow, yellow.giver)).toBe(false);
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
      expect(log.deliver(quest, quest.receiver)).toBe(true);
      expect(log.deliver(quest, quest.receiver)).toBe(false);
      expect(log.inventory.count(quest.item)).toBe(0);
      expect(log.state(quest)).toBe('completed');
    }
    expect(log.progress.gates).toEqual(['willow-gate']);
    expect(log.progress.zones).toEqual(['meadow', 'river']);
    expect(log.current).toBeUndefined();
  });

  it('revalidates unlocked progression and preserves settings after damaged progress', () => {
    const log = new QuestLog(fresh());
    log.accept(blue, 'pip');
    for (const flower of flowers.filter(flower => flower.kind === 'blue')) log.gather(flower.id);
    log.deliver(blue, 'pip');
    log.accept(yellow, 'finch');
    log.gather('yellow-bank');
    log.progress.checkpoint = 'far-bank';
    const settings = { ...defaultSettings, music: false };
    const save = { version: 1, progress: log.progress, settings };
    expect(decodeSave(JSON.stringify(save))).toEqual({ progress: log.progress, settings });
    log.progress.inventory.yellow = 0;
    expect(decodeSave(JSON.stringify(save))).toEqual({ progress: fresh(), settings });
    expect(decodeSave('{').progress).toEqual(fresh());
    expect(decodeSave(JSON.stringify({ ...save, version: 2 })).progress).toEqual(fresh());
    expect(log.inventory.remove('blue', -3)).toBe(false);
  });
});
