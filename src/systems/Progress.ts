import { flowers, checkpoints, start, quests, summitQuest } from '../content/world';
import { caveEntry, caveMouth } from '../content/cave';
import { fish } from '../content/fish';
import { achievements, cleanRuns } from '../content/achievements';
import type { Achievement, CleanRun } from '../content/achievements';
import type { FishCatch, FishId } from '../content/fish';
import { accessoryChoices, rewardGroups } from '../content/equipment';
import type { Accessory, Equipment, Rewards } from '../content/equipment';
import type { Flower, FlowerKind, Quest } from '../content/types';
import { mouseSensitivity, profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';

export interface Settings {
  music: boolean; volume: number; effects: boolean; fxVolume: number; quality: Quality; sensitivity: number;
}
export interface Progress {
  active: string | null; completed: string[]; collected: string[];
  inventory: Record<FlowerKind, number>; checkpoint: string; rewards: Rewards;
  expedition: 'sealed' | 'trapped' | 'escaped'; accessory: Accessory | null; kitClaimed: boolean; fish: FishCatch[];
  achievements: Achievement[]; failedRuns: CleanRun[];
}
export const defaultSettings: Settings = { music: true, volume: 0.5, effects: true, fxVolume: 0.5, quality: 'high', sensitivity: 1 };
export const fresh = (): Progress => ({
  active: null, completed: [], collected: [], inventory: { blue: 0, yellow: 0, pink: 0 }, checkpoint: start.id, rewards: [null, null], expedition: 'sealed', accessory: null, kitClaimed: false, fish: [],
  achievements: [], failedRuns: [],
});
type QuestState = 'locked' | 'available' | 'active' | 'ready' | 'completed';

export class Inventory {
  constructor(private readonly quantities: Progress['inventory']) {}
  count(kind: FlowerKind) { return this.quantities[kind]; }
  get flowers() {
    const kind = (['yellow', 'blue', 'pink'] as const).find(color => this.quantities[color] > 0);
    if (kind) return { kind, count: this.quantities[kind] };
  }
  add(kind: FlowerKind) { this.quantities[kind] += 1; }
  remove(kind: FlowerKind, count: number) {
    if (!Number.isSafeInteger(count) || count <= 0 || this.count(kind) < count) return false;
    this.quantities[kind] -= count;
    return true;
  }
}

export class QuestLog {
  readonly inventory: Inventory;
  constructor(readonly progress: Progress) { this.inventory = new Inventory(progress.inventory); }
  state(quest: Quest): QuestState {
    if (this.progress.completed.includes(quest.id)) return 'completed';
    if (this.progress.active === quest.id) return this.inventory.count(quest.item) >= quest.count ? 'ready' : 'active';
    return quest.requires && !this.progress.completed.includes(quest.requires) ? 'locked' : 'available';
  }
  get current() { return quests.find(quest => this.state(quest) === 'active' || this.state(quest) === 'ready')
    ?? quests.find(quest => this.state(quest) === 'available'); }
  get hazelComplete() { return this.progress.completed.includes(summitQuest.id); }
  get hasRod() { return this.progress.kitClaimed; }
  get storyComplete() {
    return this.hasRod && this.pendingReward < 0 && quests.every(quest => this.state(quest) === 'completed');
  }
  unlock(achievement: Achievement) {
    if (achievement === 'story-complete' && !this.storyComplete) return false;
    if (this.progress.achievements.includes(achievement) || this.progress.failedRuns.some(run => run === achievement)) return false;
    this.progress.achievements.push(achievement);
    return true;
  }
  failRun(run: CleanRun) {
    if (this.progress.failedRuns.includes(run) || this.progress.achievements.includes(run)) return false;
    this.progress.failedRuns.push(run);
    return true;
  }
  chooseAccessory(item: Accessory) {
    if (!this.hazelComplete || this.progress.accessory || !accessoryChoices.includes(item)) return false;
    this.progress.accessory = item;
    return true;
  }
  claimFishingKit() {
    if (!this.hazelComplete || !this.progress.accessory || this.hasRod) return false;
    this.progress.kitClaimed = true;
    return true;
  }
  get readyToCollapse() {
    return this.progress.expedition === 'sealed' && this.state(summitQuest) === 'ready';
  }
  enterCave() {
    if (!this.readyToCollapse) return false;
    this.progress.expedition = 'trapped';
    this.progress.checkpoint = caveEntry.id;
    return true;
  }
  escapeCave() {
    if (this.progress.expedition !== 'trapped') return false;
    this.progress.expedition = 'escaped';
    this.progress.checkpoint = caveMouth.id;
    return true;
  }
  recordFish(id: FishId) {
    if (!this.hasRod) return false;
    const previous = this.progress.fish.find(entry => entry.id === id);
    if (previous) {
      previous.count = Math.min(Number.MAX_SAFE_INTEGER, previous.count + 1);
      return false;
    }
    this.progress.fish.push({ id, count: 1 });
    return true;
  }
  get pendingReward() {
    return rewardGroups.findIndex((group, index) =>
      this.progress.completed.includes(group.quest) && this.progress.rewards[index] === null);
  }
  chooseReward(item: Equipment) {
    const index = this.pendingReward;
    const choice = rewardGroups[index]?.items.find(option => option === item);
    if (!choice) return false;
    this.progress.rewards[index] = choice;
    return true;
  }
  accept(quest: Quest, npc: string) {
    if (quest.giver !== npc || this.progress.active || this.state(quest) !== 'available') return false;
    this.progress.active = quest.id;
    return true;
  }
  canGather(flower: Flower) {
    if (this.progress.collected.includes(flower.id)) return false;
    const quest = quests.find(entry => entry.id === flower.quest);
    if (!quest || quest.item !== flower.kind) return false;
    const state = this.state(quest);
    return state === 'active' || quest === summitQuest && state === 'available' && this.progress.active === null;
  }
  gather(id: string) {
    const flower = flowers.find(entry => entry.id === id);
    if (!flower || !this.canGather(flower)) return false;
    if (this.progress.active === null && !this.accept(summitQuest, summitQuest.giver)) return false;
    this.progress.collected.push(id);
    this.inventory.add(flower.kind);
    return true;
  }
  dropFrom(placed: readonly Flower[]) {
    let lost = 0;
    for (const flower of placed) {
      if (flower.quest !== this.progress.active) continue;
      const index = this.progress.collected.indexOf(flower.id);
      if (index < 0 || !this.inventory.remove(flower.kind, 1)) continue;
      this.progress.collected.splice(index, 1);
      lost++;
    }
    return lost;
  }
  canDeliver(quest: Quest, npc: string) {
    return quest.receiver === npc && this.state(quest) === 'ready'
      && (quest.id !== summitQuest.id || this.progress.expedition === 'escaped');
  }
  deliver(quest: Quest, npc: string) {
    if (!this.canDeliver(quest, npc) || !this.inventory.remove(quest.item, quest.count)) return false;
    this.progress.active = null;
    this.progress.completed.push(quest.id);
    return true;
  }
}

export const SAVE_KEY = 'floral-meow.save';
export const SAVE_VERSION = 8;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const records = (value: unknown): value is string[] => Array.isArray(value)
  && value.every(entry => typeof entry === 'string') && new Set(value).size === value.length;
const bounded = (value: unknown, fallback: number, min = 0, max = 1) => typeof value === 'number' && Number.isFinite(value)
  ? Math.max(min, Math.min(max, value)) : fallback;

function validateProgress(value: unknown, version = 3): Progress | undefined {
  if (!object(value) || !records(value.completed) || !records(value.collected) || !object(value.inventory)
    || typeof value.checkpoint !== 'string') return undefined;
  const candidate = fresh();
  if (version >= 6) {
    const { expedition, accessory, fish: caught, kitClaimed } = value;
    if (expedition !== 'sealed' && expedition !== 'trapped' && expedition !== 'escaped') return undefined;
    if (accessory !== null && !accessoryChoices.some(item => item === accessory)) return undefined;
    candidate.expedition = expedition;
    candidate.accessory = accessory as Accessory | null;
    if (version === 6) {
      if (!records(caught) || caught.some(id => !fish.some(entry => entry.id === id))) return undefined;
      candidate.fish = caught.map(id => ({ id: id as FishId, count: 1 }));
      candidate.kitClaimed = value.completed.includes(summitQuest.id) && candidate.accessory !== null;
    } else {
      if (!Array.isArray(caught) || typeof kitClaimed !== 'boolean') return undefined;
      const seen = new Set<FishId>();
      for (const record of caught) {
        if (!object(record)) return undefined;
        const entry = fish.find(fish => fish.id === record.id);
        const count = record.count;
        if (!entry || seen.has(entry.id) || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) return undefined;
        seen.add(entry.id);
        candidate.fish.push({ id: entry.id, count });
      }
      candidate.kitClaimed = kitClaimed;
    }
  }
  const log = new QuestLog(candidate);
  const collected = value.collected, completed = value.completed;
  if (collected.some(id => !flowers.some(flower => flower.id === id))) return undefined;
  for (const quest of quests) {
    const picked = flowers.filter(flower => flower.quest === quest.id && collected.includes(flower.id));
    const complete = completed.includes(quest.id);
    if (!complete && value.active !== quest.id) {
      if (picked.length) return undefined;
      continue;
    }
    if (!log.accept(quest, quest.giver)) return undefined;
    for (const flower of picked) if (!log.gather(flower.id)) return undefined;
    if (complete && !log.deliver(quest, quest.receiver)) return undefined;
  }
  if (value.active !== candidate.active || completed.length !== candidate.completed.length
    || !candidate.completed.every(id => completed.includes(id))
    || value.inventory.blue !== candidate.inventory.blue || value.inventory.yellow !== candidate.inventory.yellow
    || (version >= 5 ? value.inventory.pink !== candidate.inventory.pink
      : candidate.inventory.pink !== 0 || candidate.completed.includes(summitQuest.id) || candidate.active === summitQuest.id)) return undefined;
  if (checkpoints.some(entry => entry.id === value.checkpoint)) candidate.checkpoint = value.checkpoint;
  if (candidate.expedition === 'trapped') candidate.checkpoint = caveEntry.id;
  else if (candidate.checkpoint === caveEntry.id || (candidate.checkpoint === caveMouth.id && candidate.expedition === 'sealed')) {
    candidate.checkpoint = start.id;
  }
  if (candidate.expedition !== 'sealed' && !log.hazelComplete
    && (candidate.active !== summitQuest.id || candidate.inventory[summitQuest.item] !== summitQuest.count)) return undefined;
  if ((!log.hazelComplete && (candidate.accessory || candidate.kitClaimed))
    || (candidate.kitClaimed && !candidate.accessory) || (!log.hasRod && candidate.fish.length)) return undefined;
  if (version >= 4) {
    if (!Array.isArray(value.rewards) || value.rewards.length !== rewardGroups.length) return undefined;
    for (const [index, group] of rewardGroups.entries()) {
      const item = value.rewards[index];
      if (item === null) continue;
      if (!completed.includes(group.quest) || !group.items.some(option => option === item)) return undefined;
      candidate.rewards[index] = item;
    }
  }
  if (version >= 8) {
    const unlocked = value.achievements, failed = value.failedRuns;
    if (Array.isArray(unlocked)) candidate.achievements = [...new Set(unlocked.filter((id): id is Achievement =>
      typeof id === 'string' && Object.hasOwn(achievements, id)))];
    if (Array.isArray(failed)) candidate.failedRuns = [...new Set(failed.filter((id): id is CleanRun =>
      cleanRuns.includes(id) && !candidate.achievements.includes(id)))];
  }
  return candidate;
}

function migratePreviousRoute(value: unknown) {
  if (!object(value) || !records(value.completed) || !records(value.collected) || !object(value.inventory)) return undefined;
  const completed = value.completed;
  const collected = value.collected;
  // Yellow specimens carry over. The old blue specimens belonged to the original meadow.
  return validateProgress({
    active: value.active === 'yellow-flowers' ? value.active : null,
    completed: completed.includes('yellow-flowers') ? ['yellow-flowers'] : [],
    collected: flowers.filter(flower => flower.kind === 'yellow' && collected.includes(flower.id)).map(flower => flower.id),
    inventory: { blue: 0, yellow: value.inventory.yellow },
    checkpoint: value.checkpoint === 'far-bank' || value.checkpoint === 'near-bank' ? value.checkpoint : start.id,
  });
}

function migrateExpandedGlade(value: unknown) {
  if (!object(value) || !records(value.completed) || !value.completed.includes('blue-flowers')) return validateProgress(value);
  if (value.active !== null || !object(value.inventory) || value.inventory.blue !== 0 || !records(value.collected)) return undefined;
  const previousIds = ['blue-fern', 'blue-garden', 'blue-boulder', 'blue-willow', 'blue-gate'];
  const picked = value.collected;
  if (!previousIds.every(id => picked.includes(id))) return undefined;
  return validateProgress({
    ...value,
    active: 'blue-flowers',
    completed: value.completed.filter(id => id !== 'blue-flowers'),
    inventory: { ...value.inventory, blue: previousIds.length },
  });
}

function migrateSummit(value: unknown) {
  if (!object(value) || !records(value.completed) || !value.completed.includes(summitQuest.id) || !object(value.inventory)) {
    return validateProgress(value, 5);
  }
  if (value.active !== null || value.inventory.pink !== 0) return undefined;
  return validateProgress({
    ...value, active: summitQuest.id, completed: value.completed.filter(id => id !== summitQuest.id),
    inventory: { ...value.inventory, pink: summitQuest.count },
  }, 5);
}

export function decodeSave(raw: string | null) {
  const fallback = { progress: fresh(), settings: { ...defaultSettings }, hasSave: false };
  if (!raw) return fallback;
  try {
    const data: unknown = JSON.parse(raw);
    if (!object(data) || typeof data.version !== 'number' || !Number.isInteger(data.version)
      || data.version < 1 || data.version > SAVE_VERSION) return fallback;
    if (object(data.settings)) {
      const settings = data.settings;
      fallback.settings = {
        music: typeof settings.music === 'boolean' ? settings.music : defaultSettings.music,
        effects: typeof settings.effects === 'boolean' ? settings.effects : defaultSettings.effects,
        volume: bounded(settings.volume, defaultSettings.volume),
        fxVolume: bounded(settings.fxVolume, defaultSettings.fxVolume),
        sensitivity: bounded(settings.sensitivity, defaultSettings.sensitivity, mouseSensitivity.min, mouseSensitivity.max),
        quality: typeof settings.quality === 'string' && Object.hasOwn(profiles, settings.quality)
          ? settings.quality as Quality : defaultSettings.quality,
      };
    }
    const progress = data.version === 1 ? migratePreviousRoute(data.progress)
      : data.version === 2 ? migrateExpandedGlade(data.progress)
        : data.version === 5 ? migrateSummit(data.progress) : validateProgress(data.progress, data.version);
    if (!progress) return fallback;
    fallback.progress = progress;
    fallback.hasSave = true;
    const log = new QuestLog(progress);
    if (data.version < 8) {
      if (progress.expedition !== 'sealed') log.unlock('summit');
      if (progress.fish.length) log.unlock('first-fish');
      if (fish.some(entry => entry.rarity === 'legendary' && progress.fish.some(caught => caught.id === entry.id))) log.unlock('legendary-fish');
      if (progress.active === 'yellow-flowers') log.failRun('clean-river');
      if (progress.active === 'blue-flowers') log.failRun('clean-glade');
      if (progress.expedition === 'trapped') log.failRun('clean-cave');
    }
    // Older builds could save all five flowers before the summit collapsed.
    if (log.enterCave()) log.unlock('summit');
  } catch { /* LocalStorage may contain incomplete JSON. */ }
  return fallback;
}

export function readSave() {
  try { return decodeSave(localStorage.getItem(SAVE_KEY)); } catch { return decodeSave(null); }
}
export function writeSave(progress: Progress | null, settings: Settings) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, progress: progress ?? undefined, settings })); }
  catch { /* Continue playing if storage is unavailable or full. */ }
}
