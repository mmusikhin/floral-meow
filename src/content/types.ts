export type Point = readonly [x: number, z: number];
export type FlowerKind = 'blue' | 'yellow' | 'pink';
export type Animal = 'rabbit' | 'fox' | 'squirrel';

export type FlowerRarity = 'common' | 'uncommon' | 'rare';
export interface Flower {
  id: string; name: string; rarity: FlowerRarity; kind: FlowerKind; quest: string; at: Point; elevation?: number; reach?: number; model?: string;
}
export interface NPC { id: string; name: string; role: string; animal: Animal; at: Point; angle: number; model?: string }
interface ObstacleBase {
  id: string; kind: 'solid' | 'jumpable' | 'trip';
  at: Point; size: readonly [width: number, height: number, depth: number]; model?: string;
}
export type StoneObstacle = ObstacleBase & {
  look: 'stone'; shape: 'oval' | 'shelf' | 'wedge' | 'crag'; angle: number;
};
export type Obstacle = StoneObstacle | (ObstacleBase & { look: 'rock' | 'root' | 'log' });
export interface Checkpoint { id: string; at: Point; facing: number; radius: number; cameraPitch?: number; elevation?: number }
export interface Zone {
  id: string; name: string; bounds: readonly [left: number, right: number, north: number, south: number];
  color: number; ground: ReadonlyArray<readonly [north: number, south: number]>;
  paths: readonly (readonly Point[])[]; npcs: readonly NPC[]; flowers: readonly Flower[];
  obstacles: readonly Obstacle[]; checkpoints: readonly Checkpoint[];
  trees: readonly Point[];
}
interface QuestAnswer { label: string; reply: string }
interface IntroAnswer extends QuestAnswer { followUp: readonly [QuestAnswer, QuestAnswer] }
export interface Quest {
  id: string; name: string; description: string; giver: string; receiver: string;
  item: FlowerKind; count: number; requires?: string;
  dialogue: {
    intro: { line: string; answers: readonly [IntroAnswer, IntroAnswer] };
    locked?: string; offer: string; active: string; ready: string; thanks: string; complete: string;
  };
}
