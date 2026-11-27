import type { Flower, NPC, Point } from '../content/types';
import { flowers, npcs } from '../content/world';
import type { QuestLog } from './Progress';

type Target = { type: 'npc'; data: NPC } | { type: 'flower'; data: Flower };
const targets: Target[] = [
  ...npcs.map(data => ({ type: 'npc' as const, data })),
  ...flowers.map(data => ({ type: 'flower' as const, data })),
];
export function nearestTarget(x: number, z: number, feet: number, facing: number, questLog: QuestLog): Target | undefined {
  let best = Infinity, selected: Target | undefined;
  for (const target of targets) {
    if (target.type === 'flower' && !questLog.canGather(target.data)) continue;
    const elevation = target.type === 'flower' ? target.data.elevation ?? 0 : 0;
    if (Math.abs(feet - elevation) > 0.35) continue;
    const dx = target.data.at[0] - x, dz = target.data.at[1] - z;
    const distance = Math.hypot(dx, dz);
    if (distance > (target.type === 'npc' ? 2.12 : target.data.reach ?? 1.36)) continue;
    const alignment = distance > 0.001 ? (dx * Math.sin(facing) + dz * Math.cos(facing)) / distance : 1;
    const score = distance - alignment * 0.25;
    if (score < best) { best = score; selected = target; }
  }
  return selected;
}
export function nearestPoint<T extends { at: Point }>(items: readonly T[], x: number, z: number) {
  let selected: T | undefined, distance = Infinity;
  for (const item of items) {
    const d = Math.hypot(item.at[0] - x, item.at[1] - z);
    if (d < distance) { selected = item; distance = d; }
  }
  return selected;
}
