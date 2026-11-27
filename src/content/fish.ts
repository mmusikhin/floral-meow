export const fish = [
  { id: 'willow-roach', name: 'Willow Roach', rarity: 'common', tint: '#a8c3a0', fins: '#b16258', shape: 0 },
  { id: 'pebble-gudgeon', name: 'Pebble Gudgeon', rarity: 'common', tint: '#ccad80', fins: '#82655b', shape: 1 },
  { id: 'reed-perch', name: 'Reed Perch', rarity: 'common', tint: '#a9b866', fins: '#dc9257', shape: 2 },
  { id: 'river-dace', name: 'River Dace', rarity: 'common', tint: '#8cbac0', fins: '#6085a0', shape: 1 },
  { id: 'sunny-bleak', name: 'Sunny Bleak', rarity: 'common', tint: '#edcd7e', fins: '#bd8753', shape: 0 },
  { id: 'moss-tench', name: 'Moss Tench', rarity: 'common', tint: '#7c9c71', fins: '#556e60', shape: 2 },
  { id: 'rose-trout', name: 'Rose Trout', rarity: 'rare', tint: '#dda6a2', fins: '#a85979', shape: 1 },
  { id: 'opal-chub', name: 'Opal Chub', rarity: 'rare', tint: '#9ecddd', fins: '#7565a1', shape: 2 },
  { id: 'firefin-barbel', name: 'Firefin Barbel', rarity: 'rare', tint: '#df985f', fins: '#a74f46', shape: 1 },
  { id: 'moon-koi', name: 'Moon Koi', rarity: 'legendary', tint: '#f0dbc5', fins: '#8e78ac', shape: 2 },
  { id: 'amber-crown', name: 'Amber Crown', rarity: 'legendary', tint: '#efc761', fins: '#c05651', shape: 2 },
  { id: 'starlight-eel', name: 'Starlight Eel', rarity: 'legendary', tint: '#7d85c4', fins: '#d5a2d0', shape: 3 },
] as const;
export type Fish = typeof fish[number];
export type FishId = Fish['id'];
export interface FishCatch { id: FishId; count: number }
export const rarityName = { common: 'Common', rare: 'Rare', legendary: 'Legendary' };
