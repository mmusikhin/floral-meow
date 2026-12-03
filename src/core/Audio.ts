import { water } from '../content/world';
import { soundClips } from '../content/soundClips';
import { foleyClips } from '../content/foleyClips';
import { audioMix } from '../content/audioMix';
import type { Settings } from '../systems/Progress';

const fadeTime = 0.26;
const caveFadeTime = 0.09;
const asset = (name: string) => import.meta.env.BASE_URL + 'audio/' + name;

type CueName = keyof typeof soundClips;
type MusicTrack = { element: HTMLAudioElement; gain: GainNode; pending?: Promise<void>; pauseAt: number };
const foreground = new Set<CueName>(['sword', 'strike', 'shield', 'warning', 'lunge', 'snap', 'bite',
  'caveLunge', 'caveBite', 'crystal', 'collapse', 'floatBite', 'catchFish']);
const echoes = new Set<CueName>(['stone', 'caveLunge', 'caveBite', 'crystal', 'trip', 'strike', 'shield', 'jump', 'pogo', 'frog']);
const footsteps = new Set<CueName>(['turf', 'stone', 'wood']);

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
  private cueFilter?: BiquadFilterNode;
  private ambience?: GainNode;
  private river?: GainNode;
  private forest?: GainNode;
  private caveEcho?: DelayNode;
  private recordings?: AudioBuffer;
  private foley?: AudioBuffer;
  private readonly sampleFile = this.fetchRecording('effects.mp3');
  private readonly foleyFile = this.fetchRecording('foley.mp3');
  private readonly takes: Partial<Record<CueName, number>> = {};
  private introPending = false;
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
    const master = context.createDynamicsCompressor();
    master.threshold.value = -12;
    master.knee.value = 12;
    master.ratio.value = 2;
    master.attack.value = 0.008;
    master.release.value = 0.13;
    master.connect(context.destination);
    this.music.connect(master);
    this.effects.connect(master);
    this.cueFilter = context.createBiquadFilter();
    this.cueFilter.type = 'highshelf';
    this.cueFilter.frequency.value = 2800;
    this.cueFilter.gain.value = -4;
    this.cueFilter.connect(this.effects);
    this.caveEcho = context.createDelay(0.15);
    this.caveEcho.delayTime.value = 0.072;
    const echoDamping = context.createBiquadFilter(), echoGain = context.createGain();
    echoDamping.type = 'lowpass';
    echoDamping.frequency.value = 2350;
    echoGain.gain.value = 0.17;
    this.caveEcho.connect(echoDamping).connect(echoGain).connect(this.effects);
    this.musicDuck.connect(this.music);
    this.ambience.connect(this.effects);
    this.river.connect(this.ambience);
    this.forest.connect(this.ambience);
    this.meadow = this.musicTrack(context, this.musicDuck, 'main-theme.mp3');
    this.cave = this.musicTrack(context, this.musicDuck, 'cave-theme.mp3');
    this.ambientLoop(context, 'river.mp3', this.river);
    this.ambientLoop(context, 'forest.mp3', this.forest);
    void this.sampleFile.then(bytes => bytes && context.decodeAudioData(bytes)).then(buffer => {
      this.recordings = buffer;
      if (buffer && this.introPending) this.play('begin');
      this.introPending = false;
    }).catch(() => { this.introPending = false; });
    void this.foleyFile.then(bytes => bytes && context.decodeAudioData(bytes)).then(buffer => {
      this.foley = buffer;
    }).catch(() => undefined);
  }

  private musicTrack(context: AudioContext, output: GainNode, name: string): MusicTrack {
    const element = document.createElement('audio'), gain = context.createGain();
    element.preload = 'auto';
    element.loop = true;
    gain.gain.value = 0;
    context.createMediaElementSource(element).connect(gain).connect(output);
    element.src = asset(name);
    return { element, gain, pauseAt: Infinity };
  }

  private async fetchRecording(name: string) {
    try {
      const response = await fetch(asset(name));
      if (response.ok) return await response.arrayBuffer();
    } catch { /* Audio is optional if the file is unavailable. */ }
  }

  private ambientLoop(context: AudioContext, name: string, gain: GainNode) {
    void this.fetchRecording(name).then(async bytes => {
      if (!bytes) return;
      const buffer = await context.decodeAudioData(bytes);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
    }).catch(() => undefined);
  }

  apply(hidden = document.hidden) {
    this.hidden = hidden;
    if (!this.context || !this.music || !this.effects) return;
    const now = this.context.currentTime;
    this.music.gain.setTargetAtTime(!hidden && this.settings.music ? this.settings.volume : 0, now, 0.045);
    this.effects.gain.setTargetAtTime(!hidden && this.settings.effects ? this.settings.fxVolume : 0, now, 0.035);
    if (hidden) {
      this.crossfade();
      for (const track of [this.meadow, this.cave]) if (track) this.pauseTrack(track);
    } else this.mixMusic();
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
    const pending = track.element.play();
    track.pending = pending;
    void pending.then(() => {
      if (track.pending !== pending) return;
      track.pending = undefined;
      if (this.wantedTrack === track) this.crossfade(track);
      else if (this.activeTrack !== track) this.pauseTrack(track);
    }, () => { if (track.pending === pending) track.pending = undefined; });
  }

  private crossfade(playing?: MusicTrack) {
    if (playing === this.activeTrack || !this.context) return;
    this.activeTrack = playing;
    const now = this.context.currentTime;
    const time = playing === this.cave ? caveFadeTime : fadeTime;
    for (const track of [this.meadow, this.cave]) if (track) {
      const level = track === this.meadow ? audioMix.music.meadow : audioMix.music.cave;
      track.gain.gain.setTargetAtTime(track === playing ? level : 0, now, time);
      track.pauseAt = track === playing ? Infinity : now + (playing ? 1.25 : 0.26);
    }
  }

  private pauseTrack(track: MusicTrack) {
    track.pending = undefined;
    track.element.pause();
    if (track === this.cave && !this.inCave && track.element.currentTime > 0) track.element.currentTime = 0;
    track.pauseAt = Infinity;
  }

  update(riverLevel: number) {
    if (!this.context || this.context.state !== 'running' || !this.river || !this.forest) return;
    const now = this.context.currentTime;
    if (Math.abs(riverLevel - this.riverLevel) > 0.004 || riverLevel === 0 && this.riverLevel > 0) {
      this.riverLevel = riverLevel;
      this.river.gain.setTargetAtTime(riverLevel * audioMix.ambience.river, now, 0.13);
    }
    const forest = this.inCave ? 0 : 1 - 0.53 * riverLevel;
    if (Math.abs(forest - this.forestLevel) > 0.005 || forest === 0 && this.forestLevel > 0) {
      this.forestLevel = forest;
      this.forest.gain.setTargetAtTime(forest * audioMix.ambience.forest, now, 0.19);
    }
    for (const track of [this.meadow, this.cave]) if (track && now >= track.pauseAt) this.pauseTrack(track);
  }

  play(kind: CueName, strength = 1, pan = 0) {
    const context = this.context, bus = this.cueFilter;
    const level = strength * audioMix.effects[kind];
    if (!context || !bus || !this.settings.effects || this.hidden || context.state === 'closed' || level <= 0) return;
    const revised = this.foley && foleyClips[kind];
    const buffer = revised ? this.foley : this.recordings;
    if (!buffer) {
      this.introPending ||= kind === 'begin';
      return;
    }
    const clips = revised ?? soundClips[kind];
    const take = this.takes[kind] ?? 0;
    const [offset, duration] = clips[take % clips.length];
    let source: AudioBufferSourceNode | undefined, gain: GainNode | undefined, panner: StereoPannerNode | undefined;
    const release = () => { source?.disconnect(); gain?.disconnect(); panner?.disconnect(); };
    try {
      const now = context.currentTime;
      source = context.createBufferSource();
      gain = context.createGain();
      source.buffer = buffer;
      const step = footsteps.has(kind);
      if (step) source.playbackRate.value = 0.96 + (take % 5) * 0.02;
      // Smooth the cut points in the shared recording without blunting the cue.
      const length = duration / source.playbackRate.value;
      const attack = Math.min(0.003, length * 0.25);
      const releaseAt = now + length - Math.min(0.009, length * 0.30);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level, now + attack);
      gain.gain.setValueAtTime(level, releaseAt);
      gain.gain.linearRampToValueAtTime(0, now + length);
      source.connect(gain);
      if (pan && typeof context.createStereoPanner === 'function') {
        panner = context.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        gain.connect(panner).connect(bus);
      } else gain.connect(bus);
      if (this.inCave && this.caveEcho && echoes.has(kind)) gain.connect(this.caveEcho);
      source.onended = release;
      source.start(now, offset, duration);
      this.takes[kind] = (take + 1) % (5 * clips.length);
      if (foreground.has(kind) && strength >= 0.58) {
        this.duck(this.ambience, 0.70, now);
        this.duck(this.musicDuck, 0.82, now);
      }
    } catch {
      // Playback can fail during a device change or in a restricted browser. Effects are optional.
      release();
    }
  }

  private duck(node: GainNode | undefined, level: number, now: number) {
    if (!node) return;
    node.gain.cancelScheduledValues(now);
    node.gain.setTargetAtTime(level, now, 0.017);
    node.gain.setTargetAtTime(1, now + 0.25, 0.14);
  }
}
