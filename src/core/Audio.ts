import type { Settings } from '../systems/Progress';

const phrase = [64, 67, 69, 67, 62, 64, 67, 0, 60, 64, 67, 71, 69, 67, 64, 0];
const bass = [48, 53, 48, 55];

export class Audio {
  private context?: AudioContext;
  private music?: GainNode;
  private effects?: GainNode;
  private next = 0;
  private beat = 0;
  private unavailable = false;
  constructor(private readonly settings: Settings) {}

  unlock() {
    if (this.unavailable) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.music = this.context.createGain();
        this.effects = this.context.createGain();
        this.music.connect(this.context.destination);
        this.effects.connect(this.context.destination);
      }
      this.apply();
      if (this.context.state !== 'running') void this.context.resume().catch(() => undefined);
    } catch { this.unavailable = true; }
  }
  apply(hidden = false) {
    if (!this.context || !this.music || !this.effects) return;
    const now = this.context.currentTime;
    this.music.gain.setTargetAtTime(!hidden && this.settings.music ? this.settings.volume : 0, now, 0.045);
    this.effects.gain.setTargetAtTime(!hidden && this.settings.effects ? this.settings.fxVolume : 0, now, 0.035);
  }
  private note(bus: GainNode, midi: number, start: number, duration: number, volume: number, shape: OscillatorType) {
    if (!this.context || !midi) return;
    const oscillator = this.context.createOscillator(), envelope = this.context.createGain();
    oscillator.type = shape;
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + 0.035);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope).connect(bus);
    oscillator.start(start); oscillator.stop(start + duration + 0.01);
  }
  update() {
    if (!this.context || this.context.state !== 'running' || !this.music || !this.settings.music || document.hidden) return;
    const now = this.context.currentTime;
    if (this.next < now) this.next = now + 0.03;
    if (this.next > now + 0.24) return;
    this.note(this.music, phrase[this.beat], this.next, 0.74, 0.115, 'sine');
    if (this.beat % 4 === 0) {
      const root = bass[this.beat / 4];
      this.note(this.music, root, this.next, 1.55, 0.09, 'sine');
      this.note(this.music, root + 19, this.next + 0.17, 1.12, 0.024, 'triangle');
    }
    this.beat = (this.beat + 1) % phrase.length;
    this.next += 0.44;
  }
  play(kind: 'gather' | 'quest' | 'splash' | 'jump' | 'bite' | 'crystal' | 'collapse' | 'nibble') {
    if (!this.context || !this.effects || !this.settings.effects || this.context.state !== 'running') return;
    const notes = { gather: [76, 83], quest: [67, 72, 76, 79], splash: [49, 43, 36], jump: [61], bite: [57, 48, 38], crystal: [88, 79], collapse: [43, 39, 36, 33, 31], nibble: [76, 71, 80] }[kind];
    const now = this.context.currentTime;
    notes.forEach((note, i) => this.note(this.effects!, note, now + i * 0.078, 0.28, kind === 'jump' ? 0.045 : 0.11, 'sine'));
  }
}
