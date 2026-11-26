export type Point = readonly [x: number, z: number];
export type FlowerKind = 'blue' | 'yellow';
export type Animal = 'rabbit' | 'fox';

export type FlowerRarity = 'common' | 'uncommon' | 'rare';
export interface Flower {
  id: string; name: string; rarity: FlowerRarity; kind: FlowerKind; quest: string; at: Point; model?: string;
}
export interface NPC { id: string; name: string; role: string; animal: Animal; at: Point; angle: number; model?: string }
export interface Obstacle {
  id: string; kind: 'solid' | 'jumpable' | 'trip'; look: 'rock' | 'root' | 'log' | 'stone';
  at: Point; size: readonly [width: number, height: number, depth: number]; model?: string;
}
export interface Checkpoint { id: string; at: Point; facing: number; radius: number; area?: readonly [north: number, south: number] }
export interface Zone {
  id: string; name: string; bounds: readonly [left: number, right: number, north: number, south: number];
  color: number; ground: ReadonlyArray<readonly [north: number, south: number]>;
  paths: readonly (readonly Point[])[]; npcs: readonly NPC[]; flowers: readonly Flower[];
  obstacles: readonly Obstacle[]; checkpoints: readonly Checkpoint[];
  trees: readonly Point[];
}
export interface Quest {
  id: string; name: string; description: string; giver: string; receiver: string;
  item: FlowerKind; count: number; requires?: string;
  unlock?: { zone: string; gate: string };
  dialogue: { offer: string; active: string; ready: string; thanks: string; complete: string };
}
