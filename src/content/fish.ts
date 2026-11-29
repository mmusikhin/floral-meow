export const fish = [
  { id: 'willow-roach', name: 'Willow Roach', rarity: 'common', back: '#757a44', tint: '#a6a468', belly: '#d6c598', fins: '#d45641', finLight: '#f1775a', ink: '#586038', pattern: 'stripe', form: 'fork', depth: 0.88 },
  { id: 'pebble-gudgeon', name: 'Pebble Gudgeon', rarity: 'common', back: '#9a633c', tint: '#cb945d', belly: '#f5c48b', fins: '#8e5d3b', finLight: '#b98454', ink: '#8e5d3b', pattern: 'roan', form: 'fork', depth: 0.78, barbels: true },
  { id: 'reed-perch', name: 'Reed Perch', rarity: 'common', back: '#6d6c24', tint: '#c4a733', belly: '#f0d56c', fins: '#dd642c', finLight: '#ff9c50', ink: '#726726', pattern: 'bands', form: 'fork', depth: 1.02 },
  { id: 'river-dace', name: 'River Dace', rarity: 'common', back: '#3974ab', tint: '#75b0d4', belly: '#c1dce6', fins: '#2e5f99', finLight: '#4c8abe', ink: '#2d6b9f', pattern: 'spots', form: 'fork', depth: 0.89 },
  { id: 'sunny-bleak', name: 'Sunny Bleak', rarity: 'common', back: '#d79732', tint: '#f4bc48', belly: '#ffe2a1', fins: '#b9792d', finLight: '#e5ad57', ink: '#d89736', pattern: 'scales', form: 'fork', depth: 0.76 },
  { id: 'moss-tench', name: 'Moss Tench', rarity: 'common', back: '#606442', tint: '#898958', belly: '#b1a36a', fins: '#515640', finLight: '#77765b', ink: '#60613d', pattern: 'spots', form: 'fork', depth: 1.02 },
  { id: 'rose-trout', name: 'Rose Trout', rarity: 'rare', back: '#d56873', tint: '#ee8f93', belly: '#ffd0bf', fins: '#c54e5c', finLight: '#ed7e85', ink: '#ab4156', pattern: 'spots', form: 'fork', depth: 0.93 },
  { id: 'opal-chub', name: 'Opal Chub', rarity: 'rare', back: '#507dc0', tint: '#78b7d9', belly: '#b6dde3', fins: '#6640a4', finLight: '#a479d4', ink: '#6249a8', pattern: 'opal', form: 'fan', depth: 1.27 },
  { id: 'firefin-barbel', name: 'Firefin Barbel', rarity: 'rare', back: '#e36b27', tint: '#f88332', belly: '#ffae53', fins: '#bd4825', finLight: '#eb762e', ink: '#cb541f', pattern: 'scales', form: 'fork', depth: 0.94, barbels: true },
  { id: 'moon-koi', name: 'Moon Koi', rarity: 'legendary', back: '#eac1c8', tint: '#f4d2c8', belly: '#ffe8d3', fins: '#8b58bd', finLight: '#d7a9ec', ink: '#a462cc', pattern: 'koi', form: 'veil', depth: 1.05 },
  { id: 'amber-crown', name: 'Amber Crown', rarity: 'legendary', back: '#f5a428', tint: '#ffd04f', belly: '#ffe487', fins: '#d83d2d', finLight: '#f96544', ink: '#eb691e', pattern: 'koi', form: 'veil', depth: 1.10 },
  { id: 'starlight-eel', name: 'Starlight Eel', rarity: 'legendary', back: '#2c215e', tint: '#514698', belly: '#9272c0', fins: '#955ac9', finLight: '#e1a6f5', ink: '#f6bd79', pattern: 'stars', form: 'eel', depth: 0.62, barbels: true },
] as const;
export type Fish = typeof fish[number];
export type FishId = Fish['id'];
export interface FishCatch { id: FishId; count: number }
export const rarityName = { common: 'Common', rare: 'Rare', legendary: 'Legendary' };
