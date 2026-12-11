export const equipment = {
  sword: { name: 'Wooden Sword', description: 'Left-click to swing. A hit makes a snapflower curl up for 8 seconds.' },
  shield: { name: 'Wooden Shield', description: 'Blocks bites from ahead and a little to your right while held. Turn toward the snapflower.' },
  pogo: { name: 'Pogo Stick', description: 'Bounces as soon as you touch down. Travel faster with less control in the air.' },
  rod: { name: 'Fishing Rod', description: 'Left-click from the riverbank to cast. Click again when the float dips.' },
  frog: { name: 'Riding Frog', description: 'Ride the frog and press Space for a high jump. Land to jump again.' },
} as const;
export const shieldPose = { x: 0.43, y: 0.53, z: 0.34, yaw: 0.52, halfWidth: 0.337, faceDepth: 0.078 };

export type Equipment = keyof typeof equipment;
export const accessories = {
  shades: { name: 'Black Sunglasses', description: 'Oversized black lenses with a curved frame.' },
  bow: { name: 'Ribbon Bow', description: 'A little rose-colored bow beside your right ear.' },
} as const;
export type Accessory = keyof typeof accessories;
export type Gift = Equipment | Accessory;
export const gifts = { ...equipment, ...accessories };
export const accessoryChoices = ['shades', 'bow'] as const;
export const rewardGroups = [
  { quest: 'yellow-flowers', items: ['sword', 'shield'] },
  { quest: 'blue-flowers', items: ['pogo', 'frog'] },
] as const;
export type Rewards = [
  typeof rewardGroups[0]['items'][number] | null,
  typeof rewardGroups[1]['items'][number] | null,
];
export const slotKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'] as const;
export const rodSlot = 2;
export const flowerSlot = 3;

