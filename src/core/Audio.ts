import { water } from '../content/world';
import type { Settings } from '../systems/Progress';

const fadeTime = 0.26;
const asset = (name: string) => import.meta.env.BASE_URL + 'audio/' + name;

type Cue = Readonly<{
  notes?: readonly number[];
  duration?: number;
  interval?: number;
  gain?: number;
  shape?: OscillatorType;
  noise?: readonly [duration: number, gain: number, frequency: number, endFrequency: number];
}>;

const cues = {
  begin: { notes: [67, 72, 76], duration: 0.20, interval: 0.062, gain: 0.073 },
  ui: { notes: [83], duration: 0.088, gain: 0.067, noise: [0.046, 0.071, 1700, 960] },
  menu: { notes: [72, 76], duration: 0.123, interval: 0.035, gain: 0.049 },
  close: { notes: [76, 72], duration: 0.10, interval: 0.037, gain: 0.046 },
  book: { notes: [74], duration: 0.12, gain: 0.036, noise: [0.17, 0.14, 1800, 710] },
  equip: { notes: [76, 81], duration: 0.092, interval: 0.034, gain: 0.053, noise: [0.065, 0.053, 1500, 650] },
  dialogue: { notes: [72, 76], duration: 0.151, interval: 0.073, gain: 0.063 },
  gather: { notes: [76, 83], duration: 0.23, interval: 0.064, gain: 0.10, noise: [0.096, 0.111, 2100, 820] },
  quest: { notes: [67, 72, 76, 79], duration: 0.29, interval: 0.083, gain: 0.10 },
  reward: { notes: [72, 79, 84], duration: 0.32, interval: 0.082, gain: 0.098 },
  checkpoint: { notes: [67, 74, 79], duration: 0.24, interval: 0.060, gain: 0.067 },
  portal: { notes: [61, 68, 73], duration: 0.30, interval: 0.055, gain: 0.062, noise: [0.29, 0.096, 1020, 360] },
  turf: { noise: [0.092, 0.13, 1150, 590] },
  stone: { notes: [50], duration: 0.065, gain: 0.032, noise: [0.072, 0.17, 2080, 870] },
  jump: { notes: [62, 69], duration: 0.108, interval: 0.045, gain: 0.056, noise: [0.096, 0.097, 750, 970] },
  frog: { notes: [53, 48, 55], duration: 0.16, interval: 0.043, gain: 0.19, shape: 'triangle', noise: [0.16, 0.18, 810, 470] },
  pogo: { notes: [58, 74], duration: 0.114, interval: 0.052, gain: 0.061, shape: 'triangle' },
  land: { notes: [40], duration: 0.13, gain: 0.063, noise: [0.122, 0.20, 740, 285] },
  trip: { notes: [43, 38], duration: 0.167, interval: 0.036, gain: 0.086, noise: [0.19, 0.24, 1100, 310] },
  rise: { noise: [0.18, 0.112, 760, 1450] },
  sink: { notes: [51, 44], duration: 0.18, interval: 0.071, gain: 0.05, noise: [0.20, 0.125, 620, 370] },
  splash: { notes: [57, 45], duration: 0.13, interval: 0.075, gain: 0.065, noise: [0.25, 0.27, 3300, 820] },
  sword: { noise: [0.15, 0.24, 2300, 680] },
  strike: { notes: [65, 44, 54], duration: 0.099, interval: 0.021, gain: 0.22, shape: 'triangle', noise: [0.10, 0.43, 3100, 580] },
  shield: { notes: [64, 52], duration: 0.18, interval: 0.029, gain: 0.086, shape: 'triangle', noise: [0.11, 0.19, 2600, 670] },
  warning: { notes: [51, 55, 59], duration: 0.22, interval: 0.098, gain: 0.17, shape: 'triangle', noise: [0.42, 0.32, 780, 2350] },
  lunge: { notes: [53, 42], duration: 0.18, interval: 0.044, gain: 0.16, noise: [0.26, 0.55, 2400, 410] },
  snap: { notes: [62], duration: 0.068, gain: 0.12, shape: 'triangle', noise: [0.107, 0.38, 3300, 880] },
  bite: { notes: [59, 46, 36], duration: 0.15, interval: 0.046, gain: 0.22, shape: 'triangle', noise: [0.18, 0.49, 3900, 440] },
  crack: { notes: [54, 44], duration: 0.093, interval: 0.033, gain: 0.15, shape: 'triangle', noise: [0.15, 0.38, 1900, 350] },
  crystal: { notes: [87, 92, 78], duration: 0.24, interval: 0.033, gain: 0.095, shape: 'triangle' },
  collapse: { notes: [43, 39, 36, 33, 31], duration: 0.44, interval: 0.10, gain: 0.115, noise: [0.54, 0.25, 460, 140] },
  cast: { notes: [68], duration: 0.11, gain: 0.044, noise: [0.20, 0.17, 1700, 4200] },
  floatLand: { notes: [59], duration: 0.097, gain: 0.063, noise: [0.15, 0.18, 3200, 1020] },
  floatBite: { notes: [76, 71, 80], duration: 0.13, interval: 0.075, gain: 0.076, noise: [0.10, 0.11, 1900, 620] },
  reel: { notes: [68, 72, 67], duration: 0.069, interval: 0.082, gain: 0.068, shape: 'triangle', noise: [0.19, 0.135, 2450, 1300] },
  miss: { notes: [65, 59], duration: 0.18, interval: 0.093, gain: 0.066 },
} as const satisfies Record<string, Cue>;

type CueName = keyof typeof cues;
const recordings = new Map<CueName, { path: string; gain: number }>([
  ['sword', { path: 'sword-swing.mp3', gain: 0.86 }],
  ['floatLand', { path: 'float-fallen.mp3', gain: 0.68 }],
  ['floatBite', { path: 'float-bites.mp3', gain: 0.98 }],
]);
type MusicTrack = { element: HTMLAudioElement; gain: GainNode; volume: number; pending: boolean; pauseAt: number };
const foreground = new Set<CueName>(['frog', 'sword', 'strike', 'shield', 'warning', 'lunge', 'snap', 'bite', 'crystal', 'crack', 'collapse']);

export function riverAmbience(z: number, inCave: boolean) {
  if (inCave) return 0;
  const distance = Math.max(water.north - z, z - water.south, 0);
  const near = Math.max(0, 1 - distance / 19);
  return near * near;
}

export class Audio {
  private context?: AudioContext;
  private music?: GainNode;
  private musicDuck?: GainNode;
  private meadow?: MusicTrack;
  private cave?: MusicTrack;
  private activeTrack?: MusicTrack;
  private effects?: GainNode;
  private ambience?: GainNode;
  private river?: GainNode;
  private forest?: GainNode;
  private readonly cueBuffers = new Map<CueName, AudioBuffer>();
  private noiseBuffer?: AudioBuffer;
  private noiseOffset = 0;
  private riverLevel = -1;
  private forestLevel = -1;
  private inCave = false;
  private hidden = false;
  private unavailable = false;

  constructor(private readonly settings: Settings) {}

  unlock() {
    if (this.unavailable) return;
    try {
      if (!this.context) this.setup(new AudioContext());
      this.apply();
      if (this.context!.state !== 'running') void this.context!.resume().catch(() => undefined);
    } catch { this.unavailable = true; }
  }

  private setup(context: AudioContext) {
    this.context = context;
    this.music = context.createGain();
    this.effects = context.createGain();
    this.musicDuck = context.createGain();
    this.ambience = context.createGain();
    this.river = context.createGain();
    this.forest = context.createGain();
    this.music.gain.value = this.effects.gain.value = this.river.gain.value = this.forest.gain.value = 0;
    this.music.connect(context.destination);
    this.effects.connect(context.destination);
    this.musicDuck.connect(this.music);
    this.ambience.connect(this.effects);
    this.river.connect(this.ambience);
    this.forest.connect(this.ambience);
    this.meadow = this.musicTrack(context, this.musicDuck, 'main-theme.mp3', 0.68);
    this.cave = this.musicTrack(context, this.musicDuck, 'cave-theme.mp3', 0.72);
    this.ambientLoop(context, 'river.mp3', this.river);
    this.ambientLoop(context, 'forest.mp3', this.forest);
    for (const [cue, recording] of recordings) {
      void this.sample(context, recording.path).then(buffer => { if (buffer) this.cueBuffers.set(cue, buffer); });
    }
  }

  private musicTrack(context: AudioContext, output: GainNode, name: string, volume: number): MusicTrack {
    const element = document.createElement('audio'), gain = context.createGain();
    element.preload = 'auto';
    element.loop = true;
    gain.gain.value = 0;
    context.createMediaElementSource(element).connect(gain).connect(output);
    element.src = asset(name);
    return { element, gain, volume, pending: false, pauseAt: Infinity };
  }

  private async sample(context: AudioContext, name: string) {
    try {
      const response = await fetch(asset(name));
      if (response.ok) return await context.decodeAudioData(await response.arrayBuffer());
    } catch { /* Effects can still use their synthesized sounds. */ }
  }

  private ambientLoop(context: AudioContext, name: string, gain: GainNode) {
    void this.sample(context, name).then(buffer => {
      if (!buffer) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
    });
  }

  apply(hidden = document.hidden) {
    this.hidden = hidden;
    if (!this.context || !this.music || !this.effects) return;
    const now = this.context.currentTime;
    this.music.gain.setTargetAtTime(!hidden && this.settings.music ? this.settings.volume : 0, now, 0.045);
    this.effects.gain.setTargetAtTime(!hidden && this.settings.effects ? this.settings.fxVolume : 0, now, 0.035);
    this.mixMusic();
  }

  setCave(inside: boolean) {
    if (this.inCave === inside) return;
    this.inCave = inside;
    this.mixMusic();
  }

  private get wantedTrack() { return this.settings.music && !this.hidden ? (this.inCave ? this.cave : this.meadow) : undefined; }

  private mixMusic() {
    const track = this.wantedTrack, context = this.context;
    if (!context) return;
    if (!track) { this.crossfade(); return; }
    track.pauseAt = Infinity;
    if (track.pending) return;
    if (!track.element.paused) { this.crossfade(track); return; }
    track.pending = true;
    void track.element.play().then(() => {
      track.pending = false;
      if (this.wantedTrack === track) this.crossfade(track);
      else if (this.activeTrack !== track) track.pauseAt = context.currentTime;
    }, () => { track.pending = false; });
  }

  private crossfade(playing?: MusicTrack) {
    if (playing === this.activeTrack || !this.context) return;
    this.activeTrack = playing;
    const now = this.context.currentTime;
    for (const track of [this.meadow, this.cave]) if (track) {
      track.gain.gain.setTargetAtTime(track === playing ? track.volume : 0, now, fadeTime);
      track.pauseAt = track === playing ? Infinity : now + (playing ? 1.25 : 0.26);
    }
  }

  private envelope(start: number, duration: number, attack: number, gain: number) {
    const node = this.context!.createGain();
    node.gain.setValueAtTime(0.0001, start);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    return node;
  }

  private note(bus: GainNode, midi: number, start: number, duration: number, volume: number, shape: OscillatorType, attack = 0.035) {
    if (!this.context || !midi) return;
    const oscillator = this.context.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    const envelope = this.envelope(start, duration, attack, volume);
    oscillator.connect(envelope).connect(bus);
    oscillator.start(start); oscillator.stop(start + duration + 0.01);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }

  private texture(bus: GainNode, start: number, cue: NonNullable<Cue['noise']>, strength: number) {
    const context = this.context!;
    if (!this.noiseBuffer) {
      this.noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = this.noiseBuffer.getChannelData(0);
      let seed = 91731;
      for (let i = 0; i < samples.length; i++) {
        seed = Math.imul(1664525, seed) + 1013904223;
        samples[i] = (seed >>> 0) / 2147483648 - 1;
      }
    }
    const [duration, gain, from, to] = cue;
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    const envelope = this.envelope(start, duration, Math.min(0.025, duration * 0.26), gain * strength);
    source.buffer = this.noiseBuffer;
    filter.type = 'bandpass';
    filter.Q.value = 0.64;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    source.connect(filter).connect(envelope).connect(bus);
    source.start(start, this.noiseOffset, duration);
    this.noiseOffset = (this.noiseOffset + 0.1237) % 0.37;
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  update(riverLevel: number) {
    if (!this.context || this.context.state !== 'running' || !this.river || !this.forest) return;
    const now = this.context.currentTime;
    if (Math.abs(riverLevel - this.riverLevel) > 0.004 || riverLevel === 0 && this.riverLevel > 0) {
      this.riverLevel = riverLevel;
      this.river.gain.setTargetAtTime(riverLevel * 0.70, now, 0.13);
    }
    const forest = this.inCave ? 0 : 0.52 * (1 - 0.34 * riverLevel);
    if (Math.abs(forest - this.forestLevel) > 0.005 || forest === 0 && this.forestLevel > 0) {
      this.forestLevel = forest;
      this.forest.gain.setTargetAtTime(forest, now, 0.19);
    }
    for (const track of [this.meadow, this.cave]) if (track && now >= track.pauseAt) {
      track.element.pause();
      if (track === this.cave && !this.inCave && track.element.currentTime > 0) track.element.currentTime = 0;
      track.pauseAt = Infinity;
    }
  }

  play(kind: CueName, strength = 1) {
    const bus = this.effects;
    if (!this.context || !bus || !this.settings.effects || this.hidden || this.context.state === 'closed') return;
    const cue: Cue = cues[kind], now = this.context.currentTime;
    if (foreground.has(kind)) {
      this.duck(this.ambience, 0.48, now);
      this.duck(this.musicDuck, 0.77, now);
    }
    const clip = this.cueBuffers.get(kind);
    const recording = recordings.get(kind);
    if (clip && recording) {
      const source = this.context.createBufferSource(), gain = this.context.createGain();
      source.buffer = clip;
      gain.gain.value = recording.gain * strength;
      source.connect(gain).connect(bus);
      source.start(now);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      return;
    }
    cue.notes?.forEach((midi, i) => this.note(bus, midi, now + i * (cue.interval ?? 0), cue.duration ?? 0.14,
      (cue.gain ?? 0.07) * strength, cue.shape ?? 'sine', 0.014));
    if (cue.noise) this.texture(bus, now, cue.noise, strength);
  }

  private duck(node: GainNode | undefined, level: number, now: number) {
    if (!node) return;
    node.gain.cancelScheduledValues(now);
    node.gain.setTargetAtTime(level, now, 0.017);
    node.gain.setTargetAtTime(1, now + 0.25, 0.14);
  }
}
