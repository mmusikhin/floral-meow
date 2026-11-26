import { flowers, checkpoints, meadow, quests, zones } from '../content/world';
import type { FlowerKind, Quest } from '../content/types';
import { profiles } from '../game/GameConfig';
import type { Quality } from '../game/GameConfig';

export interface Settings {
  music: boolean; volume: number; effects: boolean; fxVolume: number; quality: Quality;
}
export interface Progress {
  active: string | null; completed: string[]; collected: string[];
  inventory: Record<FlowerKind, number>; zones: string[]; gates: string[]; checkpoint: string;
}
export const defaultSettings: Settings = { music: true, volume: 0.46, effects: true, fxVolume: 0.55, quality: 'medium' };
export const fresh = (): Progress => ({
  active: null, completed: [], collected: [], inventory: { blue: 0, yellow: 0 },
  zones: [meadow.id], gates: [], checkpoint: meadow.checkpoints[0].id,
});
export type QuestState = 'locked' | 'available' | 'active' | 'ready' | 'completed';

export class Inventory {
  constructor(private readonly quantities: Progress['inventory']) {}
  count(kind: FlowerKind) { return this.quantities[kind]; }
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
  accept(quest: Quest, npc: string) {
    if (quest.giver !== npc || this.progress.active || this.state(quest) !== 'available') return false;
    this.progress.active = quest.id;
    return true;
  }
  canGather(flower: (typeof flowers)[number]) {
    return this.current?.id === flower.quest && this.current.item === flower.kind && this.state(this.current) === 'active'
      && !this.progress.collected.includes(flower.id);
  }
  gather(id: string) {
    const flower = flowers.find(entry => entry.id === id);
    if (!flower || !this.canGather(flower)) return false;
    this.progress.collected.push(id);
    this.inventory.add(flower.kind);
    return true;
  }
  deliver(quest: Quest, npc: string) {
    if (quest.receiver !== npc || this.state(quest) !== 'ready' || !this.inventory.remove(quest.item, quest.count)) return false;
    this.progress.active = null;
    this.progress.completed.push(quest.id);
    if (quest.unlock) {
      if (!this.progress.zones.includes(quest.unlock.zone)) this.progress.zones.push(quest.unlock.zone);
      if (!this.progress.gates.includes(quest.unlock.gate)) this.progress.gates.push(quest.unlock.gate);
    }
    return true;
  }
}

export const SAVE_KEY = 'floral-meow.save';
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const records = (value: unknown): value is string[] => Array.isArray(value)
  && value.every(entry => typeof entry === 'string') && new Set(value).size === value.length;
const bounded = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value)
  ? Math.max(0, Math.min(1, value)) : fallback;

function validateProgress(value: unknown): Progress {
  if (!object(value) || !records(value.completed) || !records(value.collected) || !object(value.inventory)
    || !records(value.zones) || !records(value.gates) || typeof value.checkpoint !== 'string') return fresh();
  const candidate = fresh();
  const log = new QuestLog(candidate);
  const collected = value.collected;
  if (collected.some(id => !flowers.some(flower => flower.id === id))) return fresh();
  for (const quest of quests) {
    const picked = flowers.filter(flower => flower.quest === quest.id && collected.includes(flower.id));
    const complete = value.completed.includes(quest.id);
    if (!complete && value.active !== quest.id) {
      if (picked.length) return fresh();
      continue;
    }
    if (!log.accept(quest, quest.giver)) return fresh();
    for (const flower of picked) if (!log.gather(flower.id)) return fresh();
    if (complete && !log.deliver(quest, quest.receiver)) return fresh();
  }
  const same = (actual: string[], expected: string[]) => actual.length === expected.length && expected.every(id => actual.includes(id));
  if (value.active !== candidate.active || !same(value.completed, candidate.completed)
    || !same(value.zones, candidate.zones) || !same(value.gates, candidate.gates)
    || value.inventory.blue !== candidate.inventory.blue || value.inventory.yellow !== candidate.inventory.yellow) return fresh();
  const checkpoint = checkpoints.find(entry => entry.id === value.checkpoint);
  if (checkpoint && zones.some(zone => candidate.zones.includes(zone.id) && zone.checkpoints.includes(checkpoint))) candidate.checkpoint = checkpoint.id;
  return candidate;
}

export function decodeSave(raw: string | null) {
  const fallback = { progress: fresh(), settings: { ...defaultSettings } };
  if (!raw) return fallback;
  try {
    const data: unknown = JSON.parse(raw);
    if (!object(data) || data.version !== 1) return fallback;
    if (object(data.settings)) {
      const settings = data.settings;
      fallback.settings = {
        music: typeof settings.music === 'boolean' ? settings.music : defaultSettings.music,
        effects: typeof settings.effects === 'boolean' ? settings.effects : defaultSettings.effects,
        volume: bounded(settings.volume, defaultSettings.volume),
        fxVolume: bounded(settings.fxVolume, defaultSettings.fxVolume),
        quality: typeof settings.quality === 'string' && Object.hasOwn(profiles, settings.quality)
          ? settings.quality as Quality : defaultSettings.quality,
      };
    }
    fallback.progress = validateProgress(data.progress);
  } catch { /* LocalStorage may contain incomplete JSON. */ }
  return fallback;
}

export function readSave() {
  try { return decodeSave(localStorage.getItem(SAVE_KEY)); } catch { return decodeSave(null); }
}
export function writeSave(progress: Progress, settings: Settings) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, progress, settings })); }
  catch { /* Continue playing if storage is unavailable or full. */ }
}
