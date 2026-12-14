export const TITLE = 'FLORAL MEOW';
export const playerModel: string | undefined = undefined;
export const STEP = 1 / 60;
export const shortcuts = { music: 'M', pause: 'Tab', book: 'B' } as const;
export const tripTiming = { fall: 0.32, rest: 1, rise: 0.80, cooldown: 0.46 };
export const tripDuration = tripTiming.fall + tripTiming.rest + tripTiming.rise;
export const movement = {
  speed: 4.15, sprintMultiplier: 1.45, acceleration: 16, braking: 20, airControl: 0.52,
  gravity: 18, jumpSpeed: 6.5, coyote: 0.1, jumpBuffer: 0.12,
  radius: 0.28, halfSegment: 0.27, skin: 0.025,
};
export const cameraConfig = { near: 2.9, far: 9.3, distance: 6.6, pitch: 0.39, minPitch: -0.085, maxPitch: 1.37, sensitivity: 0.003 };
export const mouseSensitivity = { min: 0.25, max: 2, step: 0.05 };
export const profiles = {
  low: { ratio: 0.8, vegetation: 0.38, effects: false },
  medium: { ratio: 1.25, vegetation: 0.7, effects: true },
  high: { ratio: 1.5, vegetation: 1, effects: true },
};
export type Quality = keyof typeof profiles;
