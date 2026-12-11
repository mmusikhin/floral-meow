import type { Checkpoint, Flower, Point, Obstacle, Quest, StoneObstacle, Zone } from './types';
import { mountainLaunch, summit } from './mountain';
import { caveEntry, caveMouth } from './cave';
import type { SnapflowerSeed } from '../systems/Snapflower';

export const water = { north: -60.5, south: -27.1, surface: -0.27 };
export const pipGarden = {
  beds: [[11.7, -24.35], [17.1, -24.35]],
  width: 4.4, depth: 1.6,
  wateringCan: [14.2, -23.02],
  grassBounds: [8.4, 21.3, -26.75, -13.15],
} as const;
export const worldBounds = [-18, 78, -94, 34] as const;
export const start: Checkpoint = { id: 'river-start', at: [0.1, -15.6], facing: Math.PI + 0.32, radius: 0 };
export const nearBank: Checkpoint = { id: 'near-bank', at: [0, -25.55], facing: Math.PI, radius: 2.6 };
export const farBank: Checkpoint = { id: 'far-bank', at: [0, water.north - 0.85], facing: 0, radius: 2.65 };
export const gladeEntry: Checkpoint = { id: 'glade-entry', at: [18.35, -18.65], facing: Math.PI / 2, radius: 2 };
export const mountainEntry: Checkpoint = { id: 'mountain-entry', at: [30.8, 1.65], facing: 1.24, radius: 2, cameraPitch: 0.035 };
export const summitRest: Checkpoint = { id: 'summit-rim', at: [53.13, 9.82], facing: -Math.PI / 2,
  radius: 1.32, elevation: summit.elevation, cameraPitch: 0.41 };
export const hungryPlants = [
  // Room to approach each of the first plants on its own.
  { at: [23.05, -20.15], facing: -1.25, notice: 2.95, windup: 0.76 },
  { at: [28.9, -22.6], facing: -1.05, notice: 2.95, windup: 0.84 },
  { at: [34.0, -16.0], facing: -1.95, windup: 0.84 },
  { at: [38.1, -18.5], facing: -1.2, windup: 0.82 },
  // Offset guards at the entrance to the second clearing.
  { at: [42.9, -16.25], facing: -1.5, windup: 0.82 },
  { at: [47.0, -20.1], facing: -1.32, windup: 0.76 },
  { at: [49.5, -15.5], facing: -2.4, windup: 0.85 },
  { at: [52.6, -21.2], facing: -0.77 },
  { at: [54.9, -16.05], facing: -1.46, windup: 0.81 },
  // Overlapping bite ranges on alternate sides of the final flowers.
  { at: [58.2, -12.1], facing: -2.13 },
  { at: [59.1, -18.8], facing: -1.58, windup: 0.73, notice: 3.31 },
  { at: [61.2, -21.0], facing: -1.30, windup: 0.81 },
  { at: [62.1, -14.8], facing: -1.68 },
  { at: [64.1, -18.7], facing: -1.8, windup: 0.79, notice: 3.34 },
  { at: [65.35, -12.05], facing: -1.75, windup: 0.73, notice: 3.37 },
  { at: [67.2, -15.2], facing: -1.05, windup: 0.83 },
] as const satisfies readonly SnapflowerSeed[];

const stones = [
  { at: [0, -29.25], size: [1.66, 0.28, 1.16], shape: 'shelf', angle: -0.19 },
  { at: [-2.04, -29.51], size: [1, 0.36, 1.12], shape: 'oval', angle: 0.42 },
  { at: [-4.82, -30.55], size: [2, 0.38, 1.64], shape: 'wedge', angle: -0.12 },
  { at: [-7.38, -31.78], size: [0.92, 0.38, 1.05], shape: 'crag', angle: 0.37 },
  { at: [-8.22, -33.68], size: [1.94, 0.34, 1.88], shape: 'oval', angle: -0.51 },
  { at: [-7.12, -36.41], size: [1.28, 0.35, 1.04], shape: 'wedge', angle: -0.43 },
  { at: [-4.49, -37.02], size: [1.9, 0.41, 1.42], shape: 'shelf', angle: 0.23 },
  { at: [-1.47, -37.47], size: [1.12, 0.41, 1.06], shape: 'crag', angle: 0.56 },
  { at: [0.75, -37.82], size: [1.82, 0.35, 2.53], shape: 'wedge', angle: 0.19 },
  { at: [3.79, -38.33], size: [2.72, 0.47, 1.12], shape: 'shelf', angle: -0.94 },
  { at: [5.76, -39.22], size: [1.02, 0.42, 1.31], shape: 'oval', angle: 0.32 },
  { at: [8.15, -40.93], size: [1.77, 0.44, 1.68], shape: 'wedge', angle: 0.3 },
  { at: [8.19, -42.94], size: [1.28, 0.5, 1.98], shape: 'crag', angle: 0.16 },
  { at: [7.01, -45.78], size: [1.98, 0.37, 1.43], shape: 'oval', angle: -0.33 },
  { at: [4.61, -47.48], size: [1.29, 0.35, 1.02], shape: 'crag', angle: -0.51 },
  { at: [2.65, -48.10], size: [2.16, 0.37, 1.75], shape: 'wedge', angle: 0.12 },
  { at: [-0.21, -48.70], size: [1.2, 0.37, 1.12], shape: 'oval', angle: -0.28 },
  { at: [-2.95, -49.90], size: [2.31, 0.37, 1.86], shape: 'shelf', angle: 0.41 },
  { at: [-4.40, -52.28], size: [1.27, 0.49, 1.29], shape: 'crag', angle: 0.46 },
  { at: [-4.18, -55.15], size: [1.84, 0.34, 1.75], shape: 'wedge', angle: -0.61 },
  { at: [-1.99, -57.15], size: [1.03, 0.34, 1.3], shape: 'oval', angle: -0.34 },
  { at: [0, -58.36], size: [1.94, 0.28, 1.32], shape: 'shelf', angle: 0.14 },
] as const satisfies readonly Pick<StoneObstacle, 'at' | 'size' | 'shape' | 'angle'>[];

export const river: Zone = {
  id: 'river', name: 'Willow Run', bounds: worldBounds, color: 0x88a753,
  ground: [[worldBounds[2], water.north], [water.south, worldBounds[3]]],
  paths: [
    [[0.7, 1], [-0.1, -8], [0.1, -15.6], [0.45, -20.9], [0.3, -24], [0, water.south]],
    [[0, water.north], [0.3, -64], [-0.25, -68.5]],
    [[0.2, -21.1], [4.6, -20.75], [8.7, -19.7], [13.4, -19], gladeEntry.at, [20.3, -18.7]],
  ],
  npcs: [{ id: 'finch', name: 'Finch', role: 'The river watcher', animal: 'fox', at: [-2.1, -22.1], angle: 0.23 }],
  flowers: [
    { id: 'yellow-bank', name: 'Marsh Marigold', rarity: 'common', kind: 'yellow', quest: 'yellow-flowers', at: [-3.4, -63.3] },
    { id: 'yellow-islet', name: 'Meadow Buttercup', rarity: 'common', kind: 'yellow', quest: 'yellow-flowers', at: [3.6, -64.3] },
    { id: 'yellow-fern', name: 'Golden Yarrow', rarity: 'uncommon', kind: 'yellow', quest: 'yellow-flowers', at: [6.4, -68.4] },
    { id: 'yellow-willow', name: 'Yellow Daylily', rarity: 'rare', kind: 'yellow', quest: 'yellow-flowers', at: [-5.2, -69.7] },
  ],
  obstacles: [
    ...stones.map((stone, i): Obstacle => ({ ...stone, id: 'stone-' + (i + 1), kind: 'jumpable', look: 'stone' })),
    { id: 'river-root', kind: 'trip', look: 'rock', at: [5.2, -23.5], size: [1.6, 0.24, 0.61] },
    { id: 'far-rock', kind: 'solid', look: 'rock', at: [8.8, -66.1], size: [2.7, 1.7, 2.1] },
    { id: 'willow-root', kind: 'trip', look: 'rock', at: [-6, -6.2], size: [1.5, 0.23, 0.59] },
    { id: 'willow-verge-stone', kind: 'trip', look: 'rock', at: [2.4, -11.2], size: [0.85, 0.19, 0.65] },
    { id: 'willow-bend-stone', kind: 'trip', look: 'rock', at: [-7.4, -25.1], size: [1.01, 0.22, 0.68] },
    { id: 'far-verge-stone', kind: 'trip', look: 'rock', at: [2.3, -67.7], size: [0.94, 0.21, 0.57] },
    { id: 'far-grove-stone', kind: 'trip', look: 'rock', at: [-5.8, -74.4], size: [1.14, 0.23, 0.78] },
  ],
  checkpoints: [start, nearBank, farBank],
  trees: [[-4.8, -21], [-11, -24], [-14, -21.5],
    [-9, -18], [6, -15.5], [10, -11], [-12, -10], [-6,-2], [3,5], [13,2], [19,-7], [25,-2], [37,4], [43,-4],
    [3,-67.5], [-8,-64], [8,-63], [-13,-67], [12,-70], [-8,-71], [0,-71.8], [7,-71.5],
    [18,-68], [23,-65], [29,-71], [32,-63], [41,-68], [48,-71.6], [62,-67.6], [69,-80.6],
    [-10,-83.6], [11,-78.6], [22,-87.6], [36,-83.6], [55,-81.6], [74,-63.6],
    [20,-12], [42,-25.1], [49,5], [57,-4], [73,1], [76,-15],
    [-14,-3], [-15.6,4.2], [-10.2,6.1], [-7.3,11], [-13,14.4], [-16,21.2], [-9.2,21.5], [-4,25.6],
    [3.2,14.6], [7.7,10.5], [10.6,16.3], [15.2,12.4], [20.7,8.0], [15.9,21.4], [8.9,23.2], [4.1,30.1],
    [21.3,25.9], [25.8,29.9], [13.5,30.5], [67.0,-0.8], [75.4,8.9], [75.1,25.6], [73.1,31.2],
    [-15.1,-77.6], [-7.8,-90.1], [3.4,-84.9], [15.9,-90.5], [31.3,-89.7], [47,-88.2], [59,-91.7], [70.8,-89.3]],
};

export const glade: Zone = {
  id: 'glade', name: 'Snapflower Glade', bounds: [17, 70, -26.6, -6],
  color: 0x91a957, ground: [],
  paths: [],
  npcs: [{ id: 'pip', name: 'Pip', role: 'The gardener', animal: 'rabbit', at: [13.6, -20.8], angle: -0.35 }],
  flowers: [
    { id: 'blue-fern', name: 'Blue Flax', rarity: 'common', kind: 'blue', quest: 'blue-flowers', at: [22.05, -18.36] },
    { id: 'blue-garden', name: 'Woodland Violet', rarity: 'common', kind: 'blue', quest: 'blue-flowers', at: [27, -20.63] },
    { id: 'blue-boulder', name: 'Cornflower', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [31.9, -18.52] },
    { id: 'blue-willow', name: 'Willow Iris', rarity: 'rare', kind: 'blue', quest: 'blue-flowers', at: [36.7, -21.05] },
    { id: 'blue-gate', name: 'Meadow Bellflower', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [39.6, -15.77] },
    { id: 'blue-sage', name: 'Blue Sage', rarity: 'common', kind: 'blue', quest: 'blue-flowers', at: [46.2, -17.45] },
    { id: 'blue-speedwell', name: 'Brook Speedwell', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [51.15, -19.06] },
    { id: 'blue-lupine', name: 'Silvery Lupine', rarity: 'uncommon', kind: 'blue', quest: 'blue-flowers', at: [55.55, -12.8] },
    { id: 'blue-star', name: 'Willow Bluestar', rarity: 'rare', kind: 'blue', quest: 'blue-flowers', at: [60.65, -17.62] },
    { id: 'blue-gentian', name: 'Fringed Gentian', rarity: 'rare', kind: 'blue', quest: 'blue-flowers', at: [64.8, -13.25] },
  ],
  obstacles: [
    { id: 'glen-rock', kind: 'solid', look: 'rock', at: [26.5, -24.7], size: [2.3, 1.28, 1.7] },
    { id: 'glen-log', kind: 'jumpable', look: 'log', at: [32.3, -21.75], size: [2.55, 0.5, 0.5] },
    { id: 'glen-boulder', kind: 'solid', look: 'rock', at: [35.6, -13.4], size: [2.25, 1.2, 1.55] },
    { id: 'glen-threshold', kind: 'solid', look: 'rock', at: [44.5, -23.9], size: [3.3, 1.6, 1.8] },
    { id: 'glen-log-east', kind: 'jumpable', look: 'log', at: [53.5, -17.7], size: [1.7, 0.56, 0.63] },
    { id: 'glen-ridge', kind: 'solid', look: 'rock', at: [58.2, -22.85], size: [3.0, 1.32, 1.5] },
    { id: 'glen-shelf', kind: 'solid', look: 'rock', at: [62.1, -9.3], size: [2.3, 1.05, 1.65] },
    { id: 'glen-verge-stone', kind: 'trip', look: 'rock', at: [27.5, -14.1], size: [0.95, 0.2, 0.66] },
    { id: 'glen-meadow-stone', kind: 'trip', look: 'rock', at: [47.9, -11.6], size: [1.13, 0.21, 0.61] },
    { id: 'glen-ridge-stone', kind: 'trip', look: 'rock', at: [65.6, -23.8], size: [0.94, 0.22, 0.74] },
  ],
  checkpoints: [gladeEntry],
  trees: [[25,-13.5], [32.2,-25.3], [37.4,-24.7], [41.5,-21.8], [28.8,-11], [39,-10.3], [46.4,-25.3], [50.1,-23.7], [50.2,-9.5], [56.2,-25], [56.8,-7.6], [64.7,-24.2], [70.5,-17.3], [68.2,-7.7]],
};

function summitFlower(id: string, name: string, rarity: Flower['rarity'], offset: Point): Flower {
  return {
    id, name, rarity, kind: 'pink', quest: 'pink-flowers', elevation: summit.elevation, reach: 0.82,
    at: [summit.at[0] + offset[0], summit.at[1] + offset[1]],
  };
}

export const mountain: Zone = {
  id: 'mountain', name: 'Cedar Peak', bounds: [21, 65, -5, 28],
  color: 0x8ea487, ground: [],
  paths: [[[15.5, -17.8], [16.9, -12.5], [19.8, -7.4], [23.7, -3.8], [28, -0.7], [31.7, 1.7], mountainLaunch]],
  npcs: [{ id: 'hazel', name: 'Hazel', role: 'The peak keeper', animal: 'squirrel', at: [27.3, -1.15], angle: -0.95 }],
  flowers: [
    summitFlower('pink-heather', 'Heather', 'common', [-0.54, 0.02]),
    summitFlower('pink-campion', 'Rose Campion', 'uncommon', [-0.17, -0.52]),
    summitFlower('pink-rock', 'Rock Fringepink', 'uncommon', [0.47, -0.35]),
    summitFlower('pink-alpine', 'Alpine Aster', 'rare', [0.51, 0.28]),
    summitFlower('pink-summit', 'Summit Rose', 'rare', [-0.14, 0.57]),
  ],
  obstacles: [
    { id: 'cedar-approach-stone', kind: 'trip', look: 'rock', at: [24.9, 0.8], size: [1.07, 0.20, 0.73] },
  ], checkpoints: [mountainEntry, summitRest],
  trees: [[28.95, 8.4], [33.7, -5.7], [35.4, 10.9], [34.3, 16], [39, 21.3],
    [44.2, 27.8], [57.9, 27.4], [65.1, 16.2], [67.7, 4.2], [47.2, -9.1],
    [22.1, 6.8], [26.2, 12.4], [29.1, 16.3], [29.8, 23.5], [35.4, 26.8], [38.9, 31.0],
    [50.3, 32], [56.2, 31.5], [63.0, 30.2], [70.2, 20.0], [72.8, 13.2], [72.0, 8.1]],
};

export const zones = [river, glade, mountain];
export const flowers = zones.flatMap(zone => zone.flowers);
export const npcs = zones.flatMap(zone => zone.npcs);
export const checkpoints = [...zones.flatMap(zone => zone.checkpoints), caveEntry, caveMouth];

export function contains([left, right, north, south]: Zone['bounds'], x: number, z: number) {
  return x >= left && x <= right && z >= north && z <= south;
}

export function riverBankAt(z: number) {
  if (z >= water.south) return nearBank;
  if (z <= water.north) return farBank;
}

export function reachedCheckpoint(x: number, z: number, current: string, feet = 0) {
  if (Math.abs(feet - summit.elevation) < 0.14
    && Math.hypot(x - summitRest.at[0], z - summitRest.at[1]) < summitRest.radius) return summitRest;
  if (feet > 0.15) return undefined;
  if (z < water.north - 0.12) return farBank;
  if (z > water.south + 0.12) {
    if (Math.hypot(x - mountainEntry.at[0], z - mountainEntry.at[1]) < mountainEntry.radius) return mountainEntry;
    if (Math.hypot(x - gladeEntry.at[0], z - gladeEntry.at[1]) < gladeEntry.radius) return gladeEntry;
    if (current === farBank.id || (current === start.id && Math.abs(x) < 4 && z < -23.8)) return nearBank;
  }
  return undefined;
}

export const quests: readonly Quest[] = [
  {
    id: 'yellow-flowers', name: 'Across Willow Run', description: 'Find four yellow flowers across the river.',
    giver: 'finch', receiver: 'finch', item: 'yellow', count: 4,
    dialogue: {
      intro: {
        line: 'The river ran so loudly last night that it sounded like it had something to tell me.',
        answers: [
          { label: 'What did it say?', reply: 'Mostly splashing. But when the sun came up, the far bank was covered in little golden blooms.', followUp: [
            { label: 'Do they grow here too?', reply: 'Only on the sunny bank. Our cedars keep this side in the shade.' },
            { label: 'What are they for?', reply: 'I dry them between the pages of my journal. On gray days they still look like little bits of sun.' },
          ] },
          { label: 'Did it keep you awake?', reply: 'For a while. I watched the water until I could count a way across the stones.', followUp: [
            { label: 'Are the little stones safe?', reply: 'Only for a moment. The smallest ones sink under your paws, so jump again as soon as you land.' },
            { label: 'Where can I catch my breath?', reply: 'Look for the flat, pale circles on the riverbanks. I stop there every time I cross.' },
          ] },
        ],
      },
      offer: 'See those stepping stones? Hop across the river and bring me four yellow flowers from the far bank.',
      active: 'Aim for the flat tops of the stepping stones. There’s a safe resting spot on each bank.',
      ready: 'You made it back! They look like little suns. May I have them?',
      thanks: 'Thanks! Pip is farther along this bank. Follow the path to your right when you face the water.',
      complete: 'Pip is east of here, along this same bank.',
    },
  },
  {
    id: 'blue-flowers', name: 'A Bite of Blue', description: 'Gather ten blue flowers in Snapflower Glade.',
    giver: 'pip', receiver: 'pip', item: 'blue', count: 10, requires: 'yellow-flowers',
    dialogue: {
      locked: 'Finch needs a paw first. You’ll find him by the stepping stones, farther west along this bank.',
      intro: {
        line: 'Something ate my garden labels. I caught a snapflower chewing the one that said “Please don’t.”',
        answers: [
          { label: 'Can snapflowers read?', reply: 'It read the label thoroughly enough to eat the stick too.', followUp: [
            { label: 'Do they eat the other flowers?', reply: 'They leave the little blue ones alone. Maybe they like having neighbors after all.' },
            { label: 'Will you make new labels?', reply: 'I’ll paint pebbles this time. Let’s see how they like chewing those.' },
          ] },
          { label: 'Was anything left?', reply: 'Just a bite mark. I think it left me a hint about walking through the glade.', followUp: [
            { label: 'What did you notice?', reply: 'The bite was straight ahead. I’d keep an eye on the sides whenever a snapflower leans back.' },
            { label: 'Have you been in there lately?', reply: 'I got to the second clearing yesterday. The snapflowers grow much closer together there.' },
          ] },
        ],
      },
      offer: 'I need ten blue flowers from the glade. They grow through both clearings. The big snapflowers crouch before they bite. Step sideways when you see the warning, then run past while they recover.',
      active: 'Lure a snapflower into biting, then slip past. You have three seconds while it recovers. If one catches you, you’ll drop the glade flowers and start again at the entrance.',
      ready: 'You’re back! Are those blue flowers for my garden?',
      thanks: 'Beautiful! Look for Hazel by Cedar Peak. Take the trail behind my garden and use your gift to climb the cliffs.',
      complete: 'The blue flowers look lovely in the garden. The trail behind it leads to Hazel at Cedar Peak.',
    },
  },
  {
    id: 'pink-flowers', name: 'Above the Cedars', description: 'Gather five pink flowers on Cedar Peak.',
    giver: 'hazel', receiver: 'hazel', item: 'pink', count: 5, requires: 'blue-flowers',
    dialogue: {
      locked: 'See Pip at the garden first. His gift can carry you up these cliffs.',
      intro: {
        line: 'When the wind comes down from Cedar Peak, I can tell which flowers have opened.',
        answers: [
          { label: 'What do they smell like?', reply: 'Warm stone and the strawberries that grow behind my house.', followUp: [
            { label: 'Do you grow flowers too?', reply: 'I try. These pink ones seem happiest where the wind can reach them.' },
            { label: 'Is it warm up there?', reply: 'The sun warms the flat ledges first. I used to stop for lunch on the widest one.' },
          ] },
          { label: 'Can you see them from here?', reply: 'Only a flicker of pink through the clouds. That’s when I know to look up.', followUp: [
            { label: 'How do I find the trail?', reply: 'Watch for the pale ledges. The route doubles back, even when the next ledge looks directly overhead.' },
            { label: 'What’s the view like?', reply: 'On a clear day the river looks like a blue ribbon and Pip’s garden is no bigger than a pawprint.' },
          ] },
        ],
      },
      offer: 'Could you bring me five pink flowers from the peak? Equip Pip’s gift in slot 2. Start on the pale ledge by the trail and follow them around the north face. For the long gaps, jump from near the edge.',
      active: 'Ride the frog and press Space at each ledge, or guide the pogo stick as it bounces. All five pink flowers grow at the summit.',
      ready: 'You made it to the summit! May I have those pink flowers?',
      thanks: 'You found your way out! First, choose something to wear.',
      complete: 'I’ll look after the summit flowers you brought me.',
    },
  },
];

export const summitQuest = quests.find(quest => quest.id === 'pink-flowers')!;
