import type { Point, Quest, Zone } from './types';

export const gate = { id: 'willow-gate', z: -17.5, halfWidth: 2.05 };
export const water = { north: -40.5, south: -27.1, surface: -0.27, depth: 1.8 };
export const meadow: Zone = {
  id: 'meadow', name: 'Clover Meadow', bounds: [-17.5, 17.5, gate.z, 17.5],
  color: 0x94b760, ground: [[gate.z, 17.5]],
  paths: [[[0, 18], [0.7, 12], [0.35, 8], [-0.65, 4], [-1, -1], [-0.1, -6], [0.85, -12], [0, gate.z]]],
  npcs: [{ id: 'pip', name: 'Pip', role: 'The gardener', animal: 'rabbit', at: [-1.65, 5.3], angle: 0.28 }],
  flowers: [
    { id: 'blue-fern', name: 'Blue Flax', rarity: 'common', kind: 'blue', quest: 'blue-flowers', at: [3.1, 4.1] },
    { id: 'blue-garden', name: 'Woodland Violet', rarity: 'common', kind: 'blue', quest: 'blue-flowers', at: [-4.1, 0.2] },
    { id: 'blue-boulder', name: 'Cornflower', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [7.2, -4.9] },
    { id: 'blue-willow', name: 'Willow Iris', rarity: 'rare', kind: 'blue', quest: 'blue-flowers', at: [-8.2, -9.4] },
    { id: 'blue-gate', name: 'Meadow Bellflower', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [3.7, -13.8] },
  ],
  obstacles: [
    { id: 'meadow-boulder', kind: 'solid', look: 'rock', at: [8.5, -6.3], size: [2.5, 1.6, 2.3] },
    { id: 'old-log', kind: 'jumpable', look: 'log', at: [5.4, 0.1], size: [3.1, 0.62, 0.68] },
    { id: 'willow-root', kind: 'trip', look: 'root', at: [-6.0, -6.2], size: [1.5, 0.23, 0.48] },
    { id: 'little-rock', kind: 'trip', look: 'rock', at: [4.0, -9.3], size: [0.85, 0.23, 0.76] },
  ],
  checkpoints: [{ id: 'meadow-start', at: [0.38, 11.35], facing: Math.PI + 0.32, radius: 0 }],
  trees: [[-5, 9.5], [6.5, 8.5], [11, 4.9], [-9, 4], [-13, 6], [-12, -3.5], [-9.2, -7],
    [-6, -12], [6, -13], [13, -11], [10, -1.5], [-14, -12], [15, 11], [-14, 14], [13, -15], [-11, -16]],
};

const stones: readonly Point[] = [[0, -28.02], [-0.63, -30.29], [0.55, -32.56],
  [-0.54, -34.83], [0.55, -37.1], [0, -39.37]];
const farNorth = -53;
export const river: Zone = {
  id: 'river', name: 'Willow Run', bounds: [-17.5, 17.5, farNorth, gate.z],
  color: 0x78a76d, ground: [[farNorth, water.north], [water.south, gate.z]],
  paths: [[[0, gate.z], [0.45, -20.9], [0.3, -24], [0, water.south]],
    [[0, water.north], [0.3, -44], [-0.25, -48.5]]],
  npcs: [{ id: 'finch', name: 'Finch', role: 'The river watcher', animal: 'fox', at: [-2.1, -22.1], angle: -0.18 }],
  flowers: [
    { id: 'yellow-bank', name: 'Marsh Marigold', rarity: 'common', kind: 'yellow', quest: 'yellow-flowers', at: [-3.4, -43.3] },
    { id: 'yellow-islet', name: 'Meadow Buttercup', rarity: 'common', kind: 'yellow', quest: 'yellow-flowers', at: [3.6, -44.3] },
    { id: 'yellow-fern', name: 'Golden Yarrow', rarity: 'uncommon', kind: 'yellow', quest: 'yellow-flowers', at: [6.4, -48.4] },
    { id: 'yellow-willow', name: 'Yellow Daylily', rarity: 'rare', kind: 'yellow', quest: 'yellow-flowers', at: [-5.2, -49.7] },
  ],
  obstacles: [
    ...stones.map((at, i) => ({ id: 'stone-' + (i + 1), kind: 'jumpable', look: 'stone', at,
      size: [1.65, 0.46, 1.07] } as const)),
    { id: 'river-root', kind: 'trip', look: 'root', at: [5.2, -23.5], size: [1.6, 0.24, 0.5] },
    { id: 'far-rock', kind: 'solid', look: 'rock', at: [8.8, -46.1], size: [2.7, 1.7, 2.1] },
  ],
  checkpoints: [
    { id: 'near-bank', at: [0, -25.55], facing: Math.PI, radius: 2.6, area: [water.south, gate.z] },
    { id: 'far-bank', at: [0, -42], facing: 0, radius: 2.65, area: [farNorth, water.north] },
  ],
  trees: [[-4.8, -21], [5, -22], [-11, -24], [12, -24.8], [-14, -21.5], [15, -21.6],
    [3, -47.5], [-8, -44], [8, -43], [-13, -47], [12, -50], [-8, -51], [0, -51.8], [7, -51.5]],
};

export const zones = [meadow, river];
export const flowers = zones.flatMap(zone => zone.flowers);
export const npcs = zones.flatMap(zone => zone.npcs);
export const checkpoints = zones.flatMap(zone => zone.checkpoints);

export const quests: readonly Quest[] = [
  {
    id: 'blue-flowers', name: 'Blue Flowers', description: 'Find five blue flowers for Pip.',
    giver: 'pip', receiver: 'pip', item: 'blue', count: 5, unlock: { zone: river.id, gate: gate.id },
    dialogue: {
      offer: 'Hello! I’d love to make my little garden a bit brighter. Would you bring me five blue flowers from the meadow?',
      active: 'The blue flowers like the sunny spots. Take your time looking for them.',
      ready: 'There you are! I can see the blue petals from here. Are those for my garden?',
      thanks: 'They’re perfect! I’ve opened the willow gate. Follow the path to visit Finch by the river.',
      complete: 'The garden looks happier already. You’re always welcome here.',
    },
  },
  {
    id: 'yellow-flowers', name: 'Yellow Flowers', description: 'Find four yellow flowers across the river.',
    giver: 'finch', receiver: 'finch', item: 'yellow', count: 4, requires: 'blue-flowers',
    dialogue: {
      offer: 'Wonderful yellow flowers grow on the far bank. I can’t cross the river. Could you hop across and pick four for me?',
      active: 'Aim for the flat tops of the stepping stones. There’s a safe resting spot on the far bank.',
      ready: 'You made it back! They look like little suns. May I have them?',
      thanks: 'Thank you! I’ll leave a little sunshine by the water for everyone who passes.',
      complete: 'Stay as long as you like. The river is lovely this time of day.',
    },
  },
];
