import { ACESFilmicToneMapping, Vector3, WebGLRenderer } from 'three';
import { Resources } from '../core/Resources';
import { Audio } from '../core/Audio';
import { GameLoop } from '../core/GameLoop';
import { Input } from '../core/Input';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { PlayerController } from '../player/PlayerController';
import { PlayerVisual } from '../player/PlayerVisual';
import { OrbitCamera } from '../player/OrbitCamera';
import { World, distance } from '../world/World';
import { shadow } from '../world/Environment';
import { checkpoints, flowers, gate, meadow, npcs, quests, water, zones } from '../content/world';
import type { NPC } from '../content/types';
import { text } from '../content/strings';
import { fresh, QuestLog, readSave, writeSave } from '../systems/Progress';
import type { Settings } from '../systems/Progress';
import { nearestPoint, nearestTarget } from '../systems/Interaction';
import { UI } from '../ui/UI';
import { playerModel, profiles, shortcuts } from './GameConfig';
import type { Quality } from './GameConfig';

export class Game {
  private readonly ui: UI;
  private readonly renderer: WebGLRenderer;
  private readonly input: Input;
  private readonly loop: GameLoop;
  private readonly player: PlayerController;
  private readonly avatar = new PlayerVisual();
  private readonly camera: OrbitCamera;
  private readonly world: World;
  private readonly audio: Audio;
  private readonly blob = shadow(0, 0, 0.58, 0.41);
  private readonly projected = new Vector3();
  private readonly settings: Settings;
  private log: QuestLog;
  private started = false;
  private time = 0;
  private mapTime = 1;
  private averageFrame = 0;
  private debugVisible = false;
  private readonly debugAllowed = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

  constructor(root: HTMLElement, physics: PhysicsWorld) {
    const save = readSave();
    this.settings = save.settings; this.log = new QuestLog(save.progress);
    this.audio = new Audio(this.settings);
    this.ui = new UI(root, action => this.action(action), (key, value) => this.setting(key, value));
    this.input = new Input(this.ui.surface);
    this.renderer = new WebGLRenderer({ canvas: this.ui.surface, antialias: this.settings.quality !== 'low', powerPreference: 'low-power' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.93;
    const resources = new Resources();
    this.world = new World(physics, resources);
    if (playerModel) void this.avatar.useModel(resources, playerModel);
    this.player = new PlayerController(physics);
    this.camera = new OrbitCamera(physics);
    this.world.scene.add(this.avatar.root, this.blob);
    this.applySave();
    this.applySettings();
    this.loop = new GameLoop(dt => this.simulate(dt), (dt, alpha) => this.render(dt, alpha));
    const onFocus = () => { this.input.clear(); this.loop.reset(); };
    this.ui.surface.onclick = () => {
      if (this.started && this.ui.modal === 'none') {
        this.audio.unlock();
        this.input.lock();
      }
    };
    window.addEventListener('blur', () => {
      onFocus();
      if (this.started && this.ui.modal === 'none') this.pause();
    });
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', () => {
      onFocus(); this.audio.apply(document.hidden);
      if (document.hidden && this.started && this.ui.modal === 'none') this.pause();
    });
    window.addEventListener('resize', this.resize);
    this.ui.surface.addEventListener('webglcontextlost', event => {
      event.preventDefault(); onFocus();
      if (this.ui.modal === 'none') this.pause();
    });
    this.configureDebug();
    this.loop.start();
  }

  private resize = () => {
    const width = this.ui.surface.clientWidth || window.innerWidth;
    const height = this.ui.surface.clientHeight || window.innerHeight;
    this.camera.camera.aspect = width / Math.max(height, 1);
    this.camera.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };
  private save() { writeSave(this.log.progress, this.settings); }
  private applySettings() {
    this.world.setQuality(this.settings.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profiles[this.settings.quality].ratio));
    this.ui.setMusic(this.settings.music);
    this.audio.apply(document.hidden);
    this.resize();
  }
  private setting(key: keyof Settings, value: boolean | number | string) {
    if (key === 'quality' && typeof value === 'string' && Object.hasOwn(profiles, value)) this.settings.quality = value as Quality;
    if ((key === 'music' || key === 'effects') && typeof value === 'boolean') this.settings[key] = value;
    if ((key === 'volume' || key === 'fxVolume') && typeof value === 'number' && Number.isFinite(value)) this.settings[key] = value;
    this.audio.unlock();
    if (key === 'quality') this.applySettings();
    else { this.audio.apply(document.hidden); this.ui.setMusic(this.settings.music); }
    this.save();
  }
  private applySave() {
    this.world.gateOpen(this.log.progress.gates.includes(gate.id), true);
    this.world.applyCollected(this.log.progress.collected);
    this.teleport(this.log.progress.checkpoint);
    this.refreshHud();
  }
  private teleport(id: string) {
    const point = checkpoints.find(point => point.id === id) ?? meadow.checkpoints[0];
    this.player.teleport(point.at[0], point.at[1], point.facing);
    this.camera.reset(this.player.position, point.facing);
  }

  private action(action: string) {
    if (action === 'begin') {
      this.started = true; this.input.enabled = true; this.ui.started(true);
      this.audio.unlock(); this.input.lock();
    } else if (action === 'music') {
      this.setting('music', !this.settings.music);
      if (this.ui.modal === 'pause') this.ui.pause(this.settings);
    } else if (action === 'pause') this.pause();
    else if (action === 'book') this.openBook();
    else if (action === 'close' || action === 'resume') this.close();
    else if (action === 'newGame') this.ui.confirm();
    else if (action === 'cancel') this.pause();
    else if (action === 'reset') {
      this.log = new QuestLog(fresh()); this.applySave(); this.save();
      this.ui.clearToast(); this.ui.fade(0); this.close();
    }
  }
  private freeze() {
    this.input.enabled = false;
    this.input.release();
    this.input.clear();
    this.ui.setPrompt();
  }
  private pause() {
    this.freeze();
    this.ui.pause(this.settings);
  }
  private openBook() {
    this.freeze();
    const collected = this.log.progress.collected;
    this.ui.book(flowers.filter(flower => collected.includes(flower.id)), flowers.length);
  }
  private close() {
    this.ui.close();
    this.input.clear();
    this.input.enabled = this.started;
    if (this.started) this.ui.surface.focus({ preventScroll: true });
  }
  private discuss(npc: NPC) {
    const quest = quests.find(entry => entry.receiver === npc.id && this.log.state(entry) === 'ready')
      ?? quests.find(entry => entry.giver === npc.id && this.log.state(entry) !== 'completed')
      ?? quests.find(entry => entry.receiver === npc.id || entry.giver === npc.id);
    if (!quest) return;
    const state = this.log.state(quest);
    this.freeze();
    this.ui.dialogue(npc.name, npc.role, quest.dialogue[state === 'available' || state === 'locked' ? 'offer' :
      state === 'completed' ? 'complete' : state], state === 'available' ? text.accept : state === 'ready' ? text.deliver : text.continue, () => {
      if (state === 'available' && this.log.accept(quest, npc.id)) {
        this.save(); this.refreshHud(); this.close(); this.audio.play('quest'); return;
      }
      if (state === 'ready' && this.log.deliver(quest, npc.id)) {
        this.world.gateOpen(this.log.progress.gates.includes(gate.id));
        this.save(); this.refreshHud(); this.audio.play('quest');
        this.ui.toast(quest.unlock ? text.gateOpen : text.complete);
        this.ui.dialogue(npc.name, npc.role, quest.dialogue.thanks, text.continue, () => this.close());
        return;
      }
      this.close();
    });
  }

  private simulate(dt: number) {
    if (this.input.take('Key' + shortcuts.music)) this.action('music');
    if (this.input.take('Key' + shortcuts.pause)) {
      if (this.ui.modal === 'none') this.pause();
      else if (this.ui.modal === 'pause') this.close();
      return;
    }
    if (this.input.take('Key' + shortcuts.book)) {
      if (this.ui.modal === 'none') this.openBook();
      else if (this.ui.modal === 'book') this.close();
      return;
    }
    if (this.input.take('Escape')) {
      if (this.ui.modal === 'none') this.pause();
      else if (this.ui.modal === 'confirm') this.pause();
      else this.close();
      return;
    }
    if (!this.started || this.ui.modal !== 'none') return;
    const { x, z, sprint } = this.input.axis();
    const jumped = this.input.take('Space');
    const interact = this.input.take('KeyE');
    const previousState = this.player.state;
    this.player.update(dt, x, z, this.camera.yaw, jumped, sprint);
    const { position, grounded } = this.player;
    if (previousState !== 'jumping' && this.player.state === 'jumping') this.audio.play('jump');
    if (this.player.state === 'drowning' && this.player.transition >= 0.57) {
      this.teleport(this.log.progress.checkpoint); this.player.respawn();
      return;
    }
    if (this.player.canDrown && (position.y < -7 || this.world.inWater(this.player.collider, position, this.player.height))) {
      this.player.drown(); this.audio.play('splash'); return;
    }
    if (this.player.blocked) { this.ui.setPrompt(); return; }
    if (grounded && position.y - this.player.height < 0.15) {
      const zone = this.world.zoneAt(position.z);
      const reached = zone.checkpoints.find(point => point.radius > 0 && (distance(position.x, position.z, point.at) < point.radius
        || point.area && position.z > point.area[0] + 0.1 && position.z < point.area[1] - 0.1));



      if (reached && reached.id !== this.log.progress.checkpoint) {
        this.log.progress.checkpoint = reached.id; this.save(); this.ui.toast(text.checkpoint);
      }
    }
    const target = grounded ? nearestTarget(position.x, position.z, this.player.facing, this.log) : undefined;
    this.ui.setPrompt(target?.type === 'npc' ? text.talk + ' · ' + target.data.name : target ? text.collect : undefined);
    if (!interact || !target) return;
    if (target.type === 'npc') this.discuss(target.data);
    else if (this.player.state !== 'interacting' && this.log.gather(target.data.id)) {
      this.player.interact(); this.world.pick(target.data.id, this.time);
      this.save(); this.refreshHud(); this.audio.play('gather'); this.ui.toast(text.gathered(target.data.kind));
    }
  }

  private refreshHud() {
    const quest = this.log.current;
    if (!quest) this.ui.setObjective(text.wander);
    else {
      const state = this.log.state(quest);
      const npc = npcs.find(npc => npc.id === (state === 'ready' ? quest.receiver : quest.giver));
      if (state === 'available') this.ui.setObjective(text.speak(npc?.name ?? ''));
      else if (state === 'ready') this.ui.setObjective(text.return(npc?.name ?? ''), quest.count + '/' + quest.count);
      else this.ui.setObjective(quest.description, this.log.inventory.count(quest.item) + '/' + quest.count);
    }
    this.mapTime = 1;
  }

  private map() {
    const { x, z } = this.player.position;
    const quest = this.log.current;
    const state = quest && this.log.state(quest);
    const visible = state === 'active' ? flowers.filter(flower => this.log.canGather(flower)) : [];
    const npc = quest && npcs.find(entry => entry.id === (state === 'ready' ? quest.receiver : quest.giver));
    const target = state === 'active' ? nearestPoint(visible, x, z)?.at : npc?.at;
    const markers = visible.length ? visible.map(flower => ({ at: flower.at, type: flower.kind }))
      : npc ? [{ at: npc.at, type: 'npc' as const }] : [];
    const open = this.log.progress.gates.includes(gate.id);
    this.ui.minimap.draw(x, z, this.player.facing, markers, target, open);
    this.ui.setZone(this.world.zoneAt(z).name);
  }

  private render(dt: number, alpha: number) {
    if (document.hidden) return;
    this.time += dt;
    const orbit = this.input.orbit();
    if (this.input.enabled) this.camera.input(orbit.dx, orbit.dy, orbit.zoom);
    this.avatar.update(this.player, dt, this.time, alpha, this.settings.music, !this.started);
    this.blob.position.x = this.avatar.root.position.x; this.blob.position.z = this.avatar.root.position.z;
    this.blob.visible = this.player.state !== 'drowning' && (this.player.position.z >= water.south || this.player.position.z <= water.north);
    const blobScale = Math.max(0.32, 1 - this.avatar.root.position.y * 0.36);
    this.blob.scale.set(0.58 * blobScale, 0.41 * blobScale, 1);
    this.camera.update(this.player.position, dt, false, !this.started);
    this.world.update(dt, this.time);
    this.audio.update();
    const { state, transition } = this.player;
    this.ui.fade(state === 'drowning' ? Math.min(1, transition / 0.57) : state === 'respawning' ? Math.max(0, 1 - transition / 0.32) : 0);
    this.marker();
    this.renderer.render(this.world.scene, this.camera.camera);
    if (!this.ui.surface.dataset.ready) {
      this.ui.surface.dataset.ready = 'true';
      performance.mark('floral:first-frame');
    }
    this.averageFrame += (dt - this.averageFrame) * 0.07;
    this.mapTime += dt;
    if (this.mapTime > 0.083) {
      this.mapTime = 0; this.map();
      if (this.debugVisible) this.updateDebug();
    }
  }
  private marker() {
    const { x, z } = this.player.position;
    const zone = this.world.zoneAt(z);
    const npc = nearestPoint(zone.npcs, x, z);
    if (!npc || this.ui.modal !== 'none' || distance(x, z, npc.at) > 10) { this.ui.npcLabel(); return; }
    this.projected.set(npc.at[0], npc.animal === 'rabbit' ? 2.06 : 1.86, npc.at[1]).project(this.camera.camera);
    const { x: sx, y: sy, z: depth } = this.projected;
    this.ui.npcLabel(depth < 1 && Math.abs(sx) < 0.93 && Math.abs(sy) < 0.95 ? npc.name : undefined,
      (sx * 0.5 + 0.5) * this.ui.surface.clientWidth, (0.5 - sy * 0.5) * this.ui.surface.clientHeight);
  }
  private configureDebug() {
    if (!this.debugAllowed) return;
    const snapshot = () => ({
      x: this.player.position.x, y: this.player.position.y, z: this.player.position.z, yaw: this.camera.yaw,
      state: this.player.state, grounded: this.player.grounded, listening: this.avatar.listening, progress: structuredClone(this.log.progress),
      calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, frameMs: this.averageFrame * 1000,
    });
    Object.assign(window, { floralDebug: {
      snapshot,
      checkpoint: (id: string) => {
        if (!zones.some(zone => this.log.progress.zones.includes(zone.id) && zone.checkpoints.some(entry => entry.id === id))) return false;
        this.teleport(id); return true;
      },
      clearSave: () => this.action('reset'),
      colliders: (visible: boolean) => this.world.setDebug(visible),
    } });
    window.addEventListener('keydown', event => {
      if (event.code !== 'F3' || event.repeat) return;
      event.preventDefault(); this.debugVisible = !this.debugVisible; this.ui.debug.hidden = !this.debugVisible;
    });
  }
  private updateDebug() {
    const avg = this.averageFrame || 1;
    const { calls, triangles } = this.renderer.info.render;
    const p = this.player.position;
    this.ui.debug.textContent = [
      Math.round(1 / avg) + ' FPS · ' + (avg * 1000).toFixed(1) + ' ms',
      calls + ' draw calls · ' + triangles.toLocaleString() + ' tris',
      this.player.state + ' · ' + this.world.zoneAt(p.z).name,
      [p.x, p.y, p.z].map(value => value.toFixed(2)).join(', '),
      'Quest ' + (this.log.progress.active ?? '—'),
    ].join('\n');
  }
}
