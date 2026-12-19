import { ACESFilmicToneMapping, MathUtils, Vector3, WebGLRenderer } from 'three';
import { Resources } from '../core/Resources';
import { Audio, riverAmbience } from '../core/Audio';
import { GameLoop } from '../core/GameLoop';
import { Input } from '../core/Input';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import { PlayerController } from '../player/PlayerController';
import { PlayerVisual } from '../player/PlayerVisual';
import { OrbitCamera } from '../player/OrbitCamera';
import { World, distance } from '../world/World';
import { shadow } from '../world/Environment';
import { checkpoints, farBank, flowers, glade, gladeEntry, npcs, quests, nearBank, reachedCheckpoint, riverBankAt, start, summitQuest, water } from '../content/world';
import type { Achievement } from '../content/achievements';
import type { NPC, Point } from '../content/types';
import { accessoryChoices, flowerSlot, rewardGroups, rodSlot, slotKeys } from '../content/equipment';
import { caveEntry, caveExitTurn, caveMouth, caveOpeningZ, caveReturn, entersCaveOpening, forestPosition } from '../content/cave';
import { insideSummitOpening, summit, summitDropAt } from '../content/mountain';
import { CaveChallenge } from '../systems/CaveChallenge';
import { findCastTarget, Fishing } from '../systems/Fishing';
import { FishingVisual } from '../world/FishingVisual';
import type { Equipment } from '../content/equipment';
import { text } from '../content/strings';
import { fresh, QuestLog, readSave, writeSave } from '../systems/Progress';
import type { Settings } from '../systems/Progress';
import { nearestPoint, nearestTarget } from '../systems/Interaction';
import { UI } from '../ui/UI';
import type { Action } from '../ui/UI';
import type { Marker } from '../ui/Minimap';
import { mouseSensitivity, playerModel, profiles, shortcuts, STEP, tripTiming } from './GameConfig';
import type { Quality } from './GameConfig';

const riverDrowning = { fadeStart: 0.12, duration: 0.57 };
const stoneDrowning = { fadeStart: 0, duration: 0.38 };
const collapseTiming = { dropAt: summitDropAt, fadeStart: summitDropAt + 0.56, fadeEnd: summitDropAt + 1.04, enterAt: summitDropAt + 1.14 };
const repeatFallTiming = { dropAt: 0, fadeStart: 0, fadeEnd: 0.52, enterAt: 0.62 };
const caveArrivalHold = 2;
const caveArrivalFadeTime = 0.36;

export class Game {
  private readonly ui: UI;
  private readonly renderer: WebGLRenderer;
  private readonly input: Input;
  private readonly loop: GameLoop;
  private readonly player: PlayerController;
  private readonly avatar = new PlayerVisual();
  private readonly cave = new CaveChallenge();
  private readonly fishing = new Fishing();
  private readonly fishingVisual = new FishingVisual();
  private readonly rodTip = new Vector3();
  private readonly cameraPoint = new Vector3();
  private summitFall: { elapsed: number; y: number; speed: number; breaksFloor: boolean; timing: typeof collapseTiming } | null = null;
  private caveArrivalRemaining = 0;
  private insideCave = false;
  private riverBank = nearBank;
  private drowning = riverDrowning;
  private readonly camera: OrbitCamera;
  private readonly world: World;
  private readonly audio: Audio;
  private readonly blob = shadow(0, 0, 0.58, 0.41);
  private readonly daylightShadow = this.blob.material;
  private readonly caveShadow = this.daylightShadow.clone();
  private readonly projected = new Vector3();
  private meeting?: NPC;
  private questMarkers: Marker[] = [];
  private readonly settings: Settings;
  private log: QuestLog;
  private hasSave: boolean;
  private started = false;
  private selectedSlot = 0;
  private restorePointerLock = false;
  private time = 0;
  private mapTime = 1;
  private averageFrame = 0;
  private sinceContact = 1;
  private readonly lastFooting = new Vector3();
  private debugVisible = false;
  private failed = false;
  private readonly debugAllowed = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

  constructor(root: HTMLElement, physics: PhysicsWorld, private readonly onReady: () => void, onError: (cause: unknown) => void) {
    const save = readSave();
    this.settings = save.settings; this.log = new QuestLog(save.progress);
    this.hasSave = save.hasSave;
    this.audio = new Audio(this.settings);
    this.ui = new UI(root, action => this.action(action), (key, value) => this.setting(key, value),
      index => { if (this.input.enabled) this.selectSlot(index, true); },
      cue => this.audio.play(cue, cue === 'meow' ? 1 / 1.5 : 1));
    this.input = new Input(this.ui.surface, code => this.handleShortcut(code),
      () => this.heldItem === 'sword' || this.heldItem === 'rod' && this.fishing.phase === 'bite');
    this.renderer = new WebGLRenderer({ canvas: this.ui.surface, antialias: this.settings.quality !== 'low', powerPreference: 'low-power' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.99;
    const resources = new Resources();
    this.world = new World(physics, resources);
    if (playerModel) void this.avatar.useModel(resources, playerModel);
    this.player = new PlayerController(physics, this.world.moveRiverStones.bind(this.world));
    this.camera = new OrbitCamera(this.world.cameraObstacles);
    this.caveShadow.color.setHex(0x100d17);
    this.caveShadow.opacity = 0.82;
    this.caveShadow.toneMapped = false;
    this.caveShadow.fog = false;
    this.world.scene.add(this.avatar.root, this.blob, this.fishingVisual.root);
    this.applySave();
    this.applySettings();
    this.ui.mainMenu(this.hasSave);
    this.loop = new GameLoop(dt => this.simulate(dt), (dt, alpha) => this.render(dt, alpha), cause => {
      this.failed = true;
      this.input.enabled = false; this.input.release(); this.input.clear();
      this.audio.apply(true);
      onError(cause);
    });
    const onFocus = () => { this.input.clear(); this.loop.reset(); };
    this.ui.surface.onclick = () => {
      if (this.input.enabled) {
        this.audio.unlock();
        this.input.lock();
      }
    };
    window.addEventListener('blur', () => {
      onFocus();
      if (!this.failed && this.started && this.ui.modal === 'none') this.pause();
    });
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', () => {
      onFocus(); this.audio.apply(this.failed || document.hidden);
      if (!this.failed && this.started && document.hidden && this.ui.modal === 'none') this.pause();
    });
    window.addEventListener('resize', this.resize);
    this.ui.surface.addEventListener('webglcontextlost', event => {
      event.preventDefault(); this.loop.stop(); onFocus();
      if (this.started && this.ui.modal === 'none') this.pause();
    });
    this.ui.surface.addEventListener('webglcontextrestored', () => {
      if (!this.failed) this.loop.start();
    });
    this.configureDebug();
    this.loop.start();
    const unlockMusic = () => {
      if (!this.failed && (!this.started || this.audio.needsGesture)) this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockMusic);
    window.addEventListener('keydown', unlockMusic);
    this.audio.unlock();
  }

  private resize = () => {
    const width = this.ui.surface.clientWidth || window.innerWidth;
    const height = this.ui.surface.clientHeight || window.innerHeight;
    this.camera.camera.aspect = width / Math.max(height, 1);
    this.camera.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };
  private save() { writeSave(this.hasSave ? this.log.progress : null, this.settings); }
  private award(id: Achievement) {
    if (!this.log.unlock(id)) return false;
    this.save();
    this.ui.achievement(id);
    return true;
  }
  private applySettings() {
    this.world.setQuality(this.settings.quality);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profiles[this.settings.quality].ratio));
    this.ui.setMusic(this.settings.music);
    this.audio.apply(document.hidden);
    this.resize();
  }
  private setting(key: keyof Settings, value: boolean | number | string) {
    if (key === 'sensitivity' && typeof value === 'number' && Number.isFinite(value)) {
      this.settings.sensitivity = MathUtils.clamp(value, mouseSensitivity.min, mouseSensitivity.max);
      this.save();
      return;
    }
    if (key === 'quality' && typeof value === 'string' && Object.hasOwn(profiles, value)) this.settings.quality = value as Quality;
    if ((key === 'music' || key === 'effects') && typeof value === 'boolean') this.settings[key] = value;
    if ((key === 'volume' || key === 'fxVolume') && typeof value === 'number' && Number.isFinite(value)) this.settings[key] = MathUtils.clamp(value, 0, 1);
    this.audio.unlock();
    if (key === 'quality') this.applySettings();
    else { this.audio.apply(document.hidden); this.ui.setMusic(this.settings.music); }
    // The capture-phase click on this checkbox happened while effects were still muted.
    if (key === 'effects' && value === true) this.audio.play('ui');
    this.save();
  }
  private get heldItem(): Equipment | null {
    if (this.selectedSlot === rodSlot && this.log.hasRod) return 'rod';
    return this.log.progress.rewards[this.selectedSlot] ?? null;
  }
  private syncInventory() {
    this.ui.setInventory([...this.log.progress.rewards, this.log.hasRod ? 'rod' : null],
      this.selectedSlot, this.log.inventory.flowers, this.log.hasRod);
  }
  private selectSlot(index: number, fromControl = false) {
    if (this.fishing.phase === 'reeling' || fromControl && this.insideCave && this.player.blocked) return;
    if (this.selectedSlot !== index) this.player.attackTimer = 0;
    this.selectedSlot = index;
    if (this.heldItem !== 'rod') this.fishing.cancel();
    this.syncInventory();
  }
  private applySave() {
    this.summitFall = null;
    this.riverBank = nearBank;
    this.drowning = riverDrowning;
    this.selectedSlot = 0;
    this.world.reset();
    this.world.applyCollected(this.log.progress.collected);
    this.teleport(this.log.progress.checkpoint);
    this.refreshHud();
  }
  private teleport(id: string, arrival?: { at: Point; facing: number }, feet?: number) {
    const point = checkpoints.find(point => point.id === id) ?? start;
    this.caveArrivalRemaining = 0;
    this.sinceContact = 1;
    this.insideCave = id === caveEntry.id;
    this.blob.material = this.insideCave ? this.caveShadow : this.daylightShadow;
    this.blob.renderOrder = this.insideCave ? 1 : 0;
    this.audio.setCave(this.insideCave);
    this.syncMusic();
    this.cave.reset();
    this.ui.setPrompt();
    this.fishing.cancel();
    if (!arrival) this.input.clear();
    this.world.setCave(this.insideCave, this.log.progress.expedition !== 'sealed');
    this.camera.setObstacles(this.world.cameraObstacles);
    const at = arrival?.at ?? point.at;
    if (!this.insideCave) this.riverBank = riverBankAt(at[1]) ?? this.riverBank;
    this.world.streamAt(...at);
    const height = feet ?? point.elevation;
    const facing = arrival?.facing ?? point.facing;
    this.player.teleport(at[0], at[1], facing, height === undefined ? undefined : height + this.player.height + 0.065);
    this.avatar.resetMotion();
    if (arrival) this.camera.turnThroughOpening(this.player.position, this.insideCave ? -caveExitTurn : caveExitTurn);
    else this.camera.reset(this.player.position, facing, point.cameraPitch);
  }

  private action(action: Action) {
    const modal = this.ui.modal;
    if (action === 'continueGame' && !this.started && this.hasSave && modal === 'none') {
      this.begin();
    } else if (action === 'music') {
      this.setting('music', !this.settings.music);
    } else if (action === 'pause') this.pause();
    else if (action === 'book') this.openBook();
    else if (action === 'close' && (modal === 'dialogue' || modal === 'book' || modal === 'catch')
      || action === 'resume' && modal === 'pause') this.close(true);
    else if (action === 'mainMenu' && this.started && modal === 'pause') this.returnToMenu();
    else if (action === 'newGame' && (modal === 'pause' || !this.started && modal === 'none')) {
      if (this.hasSave) this.ui.confirm();
      else this.reset();
    } else if (action === 'cancel' && modal === 'confirm') {
      if (this.started) this.pause();
      else this.close();
    }
    else if (action === 'reset' && modal === 'confirm') this.reset();
  }
  private syncMusic(restart = false) {
    const { expedition, active, completed } = this.log.progress;
    const theme = !this.started ? 'menu' : this.insideCave ? 'cave' : expedition === 'escaped' ? 'main'
      : active === summitQuest.id ? 'hazel'
        : active === 'blue-flowers' || completed.includes('blue-flowers') ? 'pip' : 'main';
    this.audio.setTheme(theme, restart);
  }
  private begin(restart = false) {
    this.started = this.hasSave = true;
    this.input.enabled = true;
    this.ui.started(true);
    this.syncMusic(restart);
    this.audio.unlock();
    this.save();
    if (this.log.pendingReward >= 0 || this.log.hazelComplete && !this.log.hasRod) {
      this.freeze();
      this.restorePointerLock = true;
      if (this.log.pendingReward >= 0) this.showReward();
      else this.showHazelReward();
    } else {
      this.input.lock();
      this.award('story-complete');
    }
  }
  private returnToMenu() {
    this.save();
    this.started = false;
    this.close();
    this.ui.clearToast(); this.ui.clearAchievements(); this.ui.fade(0);
    this.ui.mainMenu(this.hasSave);
    this.syncMusic();
  }
  private reset() {
    this.log = new QuestLog(fresh()); this.applySave();
    this.ui.clearToast(); this.ui.clearAchievements(); this.ui.fade(0); this.close();
    this.begin(true);
  }
  private freeze() {
    if (this.ui.modal === 'none') this.restorePointerLock = this.input.hasMouseLook;
    this.player.halt();
    if (this.fishing.phase !== 'reeling') this.fishing.cancel();
    this.input.enabled = false;
    this.input.release();
    this.input.clear();
    this.ui.setPrompt();
  }
  private pause() {
    if (this.summitFall || (this.ui.modal !== 'none' && this.ui.modal !== 'confirm')) return;
    this.freeze();
    this.ui.pause(this.settings, this.started);
  }
  private openBook() {
    if (!this.log.hasRod || !this.started || this.summitFall || (this.ui.modal !== 'none' && this.ui.modal !== 'catch')) return;
    this.audio.play('book');
    if (this.ui.modal === 'none') this.freeze();
    this.ui.book(this.log.progress.fish);
  }
  private handleShortcut(code: string) {
    const modal = this.ui.modal;
    if (code === shortcuts.pause) {
      if (modal === 'pause' || modal === 'none' && !this.summitFall) {
        this.audio.play('ui');
        if (modal === 'pause') this.close(true);
        else this.pause();
      }
      return true;
    }
    if (this.summitFall || modal === 'none' || modal === 'reward') return false;
    if (modal === 'confirm') {
      if (code !== 'Escape') return false;
      this.audio.play('ui');
      this.action('cancel');
      return true;
    }
    if (modal === 'catch' && code === 'Key' + shortcuts.book) {
      this.openBook();
      return true;
    }
    const toggle = modal === 'dialogue' ? 'KeyE' : modal === 'book' ? 'Key' + shortcuts.book : undefined;
    if (code !== 'Escape' && code !== toggle) return false;
    this.audio.play('ui');
    this.close(true);
    return true;
  }
  private close(fromGesture = false) {
    const relock = fromGesture && (this.restorePointerLock || this.ui.modal === 'pause');
    this.restorePointerLock = false;
    this.ui.close();
    this.input.clear();
    this.input.enabled = this.started;
    if (!this.started) return;
    // Restore the lock in the same event that closed the modal.
    if (relock || document.activeElement === document.body) this.ui.surface.focus({ preventScroll: true });
    if (relock) this.input.restoreLock();
  }
  private discuss(npc: NPC) {
    const quest = quests.find(entry => this.log.canDeliver(entry, npc.id))
      ?? quests.find(entry => entry.giver === npc.id && this.log.state(entry) !== 'completed')
      ?? quests.find(entry => entry.receiver === npc.id || entry.giver === npc.id);
    if (!quest) return;
    const state = this.log.state(quest);
    const deliverable = this.log.canDeliver(quest, npc.id);
    this.audio.play('dialogue');
    this.freeze();
    const dialogue = quest.dialogue;
    if (state === 'available') {
      this.ui.dialogue(npc, dialogue.intro.line, dialogue.intro.answers.map(answer => ({
        label: answer.label,
        action: () => this.ui.dialogue(npc, answer.reply, answer.followUp.map(followUp => ({
          label: followUp.label,
          action: () => this.ui.dialogue(npc, followUp.reply + '\n\n' + dialogue.offer, [{
            label: text.accept,
            action: () => {
              if (this.log.accept(quest, npc.id)) {
                this.syncMusic();
                this.save(); this.refreshHud(); this.audio.play('quest');
              }
              this.close(true);
            },
          }]),
        }))),
      })));
      return;
    }
    const message = state === 'locked' ? dialogue.locked ?? dialogue.offer
      : dialogue[state === 'completed' ? 'complete' : state];
    this.ui.dialogue(npc, message, [{
      label: deliverable ? text.deliver : text.continue,
      action: () => {
        if (deliverable && this.log.deliver(quest, npc.id)) {
          if (quest.id === 'blue-flowers') this.award('clean-glade');
          this.save(); this.refreshHud();
          if (this.log.pendingReward >= 0) this.showReward();
          else {
            this.audio.play('turnIn');
            this.showHazelReward();
          }
        } else this.close(true);
      },
    }]);
  }

  private showHazelReward() {
    if (!this.log.progress.accessory) {
      const hazel = npcs.find(npc => npc.id === summitQuest.receiver)!;
      this.ui.reward(hazel, summitQuest.dialogue.thanks, accessoryChoices, accessory => {
        if (!this.log.chooseAccessory(accessory)) return;
        this.audio.play('reward');
        this.save();
        this.showHazelReward();
      }, 'Choose an accessory');
      return;
    }
    this.ui.fishingKit(() => {
      if (!this.log.claimFishingKit()) return;
      this.audio.play('reward');
      this.selectSlot(rodSlot);
      if (!this.award('story-complete')) this.save();
      this.refreshHud();
      this.close(true);
    });
  }

  private showReward() {
    const slot = this.log.pendingReward;
    const group = rewardGroups[slot];
    const quest = quests.find(entry => entry.id === group.quest)!;
    const npc = npcs.find(entry => entry.id === quest.receiver)!;
    this.ui.reward(npc, quest.dialogue.thanks, group.items, item => {
      if (!this.log.chooseReward(item)) return;
      this.audio.play('reward');
      this.selectSlot(slot);
      if (!this.award('story-complete')) this.save();
      this.refreshHud();
      if (this.log.pendingReward >= 0) this.showReward();
      else if (this.log.hazelComplete && !this.log.hasRod) this.showHazelReward();
      else {
        this.close(true);
        this.ui.toast(quest.id === 'yellow-flowers' ? text.pipUnlocked : text.hazelUnlocked);
      }
    });
  }

  private startCollapse() {
    if (!this.log.enterCave()) return;
    this.award('summit');
    this.startSummitFall(true);
    this.world.setCave(false, true);
    this.save();
    this.audio.play('crack');
  }

  private startSummitFall(breaksFloor: boolean) {
    this.questMarkers = [];
    this.summitFall = {
      elapsed: 0, y: this.player.position.y, speed: breaksFloor ? 1.65 : Math.max(0.66, -this.player.velocity.y),
      breaksFloor, timing: breaksFloor ? collapseTiming : repeatFallTiming,
    };
    this.player.halt();
    this.fishing.cancel();
    this.input.enabled = false;
    this.input.clear();
    this.ui.setPrompt();
    if (!breaksFloor) this.audio.setTheme('cave');
  }

  private advanceSummitFall(dt: number) {
    const sequence = this.summitFall!;
    const { timing, breaksFloor, speed } = sequence;
    const previous = sequence.elapsed;
    sequence.elapsed += dt;
    if (previous < timing.fadeStart && sequence.elapsed >= timing.fadeStart) this.audio.setTheme('cave');
    this.player.previous.copy(this.player.position);
    const drop = Math.max(0, sequence.elapsed - timing.dropAt);
    if (breaksFloor && drop > 0 && previous <= timing.dropAt) {
      this.ui.toast('The summit is crumbling!');
      this.audio.play('collapse');
    }
    // Let the loudest stones pass before the single, unpitched Meow.mp3.
    const meowAt = timing.dropAt + (breaksFloor ? 0.65 : 0);
    if (previous <= meowAt && sequence.elapsed > meowAt) this.audio.play('meow', 0.55);
    this.player.position.y = sequence.y - drop * (speed + drop * 8.7);
    if (drop > 0) {
      this.player.state = 'falling';
      this.player.grounded = false;
      this.player.velocity.y = -speed - drop * 17.4;
    }
    if (sequence.elapsed < timing.enterAt) return;
    this.summitFall = null;
    this.arriveFromSummit(sequence.elapsed - timing.fadeEnd);
  }

  private arriveFromSummit(darkElapsed: number) {
    this.ui.fade(1, true);
    this.teleport(caveEntry.id, undefined, 2.35);
    this.selectSlot(flowerSlot);
    this.player.dropProne(5.6);
    this.input.enabled = this.started;
    this.audio.play('portal');
    this.caveArrivalRemaining = caveArrivalHold + caveArrivalFadeTime - darkElapsed;
    this.refreshHud();
    this.ui.toast(text.caveRules, 6500);
  }

  private tickCave(dt: number, descending: boolean, swordFacing?: number) {
    if (this.player.blocked && !this.cave.attack) return;
    const { x, y, z } = this.player.position;
    const event = this.cave.step(dt, x, z, y - this.player.height, descending, swordFacing);
    if (swordFacing !== undefined && (event === 'attack' && this.cave.touchedCrystal < 0
      || this.world.swing(this.player.position, y - this.player.height, swordFacing, this.player.collider))) this.audio.play('strike');
    if (event === 'attack') {
      if (this.cave.touchedCrystal >= 0) this.audio.play('crystal');
      this.audio.play('caveLunge');
    } else if (event === 'eaten') {
      if (this.log.progress.expedition === 'trapped' && this.log.failRun('clean-cave')) this.save();
      this.player.eaten();
      this.input.clear();
      this.audio.play('caveBite');
      this.audio.play('meow');
      this.ui.toast('Caught! Back at the start of the cave.');
    } else if (event === 'exit') {
      const firstExit = this.log.escapeCave();
      const out = forestPosition(x - 0.56, MathUtils.clamp(z, caveOpeningZ - 0.80, caveOpeningZ + 0.80));
      this.teleport(caveMouth.id, { at: out, facing: this.player.facing + caveExitTurn });
      this.audio.play('portal');
      if (firstExit) {
        this.award('clean-cave');
        this.save();
      }
      this.refreshHud();
      if (firstExit) this.ui.toast('You found the way out. Return to Hazel.');
    }
  }

  private updateFishing(dt: number, item: Equipment | null, click: boolean) {
    if (item !== 'rod') return;
    if (this.fishing.phase === 'reeling') {
      const caught = this.fishing.hooked;
      if (this.fishing.step(dt) !== 'retrieved') return 'Reeling in…';
      if (caught) {
        this.ui.clearToast();
        this.audio.play('catchFish');
        this.freeze();
        this.ui.catchFish(caught, this.log.progress.fish.find(entry => entry.id === caught.id)!.count);
      }
      return;
    }
    const { x, z } = this.player.position;
    if (this.fishing.phase !== 'idle') {
      if (!this.player.grounded || Math.hypot(x - this.fishing.bank[0], z - this.fishing.bank[1]) > 0.68) {
        this.fishing.cancel();
        return;
      }
      if (click && this.fishing.phase !== 'casting') {
        this.player.halt();
        const caught = this.fishing.reel();
        if (caught) {
          this.log.recordFish(caught.id);
          this.award('first-fish');
          if (caught.rarity === 'legendary') this.award('legendary-fish');
          this.save();
          this.ui.clearToast();
        }
        this.audio.play('reel');
        if (caught) this.audio.play('catchSplash');
        else this.ui.toast('Reeled in too soon.');
        return 'Reeling in…';
      }
      const event = this.fishing.step(dt);
      if (event === 'landed') this.audio.play('floatLand');
      else if (event === 'bite') {
        this.audio.play('floatBite');
        this.ui.toast('A bite! Left-click now.');
      } else if (event === 'missed') {
        this.player.halt();
        this.ui.toast('The fish slipped away.');
        return 'Reeling in…';
      }
    } else if (this.player.grounded) {
      const target = findCastTarget([x, z], this.player.facing);
      if (!target) return;
      if (!click) return 'Cast the line';
      this.player.facing = Math.atan2(target[0] - x, target[1] - z);
      this.fishing.cast([x, z], target);
      this.audio.play('cast');
    }
    if (this.fishing.phase === 'casting') return 'Casting…';
    if (this.fishing.phase === 'waiting') return 'Wait for a bite';
    if (this.fishing.phase === 'bite') return 'Reel in!';
  }

  private playFootstep(at: Vector3, strength: number, run = 0) {
    // A landing immediately followed by another push-off is a single contact.
    if (this.sinceContact < 0.095) return;
    this.sinceContact = 0;
    const surface = this.world.footstepSurface(at, this.player.height, this.player.collider);
    this.audio.play(surface, strength, 0, (surface === 'turf' ? 1.05 : 1) + 0.12 * run);
  }

  private simulate(dt: number) {
    this.sinceContact += dt;
    if (this.input.take('Key' + shortcuts.music)) { this.audio.play('ui'); this.action('music'); }
    if (this.summitFall) { this.advanceSummitFall(dt); return; }
    if (this.ui.modal === 'reward') return;
    if (this.input.take('Key' + shortcuts.book)) {
      this.openBook();
      return;
    }
    if (this.input.take('Escape')) {
      if (this.ui.modal === 'none') this.pause();
      return;
    }
    if (!this.started || this.ui.modal !== 'none') return;
    if (this.caveArrivalRemaining > 0) {
      this.caveArrivalRemaining = Math.max(0, this.caveArrivalRemaining - dt);
      if (this.player.recoveringFromDrop && this.caveArrivalRemaining > 0) {
        this.player.previous.copy(this.player.position);
        return;
      }
    }
    if (this.fishing.phase === 'reeling') {
      for (const code of slotKeys) this.input.take(code);
      this.input.take('MouseLeft'); this.input.take('Space'); this.input.take('KeyE');
      this.player.update(dt, 0, 0, this.camera.yaw, false);
      if (this.drownInRiver()) return;
      if (this.player.blocked || this.player.position.y < -7) {
        this.fishing.cancel(); this.ui.setPrompt(); return;
      }
      this.ui.setPrompt(this.updateFishing(dt, this.heldItem, false));
      return;
    }
    for (const [index, code] of slotKeys.entries()) if (this.input.take(code)) {
      this.audio.play('equip');
      this.selectSlot(index, true);
    }
    const item = this.heldItem;
    const swing = this.input.take('MouseLeft');
    const { x, z, sprint } = this.input.axis();
    const jumped = this.input.take('Space');
    const interact = this.input.take('KeyE');
    const previousState = this.player.state;
    const previousTransition = this.player.transition;
    const wasGrounded = this.player.grounded;
    if (wasGrounded) this.lastFooting.copy(this.player.position);
    const verticalSpeed = this.player.velocity.y;
    const fallingProne = this.player.fallingProne;
    const wasOnSinkingStone = this.world.onSinkingStone;
    const caveAttack = this.insideCave && this.cave.attack > 0;
    this.player.update(dt, caveAttack ? 0 : x, caveAttack ? 0 : z, this.camera.yaw, !caveAttack && jumped, sprint, item);
    const { position, grounded } = this.player;
    this.world.streamAt(position.x, position.z, false);
    if (previousState !== 'jumping' && this.player.state === 'jumping') {
      this.playFootstep(this.lastFooting, 0.68);
      this.audio.play('jump');
    }
    if (previousState !== 'tripping' && this.player.state === 'tripping') {
      if (fallingProne) this.playFootstep(position, 1.12);
      this.audio.play('trip', fallingProne ? 1.22 : 1);
      if (!fallingProne) this.ui.toast(text.tripped);
    } else if (!wasGrounded && grounded && verticalSpeed < -1.9) {
      this.playFootstep(position, MathUtils.clamp(-verticalSpeed / 6.5, 0.75, 1.28));
    }
    if (this.player.state === 'tripping' && previousTransition < tripTiming.fall + tripTiming.rest
      && this.player.transition >= tripTiming.fall + tripTiming.rest) this.audio.play('rise');
    if (!wasOnSinkingStone && this.world.onSinkingStone) this.audio.play('sink');
    const { steps, previousSteps, runWeight } = this.player;
    if (Math.floor(steps) > Math.floor(previousSteps)) {
      this.playFootstep(position, 0.77 + 0.23 * runWeight, runWeight);
    }
    if (this.player.state === 'drowning' && this.player.transition >= this.drowning.duration) {
      this.teleport(this.riverBank.id); this.player.respawn();
      this.audio.play('checkpoint', 0.8);
      this.ui.toast(text.splashed);
      return;
    }
    if (this.player.state === 'eaten') {
      if (this.player.transition >= 0.51) {
        this.world.resetPlants();
        this.teleport(this.insideCave ? caveEntry.id : gladeEntry.id);
        this.player.respawn();
        this.audio.play('checkpoint', 0.8);
      }
      return;
    }
    if (position.y < -7) {
      this.audio.play('meow');
      if (this.insideCave && this.log.progress.expedition === 'trapped' && this.log.failRun('clean-cave')) this.save();
      this.teleport(this.insideCave ? caveEntry.id : this.log.progress.checkpoint);
      this.player.respawn();
      this.audio.play('checkpoint', 0.8);
      this.ui.toast('Back on solid ground.');
      return;
    }
    const struck = !caveAttack && item === 'sword' && swing && this.player.trySwing();
    if (struck) this.audio.play('sword');
    if (this.insideCave) {
      const descending = previousState === 'falling' || this.player.velocity.y < 0 && !grounded;
      this.tickCave(dt, descending, struck && !caveAttack ? this.player.facing : undefined);
      return;
    }
    if (this.log.progress.expedition === 'escaped' && previousState === 'falling'
      && this.player.previous.y - this.player.height >= summit.elevation - 0.60
      && position.y - this.player.height < summit.elevation - 0.60 && insideSummitOpening(position.x, position.z)) {
      this.startSummitFall(false);
      return;
    }
    if (this.log.progress.expedition === 'escaped' && !this.player.blocked) {
      const side = entersCaveOpening(position.x, position.z, position.y - this.player.height);
      if (side !== undefined) {
        this.teleport(caveEntry.id, { at: [caveReturn[0], caveReturn[1] + side], facing: this.player.facing - caveExitTurn });
        this.audio.play('portal');
        this.refreshHud();
        this.ui.toast(text.caveRules, 6500);
        return;
      }
    }
    if (this.drownInRiver()) return;
    if (struck && this.world.swing(position, position.y - this.player.height, this.player.facing, this.player.collider)) this.audio.play('strike');
    const shield = item === 'shield' ? this.player.facing : undefined;
    if (this.world.updatePlants(dt, position, this.player.height, this.player.vulnerable, shield, (kind, [x, z]) => {
      const dx = x - position.x, dz = z - position.z, distance = Math.hypot(dx, dz);
      if (distance > 8) return;
      const pan = (dx * Math.cos(this.camera.yaw) + dz * Math.sin(this.camera.yaw)) / Math.max(distance, 2);
      this.audio.play(kind, MathUtils.clamp(1.13 - distance * 0.105, 0.24, 1), pan * 0.62);
    })) {
      if (this.log.progress.active === 'blue-flowers') this.log.failRun('clean-glade');
      const lost = this.log.dropFrom(glade.flowers);
      this.log.progress.checkpoint = gladeEntry.id;
      this.player.eaten();
      this.fishing.cancel();
      this.input.clear();
      this.ui.setPrompt();
      this.world.applyCollected(this.log.progress.collected);
      this.save(); this.refreshHud(); this.audio.play('bite');
      this.audio.play('meow');
      this.ui.toast(lost ? text.bitten + ' ' + text.lostFlowers(lost) + '.' : text.bitten);
      return;
    }
    if (this.player.blocked) { this.fishing.cancel(); this.ui.setPrompt(); return; }
    if (grounded) {
      const feet = position.y - this.player.height;
      if (feet < 0.15) {
        const bank = riverBankAt(position.z);
        if (bank === farBank && this.riverBank === nearBank && this.log.progress.active === 'yellow-flowers') this.award('clean-river');
        this.riverBank = bank ?? this.riverBank;
      }
      if (Math.abs(feet - summit.elevation) < 0.13 && Math.hypot(position.x - summit.at[0], position.z - summit.at[1]) < 4.5) this.award('summit');
      const reached = reachedCheckpoint(position.x, position.z, this.log.progress.checkpoint, feet);
      if (reached && reached.id !== this.log.progress.checkpoint) {
        this.log.progress.checkpoint = reached.id; this.save(); this.ui.toast(text.checkpoint);
        this.audio.play('checkpoint');
      }
    }
    const canReach = grounded || item === 'pogo';
    const target = canReach ? nearestTarget(position.x, position.z, position.y - this.player.height, this.player.facing, this.log) : undefined;
    if (interact && target?.type === 'npc') { this.discuss(target.data); return; }
    const fishing = this.updateFishing(dt, item, swing && !(interact && target));
    this.ui.setPrompt(target?.type === 'npc' ? text.talk + ' · ' + target.data.name : target ? text.collect
      : fishing, target ? 'E' : fishing === 'Cast the line' || fishing === 'Reel in!' ? 'LMB' : '',
      !target && fishing === 'Reel in!');
    if (interact && target?.type === 'flower' && this.player.state !== 'interacting') {
      const previousQuest = this.log.progress.active;
      if (!this.log.gather(target.data.id)) return;
      const startedQuest = this.log.progress.active !== previousQuest;
      if (startedQuest) this.syncMusic();
      this.avatar.reachFor(target.data.at, this.player);
      this.player.interact(); this.world.pick(target.data.id, this.time);
      this.audio.play('gather');
      const quest = this.log.current;
      if (startedQuest) this.audio.play('quest');
      if (quest && this.log.state(quest) === 'ready') this.audio.play('bouquet');
      if (this.log.readyToCollapse) {
        this.syncInventory();
        this.startCollapse();
      } else {
        this.refreshHud();
        this.save(); this.ui.toast(text.gathered(target.data.kind));
      }
    }
  }

  private drownInRiver() {
    if (!this.player.vulnerable || !this.world.inWater(this.player.position, this.player.height)) return false;
    if (this.log.progress.active === 'yellow-flowers' && this.log.failRun('clean-river')) this.save();
    this.fishing.cancel();
    this.drowning = this.world.onSinkingStone ? stoneDrowning : riverDrowning;
    this.player.drown();
    this.audio.play('splash');
    this.audio.play('meow');
    return true;
  }

  private refreshHud() {
    this.syncInventory();
    this.meeting = undefined;
    this.questMarkers = [];
    const quest = this.log.current;
    if (this.insideCave) this.ui.setObjective(text.caveObjective);
    else if (this.log.pendingReward >= 0) this.ui.setObjective('Choose your gift');
    else if (!quest) this.ui.setObjective(text.wander);
    else {
      const state = this.log.state(quest);
      const npc = npcs.find(npc => npc.id === (state === 'ready' ? quest.receiver : quest.giver));
      const task = { animal: npc?.animal, title: quest.name };
      if (state === 'active') {
        for (const flower of flowers) {
          if (this.log.canGather(flower)) this.questMarkers.push({ at: flower.at, type: flower.kind });
        }
      } else if (npc && (state === 'ready' || state === 'available')) {
        this.meeting = npc;
        this.questMarkers.push({ at: npc.at, type: 'npc' });
      }
      if (state === 'available') this.ui.setObjective(text.speak(npc?.name ?? ''), task);
      else this.ui.setObjective(state === 'ready' ? text.return(npc?.name ?? '') : quest.description, {
        ...task,
        progress: { kind: quest.item, value: state === 'ready' ? quest.count : this.log.inventory.count(quest.item), total: quest.count },
      });
    }
    this.mapTime = 1;
  }

  private map() {
    const { x, z } = this.player.position;
    if (this.insideCave) {
      this.ui.minimap.drawCave(x, z, this.player.facing);
      this.ui.setZone('Hush Cave');
      return;
    }
    const target = nearestPoint(this.questMarkers, x, z)?.at;
    let markers = this.questMarkers;
    for (const plant of this.world.plants) {
      if (distance(x, z, plant.at) >= 15) continue;
      if (markers === this.questMarkers) markers = markers.slice();
      markers.push({ at: plant.at, type: plant.phase === 'recover' || plant.phase === 'stunned' ? 'spent' : 'danger' });
    }
    this.ui.minimap.draw(x, z, this.player.facing, markers, target);
    this.ui.setZone(this.world.zoneName(x, z));
  }

  private render(dt: number, alpha: number) {
    if (document.hidden) return;
    if (!this.started && this.ui.surface.dataset.ready) {
      this.audio.update(0);
      return;
    }
    this.time += dt;
    const orbit = this.input.orbit();
    if (this.input.enabled) this.camera.input(orbit.dx, orbit.dy, orbit.zoom, this.settings.sensitivity);
    this.avatar.update(this.player, dt, this.time, alpha, this.settings.music, !this.started, this.started ? this.heldItem : null, this.log.progress.accessory,
      this.started && this.selectedSlot === flowerSlot ? this.log.inventory.flowers?.kind : undefined, this.fishing.castProgress, this.fishing.reelProgress);
    const tripping = this.player.state === 'tripping';
    if (tripping) this.avatar.bodyCenter(this.blob.position);
    else this.blob.position.copy(this.avatar.root.position);
    this.blob.visible = this.player.state !== 'drowning' && this.player.state !== 'eaten'
      && (this.insideCave || this.player.position.z >= water.south || this.player.position.z <= water.north);
    const floor = this.world.groundBelow(tripping ? this.blob.position : this.player.position, this.player.collider);
    this.blob.position.y = floor + 0.017;
    const blobScale = Math.max(0.32, 1 - (this.avatar.root.position.y - floor) * 0.36);
    this.blob.scale.set(0.58 * blobScale, 0.41 * blobScale, 1);
    this.cameraPoint.copy(this.avatar.root.position);
    this.cameraPoint.y += this.player.height;
    const fall = this.summitFall;
    const falling = fall ? fall.elapsed + alpha * STEP : 0;
    const collapsing = fall?.breaksFloor ? falling : 0;
    let dive = 0, impact = 0, edges = 0;
    if (collapsing > 0) {
      // Stay above the rim instead of following the player through the falling slabs.
      this.cameraPoint.y = Math.max(this.cameraPoint.y, summit.elevation - 0.55);
      const drop = Math.max(0, collapsing - summitDropAt);
      const crack = MathUtils.smoothstep(collapsing, 0, 0.045) * Math.exp(-6 * collapsing);
      const snap = MathUtils.smoothstep(drop, 0, 0.04) * Math.exp(-5.4 * drop);
      edges = 0.54 * crack + 0.34 * snap + 0.83 * MathUtils.smoothstep(collapsing, 0.13, 1.03);
      if (!this.ui.reducedMotion.matches) {
        dive = MathUtils.smoothstep(collapsing, summitDropAt - 0.12, summitDropAt + 0.65);
        impact = crack + snap * 1.22;
      }
    }
    this.ui.collapseEdges(edges);
    this.camera.update(this.cameraPoint, dt, false, !this.started, dive);
    if (impact > 0) {
      // Apply the short impulses after camera smoothing so the first hit lands with the sound.
      const camera = this.camera.camera;
      camera.rotateX((Math.sin(collapsing * 57) + 0.38 * Math.sin(collapsing * 91)) * 0.026 * impact);
      camera.rotateZ(Math.sin(collapsing * 41) * 0.028 * impact);
    }
    this.avatar.root.visible = this.camera.avatarVisible;
    const carryingRod = this.started && this.heldItem === 'rod' && !this.player.blocked && this.avatar.root.visible;
    if (carryingRod || this.fishing.phase !== 'idle') this.avatar.rodTip(this.rodTip);
    this.fishingVisual.update(this.fishing, this.rodTip, this.time, carryingRod);
    this.world.renderRiverStones(alpha);
    this.world.update(dt, this.time, fall?.breaksFloor ? fall.elapsed : null, this.cave);
    this.audio.update(riverAmbience(this.avatar.root.position.z, this.insideCave), this.avatar.root.position.y);
    const { state, transition } = this.player;
    const fade = state === 'drowning' ? MathUtils.smoothstep(transition, this.drowning.fadeStart, this.drowning.duration - 0.01)
      : state === 'eaten' ? Math.min(1, transition / 0.5) : state === 'respawning' ? Math.max(0, 1 - transition / 0.32) : 0;
    const arrivalFade = MathUtils.smoothstep(this.caveArrivalRemaining, 0, caveArrivalFadeTime);
    const opacity = fall ? MathUtils.smoothstep(falling, fall.timing.fadeStart, fall.timing.fadeEnd) : Math.max(fade, arrivalFade);
    this.ui.fade(this.started ? opacity : 0, this.started && (fall !== null || arrivalFade > 0));
    this.world.render(this.renderer, this.camera.camera);
    this.marker();
    this.world.loadNextChunk();
    if (!this.ui.surface.dataset.ready) {
      this.ui.surface.dataset.ready = 'true';
      performance.mark('floral:first-frame');
      this.onReady();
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
    if (!this.started || this.insideCave || this.summitFall || this.ui.modal !== 'none') {
      this.ui.npcLabel(); this.ui.waypoint(); return;
    }
    const width = this.ui.surface.clientWidth, height = this.ui.surface.clientHeight;
    const project = (npc: NPC) => {
      const y = npc.animal === 'rabbit' ? 2.06 : npc.animal === 'squirrel' ? 1.72 : 1.86;
      const point = this.projected.set(npc.at[0], y, npc.at[1]).project(this.camera.camera);
      point.x = (1 + point.x) * width / 2;
      point.y = (1 - point.y) * height / 2;
      return point;
    };
    const near = nearestPoint(npcs, x, z);
    let labelled = false;
    if (near && distance(x, z, near.at) <= 10) {
      const p = project(near);
      if (p.z >= -1 && p.z <= 1 && p.x > 45 && p.x < width - 45 && p.y > 55 && p.y < height - 90) {
        labelled = this.ui.npcLabel(near.name, p.x, p.y);
      }
    }
    if (!labelled) this.ui.npcLabel();
    if (!this.meeting) { this.ui.waypoint(); return; }
    const p = project(this.meeting);
    const dx = this.meeting.at[0] - x, dz = this.meeting.at[1] - z;
    const bearing = Math.atan2(dx, -dz) - this.camera.yaw;
    this.ui.waypoint(p.x, p.y - (near === this.meeting && labelled ? 59 : 20), p.z, bearing);
  }
  private configureDebug() {
    if (!this.debugAllowed) return;
    const snapshot = () => ({
      x: this.player.position.x, y: this.player.position.y, z: this.player.position.z, yaw: this.camera.yaw,
      state: this.player.state, grounded: this.player.grounded, listening: this.avatar.listening, progress: structuredClone(this.log.progress),
      cave: this.insideCave, caveAttack: this.cave.attack, fishing: this.fishing.phase,
      chunks: this.world.loadedChunks, plants: this.world.plants.map(plant => plant.phase),
      calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, frameMs: this.averageFrame * 1000,
    });
    Object.assign(window, { floralDebug: {
      snapshot,
      checkpoint: (id: string) => {
        if (this.summitFall || !checkpoints.some(entry => entry.id === id)
          || id === caveEntry.id && this.log.progress.expedition === 'sealed') return false;
        this.teleport(id); this.refreshHud(); return true;
      },
      clearSave: () => { if (this.ui.modal !== 'reward') this.reset(); },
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
      this.player.state + ' · ' + this.world.zoneName(p.x, p.z),
      [p.x, p.y, p.z].map(value => value.toFixed(2)).join(', '),
      'Quest ' + (this.log.progress.active ?? '—'),
    ].join('\n');
  }
}
