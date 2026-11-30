import { expect, it } from 'vitest';
import { caveCreatures, caveEntry, caveMouth } from '../../src/content/cave';
import { equipment, rewardGroups } from '../../src/content/equipment';
import { fish, rarityName } from '../../src/content/fish';
import { checkpoints, flowers, npcs, quests, summitQuest, worldBounds, zones } from '../../src/content/world';

it('keeps stable IDs unique and each quest reachable with the required flowers', () => {
  for (const entries of [quests, zones, npcs, flowers, checkpoints, zones.flatMap(zone => zone.obstacles), fish]) {
    expect(new Set(entries.map(entry => entry.id)).size).toBe(entries.length);
  }
  const preceding = new Set<string>();
  for (const quest of quests) {
    expect(npcs.some(npc => npc.id === quest.giver)).toBe(true);
    expect(npcs.some(npc => npc.id === quest.receiver)).toBe(true);
    if (quest.requires) expect(preceding.has(quest.requires)).toBe(true);
    preceding.add(quest.id);
    const specimens = flowers.filter(flower => flower.quest === quest.id);
    expect(specimens).toHaveLength(quest.count);
    expect(specimens.every(flower => flower.kind === quest.item)).toBe(true);
  }
  expect(flowers.every(flower => preceding.has(flower.quest))).toBe(true);
});

it('defines valid reward choices, fish rarities and authored coordinates', () => {
  const rewardQuests = rewardGroups.map(group => group.quest);
  expect(new Set(rewardQuests).size).toBe(rewardGroups.length);
  for (const { quest, items } of rewardGroups) {
    expect(quests.some(entry => entry.id === quest && entry !== summitQuest)).toBe(true);
    expect(new Set(items).size).toBe(items.length);
    expect(items.every(item => Object.hasOwn(equipment, item))).toBe(true);
  }
  for (const rarity of Object.keys(rarityName)) expect(fish.some(entry => entry.rarity === rarity)).toBe(true);
  expect(fish.every(entry => Object.hasOwn(rarityName, entry.rarity))).toBe(true);
  const [left, right, north, south] = worldBounds;
  for (const zone of zones) {
    const [x0, x1, z0, z1] = zone.bounds;
    expect(x0 >= left && x0 < x1 && x1 <= right && z0 >= north && z0 < z1 && z1 <= south).toBe(true);
    for (const { at: [x, z] } of [...zone.npcs, ...zone.flowers, ...zone.checkpoints, ...zone.obstacles]) {
      expect(x >= left && x <= right && z >= north && z <= south, `${zone.id} at ${x},${z}`).toBe(true);
    }
  }
  expect(caveMouth.at[0]).toBeLessThan(right);
  expect(caveEntry.at[0]).toBeGreaterThan(right);
  expect(caveCreatures.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z))).toBe(true);
});
