import type { CueName } from './foleyClips';

// Linear volume multipliers. 0 mutes a recording, 1 uses its original level.
// The in-game volume controls still apply on top of these values.
export const audioMix = {
  music: {
    meadow: 0.58,
    cave: 0.86,
  },
  ambience: {
    river: 0.43,
    forest: 0.62,
    wind: 0.52,
  },
  effects: {
    // Interface and quest cues
    begin: 0.90,
    ui: 0.70,
    hint: 0.54,
    meow: 0.84,
    menu: 0.65,
    close: 0.65,
    book: 0.58,
    equip: 0.55,
    dialogue: 0.82,
    gather: 0.66,
    quest: 0.86,
    reward: 0.78,
    checkpoint: 0.80,
    portal: 0.76,
    // Movement and water
    turf: 0.57,
    stone: 0.57,
    wood: 0.48,
    jump: 0.68,
    frog: 0.76,
    pogo: 0.63,
    trip: 0.72,
    rise: 0.84,
    sink: 0.83,
    splash: 0.65,
    // Equipment, plants and the cave
    sword: 0.78,
    strike: 0.54,
    shield: 0.90,
    warning: 0.94,
    lunge: 0.99,
    snap: 0.90,
    bite: 0.96,
    caveLunge: 0.97,
    caveBite: 0.98,
    crack: 0.60,
    crystal: 0.62,
    collapse: 0.70,
    // Fishing
    cast: 0.80,
    floatLand: 0.67,
    floatBite: 0.67,
    reel: 0.66,
    catchSplash: 0.64,
    catchFish: 0.83,
    miss: 0.66,
  } satisfies Record<CueName, number>,
};
