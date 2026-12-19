import { water } from '../content/world';
import { summit } from '../content/mountain';
import { soundClips } from '../content/soundClips';
import { foleyClips, foleyVersion, type CueName } from '../content/foleyClips';
import { audioMix } from '../content/audioMix';
import type { Settings } from '../systems/Progress';

const musicFadeOut = 1.5;
const musicFadeIn = 0.35;
const asset = (name: string) => import.meta.env.BASE_URL + 'audio/' + name;

const musicFiles = {
  menu: 'main-menu-theme.mp3', main: 'main-theme.mp3', pip: 'pip-theme.mp3',
  hazel: 'hazel-theme.mp3', cave: 'cave-theme.mp3',
} satisfies Record<keyof typeof audioMix.music, string>;
type Theme = keyof typeof musicFiles;
const originalClips: typeof foleyClips = soundClips;
type MusicRamp = { from: number; to: number; start: number; end: number };
type MusicTrack = { theme: Theme; element: HTMLAudioElement; gain: GainNode; pending?: Promise<void>; ramp?: MusicRamp };
const foreground = new Set<CueName>(['sword', 'strike', 'shield', 'warning', 'lunge', 'snap', 'bite',
  'caveLunge', 'caveBite', 'crystal', 'collapse', 'floatBite', 'catchFish', 'quest', 'bouquet', 'reward']);
const echoes = new Set<CueName>(['stone', 'caveLunge', 'caveBite', 'crystal', 'trip', 'strike', 'shield']);
const footsteps = new Set<CueName>(['turf', 'stone', 'wood']);

export function riverAmbience(z: number, inCave: boolean) {
  if (inCave) return 0;
  const distance = Math.max(water.north - z, z - water.south, 0);
  const near = Math.max(0, 1 - distance / 19);
  return near * near;
}

export function mountainWind(elevation: number) {
  const height = Math.max(0, Math.min(1, (elevation - 2) / (summit.elevation - 2)));
  return height * height * (3 - 2 * height);
}

export class Audio {
  private context?: AudioContext;
  private music?: GainNode;
  private musicDuck?: GainNode;
  private readonly tracks = new Map<Theme, MusicTrack>();
  private theme: Theme = 'menu';
  private restartTheme?: Theme;
  private activeTrack?: MusicTrack;
  private musicRetries = 0;
  private musicRetryAt = 0;
  private awaitingGesture = false;
  private effects?: GainNode;
  private cueFilter?: BiquadFilterNode;
  private rockfallFilter?: BiquadFilterNode;
  private ambience?: GainNode;
  private river?: GainNode;
  private forest?: GainNode;
  private wind?: GainNode;
  private caveEcho?: DelayNode;
  private recordings?: AudioBuffer;
  private foley?: AudioBuffer;
  private readonly sampleFile = this.fetchRecording('effects.mp3');
  private readonly foleyFile = this.fetchRecording('foley.mp3?v=' + foleyVersion);
  private readonly takes: Partial<Record<CueName, number>> = {};
  private pendingCues?: Map<CueName, number> = new Map();
  private riverLevel = -1;
  private forestLevel = -1;
  private windLevel = -1;
  private inCave = false;
  private hidden = false;
  private unavailable = false;

  // Only the dev server needs to retune one-shots that are already playing.
  private readonly liveCues = import.meta.hot ? new Map<GainNode, CueName>() : undefined;

  constructor(private readonly settings: Settings) {
    if (import.meta.hot) {
      import.meta.hot.accept('../content/audioMix', next => {
        if (!next?.audioMix) return;
        const previous = audioMix.music[this.theme];
        Object.assign(audioMix, next.audioMix);
        // Force a new mix even when the player hasn't moved since the edit.
        this.riverLevel = this.forestLevel = this.windLevel = -1;
        if (previous !== audioMix.music[this.theme]) this.mixMusic(true);
        this.liveCues?.forEach((cue, gain) => {
          gain.gain.setTargetAtTime(audioMix.effects[cue], gain.context.currentTime, 0.015);
        });
      });
    }
  }

  unlock() {
    if (this.unavailable) return;
    try {
      if (!this.context) this.setup(new AudioContext());
      this.apply();
      if (this.context!.state !== 'running') void this.context!.resume().catch(() => undefined);
    } catch { this.unavailable = true; }
  }

  get needsGesture() {
    return this.awaitingGesture || this.context?.state === 'suspended';
  }

  private setup(context: AudioContext) {
    this.context = context;
    this.music = context.createGain();
    this.effects = context.createGain();
    this.musicDuck = context.createGain();
    this.ambience = context.createGain();
    this.river = context.createGain();
    this.forest = context.createGain();
    this.wind = context.createGain();
    this.music.gain.value = this.effects.gain.value = this.river.gain.value = this.forest.gain.value = this.wind.gain.value = 0;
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
    // Keep the stone impacts below the kitten's voice.
    this.rockfallFilter = context.createBiquadFilter();
    this.rockfallFilter.type = 'lowpass';
    this.rockfallFilter.frequency.value = 1300;
    this.rockfallFilter.Q.value = -3;
    this.rockfallFilter.connect(this.cueFilter);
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
    this.wind.connect(this.ambience);
    this.ambientLoop(context, 'river.mp3', this.river);
    this.ambientLoop(context, 'forest.mp3', this.forest);
    this.ambientLoop(context, 'mountain-wind.mp3', this.wind);
    void this.sampleFile.then(bytes => bytes && context.decodeAudioData(bytes)).then(buffer => {
      this.recordings = buffer;
    }).catch(() => undefined);
    void this.foleyFile.then(bytes => bytes && context.decodeAudioData(bytes)).then(buffer => {
      this.foley = buffer;
      if (buffer) this.pendingCues?.forEach((strength, kind) => this.play(kind, strength));
    }).catch(() => undefined).finally(() => { this.pendingCues = undefined; });
  }

  private musicTrack(context: AudioContext, output: GainNode, theme: Theme): MusicTrack {
    const element = document.createElement('audio'), gain = context.createGain();
    element.preload = 'auto';
    element.loop = true;
    gain.gain.value = 0;
    context.createMediaElementSource(element).connect(gain).connect(output);
    const track = { theme, element, gain };
    element.addEventListener('error', () => this.musicFailed(track));
    element.src = asset(musicFiles[theme]);
    return track;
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
    if (hidden) this.pauseMusic();
    else this.mixMusic();
  }

  setCave(inside: boolean) {
    this.inCave = inside;
  }

  setTheme(theme: Theme, restart = false) {
    if (this.theme === theme && !restart) return;
    this.theme = theme;
    this.musicRetries = this.musicRetryAt = 0;
    this.awaitingGesture = false;
    this.restartTheme = restart ? theme : undefined;
    const track = this.tracks.get(theme);
    if (track && track !== this.activeTrack) track.element.currentTime = 0;
    this.mixMusic();
  }

  private get wantedTheme() {
    return this.settings.music && !this.hidden && audioMix.music[this.theme] > 0 ? this.theme : undefined;
  }

  private mixMusic(retune = false) {
    const theme = this.wantedTheme, context = this.context;
    if (!context || !this.musicDuck) return;
    let track = theme && this.tracks.get(theme);
    if (theme && !track) {
      // Prepare the next recording while the current one fades.
      track = this.musicTrack(context, this.musicDuck, theme);
      this.tracks.set(theme, track);
    }

    const active = this.activeTrack;
    if (active) {
      if (active === track && this.restartTheme !== theme) {
        if (retune || active.ramp?.to === 0) this.rampMusic(active, audioMix.music[active.theme], retune ? 0.08 : musicFadeIn);
        return;
      }
      if (active.pending) this.pauseMusic();
      else {
        if (active.ramp?.to !== 0) this.rampMusic(active, 0, retune && active.theme === this.theme ? 0.08 : musicFadeOut);
        return;
      }
    }

    if (!track) return;
    this.musicRetryAt = 0;
    this.awaitingGesture = false;
    // A failed preload leaves the element unusable until its source is reloaded.
    if (track.element.error) track.element.load();
    if (this.restartTheme === theme) {
      track.element.currentTime = 0;
      this.restartTheme = undefined;
    }
    this.activeTrack = track;
    const pending = track.element.play();
    track.pending = pending;
    void pending.then(() => {
      if (track.pending !== pending) return;
      track.pending = undefined;
      this.musicRetries = 0;
      this.rampMusic(track, audioMix.music[track.theme], musicFadeIn);
    }, error => {
      if (track.pending === pending) this.musicFailed(track, error?.name === 'NotAllowedError');
    });
  }

  private musicFailed(track: MusicTrack, needsGesture = false) {
    // Both play() and the media error event can report the same failure.
    if (this.activeTrack !== track) return;
    this.pauseMusic();
    if (this.wantedTheme !== track.theme) {
      this.mixMusic();
    } else if (needsGesture) {
      this.awaitingGesture = true;
    } else if (this.musicRetries < 2) {
      this.musicRetryAt = this.context!.currentTime + (this.musicRetries++ === 0 ? 0.3 : 1.5);
    }
  }

  private rampMusic(track: MusicTrack, to: number, duration: number) {
    const start = this.context!.currentTime;
    const end = start + duration;
    const ramp = track.ramp;
    const progress = ramp ? Math.min(1, (start - ramp.start) / (ramp.end - ramp.start)) : 0;
    const from = ramp ? ramp.from + (ramp.to - ramp.from) * progress : 0;
    const gain = track.gain.gain;
    gain.cancelScheduledValues(start);
    gain.setValueAtTime(from, start);
    gain.linearRampToValueAtTime(to, end);
    track.ramp = { from, to, start, end };
  }

  private pauseMusic() {
    const track = this.activeTrack;
    if (!track) return;
    this.activeTrack = undefined;
    track.pending = undefined;
    track.element.pause();
    if (track.theme !== this.theme && track.element.currentTime > 0) track.element.currentTime = 0;
    const now = this.context!.currentTime;
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setValueAtTime(0, now);
    track.ramp = undefined;
  }

  update(riverLevel: number, elevation = 0) {
    if (!this.context || this.context.state !== 'running' || !this.river || !this.forest || !this.wind) return;
    const now = this.context.currentTime;
    const outdoors = !this.inCave && this.theme !== 'menu';
    if (!outdoors) riverLevel = 0;
    if (Math.abs(riverLevel - this.riverLevel) > 0.004 || riverLevel === 0 && this.riverLevel > 0) {
      this.riverLevel = riverLevel;
      this.river.gain.setTargetAtTime(riverLevel * audioMix.ambience.river, now, 0.13);
    }
    const wind = outdoors ? mountainWind(elevation) : 0;
    const forest = outdoors ? (1 - 0.53 * riverLevel) * (1 - 0.96 * wind) : 0;
    if (Math.abs(forest - this.forestLevel) > 0.005 || forest === 0 && this.forestLevel > 0) {
      this.forestLevel = forest;
      this.forest.gain.setTargetAtTime(forest * audioMix.ambience.forest, now, 0.19);
    }
    if (Math.abs(wind - this.windLevel) > 0.005 || wind === 0 && this.windLevel > 0) {
      this.windLevel = wind;
      this.wind.gain.setTargetAtTime(wind * audioMix.ambience.wind, now, 0.28);
    }
    if (this.musicRetryAt && now >= this.musicRetryAt) {
      this.musicRetryAt = 0;
      this.mixMusic();
    }
    const ramp = this.activeTrack?.ramp;
    if (ramp?.to === 0 && now >= ramp.end) {
      this.pauseMusic();
      this.mixMusic();
    }
  }

  play(kind: CueName, strength = 1, pan = 0, stepRate = 1) {
    const context = this.context, bus = kind === 'collapse' ? this.rockfallFilter : this.cueFilter;
    const volume = audioMix.effects[kind];
    if (!context || !bus || !this.settings.effects || this.hidden || context.state === 'closed' || strength * volume <= 0) return;
    // Keep UI confirmations during decoding, but never replay a stale hover or a legacy gift sound.
    if (kind === 'hint' && context.state !== 'running') return;
    if (!this.foley && (kind === 'ui' || kind === 'reward' || kind === 'catchFish' || kind === 'quest' || kind === 'bouquet' || kind === 'meow')) {
      this.pendingCues?.set(kind, strength);
      return;
    }
    const revised = this.foley && foleyClips[kind];
    const buffer = revised ? this.foley : this.recordings;
    const clips = revised ?? originalClips[kind];
    if (!buffer || !clips) return;
    const take = this.takes[kind] ?? 0;
    const [offset, duration] = clips[take % clips.length];
    let source: AudioBufferSourceNode | undefined, gain: GainNode | undefined, panner: StereoPannerNode | undefined;
    let trim: GainNode | undefined;
    const release = () => {
      if (trim) { this.liveCues?.delete(trim); trim.disconnect(); }
      source?.disconnect(); gain?.disconnect(); panner?.disconnect();
    };
    try {
      const now = context.currentTime;
      source = context.createBufferSource();
      gain = context.createGain();
      source.buffer = buffer;
      // Separate editable volume from the attack/release envelope in development.
      if (this.liveCues) {
        trim = context.createGain();
        trim.gain.value = volume;
        this.liveCues.set(trim, kind);
        source.connect(trim).connect(gain);
      } else source.connect(gain);
      const level = trim ? strength : strength * volume;
      const step = footsteps.has(kind);
      if (step) source.playbackRate.value = stepRate * (0.96 + (take % 5) * 0.02);
      // Smooth the cut points in the shared recording without blunting the cue.
      const length = duration / source.playbackRate.value;
      const attack = Math.min(0.003, length * 0.25);
      const releaseAt = now + length - Math.min(0.009, length * 0.30);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level, now + attack);
      gain.gain.setValueAtTime(level, releaseAt);
      gain.gain.linearRampToValueAtTime(0, now + length);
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
