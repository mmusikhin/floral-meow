import { mouseSensitivity, shortcuts, TITLE } from '../game/GameConfig';
import { text } from '../content/strings';
import { achievements } from '../content/achievements';
import type { Achievement } from '../content/achievements';
import type { Animal, FlowerKind, NPC } from '../content/types';
import type { Settings } from '../systems/Progress';
import { equipment, flowerSlot, gifts, slotKeys } from '../content/equipment';
import type { Equipment, Gift } from '../content/equipment';
import { drawEquipment } from './EquipmentIcon';
import { fish, rarityName } from '../content/fish';
import type { Fish, FishCatch } from '../content/fish';
import { drawFish, fishArtHeight, fishArtWidth } from '../world/FishArt';
import { flower, headphones, journal, pauseBars, portrait, riverFish } from './illustrations';
import { Minimap } from './Minimap';

type Modal = 'none' | 'dialogue' | 'pause' | 'confirm' | 'book' | 'reward' | 'catch';
const actions = ['continueGame', 'mainMenu', 'music', 'book', 'pause', 'resume', 'newGame', 'cancel', 'reset', 'close'] as const;
const menuVideo = new URL('../art/menu-fishing.webm', import.meta.url).href;
const menuPoster = new URL('../art/menu-fishing.webp', import.meta.url).href;
const silhouettes = new Map<string, string>();
function fishSilhouette(entry: Fish) {
  const cached = silhouettes.get(entry.id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = fishArtWidth; canvas.height = fishArtHeight;
  drawFish(canvas, entry);
  const mask = 'url(' + canvas.toDataURL() + ')';
  silhouettes.set(entry.id, mask);
  return mask;
}
const controls = `<div class="controls">
  <span><kbd>WASD</kbd> ${text.move}</span><span><kbd>Shift</kbd> ${text.sprint}</span>
  <span><kbd>Space</kbd> ${text.jump}</span><span><kbd>E</kbd> ${text.interact}</span>
</div>`;
// Cell indices in the 3 × 3 achievement atlas, in reading order.
const achievementArt: Record<Achievement, number> = {
  'clean-river': 0, 'clean-glade': 1, summit: 2, 'clean-cave': 3,
  'story-complete': 4, 'first-fish': 5, 'legendary-fish': 6,
};
export type Action = typeof actions[number];
interface Objective {
  title?: string;
  animal?: Animal;
  progress?: { kind: FlowerKind; value: number; total: number };
}
export class UI {
  readonly surface: HTMLCanvasElement;
  readonly minimap: Minimap;
  readonly debug: HTMLPreElement;
  private readonly overlay: HTMLElement;
  private readonly start: HTMLElement;
  private readonly backdrop: HTMLVideoElement;
  readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly collapseShade: HTMLElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly newGameButton: HTMLButtonElement;
  private readonly modalRoot: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly taskPanel: HTMLElement;
  private readonly navigation: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly notice: HTMLElement;
  private readonly achievementNotices: HTMLElement;
  private readonly medalTimers = new Map<Element, number>();
  private readonly zone: HTMLElement;
  private readonly musician: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly pin: HTMLElement;
  private readonly shade: HTMLElement;
  private fadeOpacity = -1;
  private caveTransition = false;
  private readonly count: HTMLElement;
  private readonly objectiveMeter: HTMLProgressElement;
  private readonly blossoms: HTMLElement;
  private readonly objectiveTitle: HTMLElement;
  private readonly friend: HTMLElement;
  private readonly slots: HTMLButtonElement[];
  private readonly bookButton: HTMLButtonElement;
  private toastTimer = 0;
  modal: Modal = 'none';

  constructor(root: HTMLElement, private readonly action: (action: Action) => void,
    private readonly setting: (key: keyof Settings, value: boolean | number | string) => void,
    selectSlot: (index: number) => void, controlSound: (kind: 'ui' | 'hint' | 'meow') => void) {
    root.innerHTML = `
      <canvas id="view" aria-label="${TITLE}" tabindex="-1"></canvas>
      <video id="menu-backdrop" muted loop playsinline preload="none" poster="${menuPoster}" aria-hidden="true"></video>
      <div id="menu-scene">
        <button id="pet-kitten" type="button" tabindex="-1" aria-label="Pet the kitten"></button>
      </div>
      <div class="vignette" aria-hidden="true"></div>
      <div id="collapse-shade" aria-hidden="true" hidden></div>
      <div id="hud">
        <section class="objective" aria-label="${text.objective}">
          ${portrait('cat')}
          <div class="objective-copy">
            <h2 hidden></h2>
            <p id="objective" aria-live="polite"></p>
            <div class="objective-track" hidden>
              <progress id="objective-meter" aria-label="Flowers collected" value="0" max="1"></progress>
              <span class="blossoms" aria-hidden="true"></span><span id="count"></span>
            </div>
          </div>
        </section>
        <aside class="navigation" aria-label="${text.map}">
          <div class="map-shell">
            <canvas id="map" aria-label="${text.map}"></canvas>
            <svg class="north" aria-hidden="true" viewBox="0 0 24 24">
              <path d="M8 17V7l8 10V7" stroke="currentColor" fill="none" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round"/>
            </svg>
          </div>
          <span id="zone"></span>
        </aside>
        <div id="npc-label" class="npc-label" hidden></div>
        <div id="waypoint" aria-hidden="true" hidden>
          <svg viewBox="0 0 36 42" fill="#ffca37" stroke="#79441e" stroke-width="2" stroke-linejoin="round">
            <path class="pin" d="M18 40C14 31 3 25 3 17a15 15 0 1 1 30 0c0 8-11 14-15 23Z"/>
            <path class="arrow" d="M18 39 3 6l15 7 15-7Z"/>
            <path class="pin" fill="#fff9db" stroke="#cc7726" stroke-width="1.3" d="M18 6q2 9 10 11-8 2-10 11-2-9-10-11Q16 15 18 6Z"/>
          </svg>
        </div>
        <div id="prompt" hidden><kbd>E</kbd><span></span></div>
        <div id="notice" role="status" hidden></div>
        ${controls}
        <div class="gear-bar" role="group" aria-label="Inventory">
          ${slotKeys.map((_, index) => `<button class="gear-slot${index === flowerSlot ? ' flower-slot' : ''}" aria-keyshortcuts="${index + 1}" type="button">
            <kbd aria-hidden="true">${index + 1}</kbd>
            ${index === flowerSlot ? flower + '<b class="slot-count" hidden></b>'
              : '<canvas width="96" height="96" aria-hidden="true"></canvas>'}
          </button>`).join('')}
        </div>
        <div class="buttons" role="group" aria-label="Quick actions">
          <button id="music" class="icon" data-action="music" aria-label="${text.music}" aria-keyshortcuts="${shortcuts.music}">
            <span class="hint" aria-hidden="true"></span>${headphones}<kbd aria-hidden="true">${shortcuts.music}</kbd>
          </button>
          <button class="icon" data-action="book" hidden aria-label="${text.book}" aria-keyshortcuts="${shortcuts.book}">
            <span class="hint" aria-hidden="true">${text.book}</span>${journal}<kbd aria-hidden="true">${shortcuts.book}</kbd>
          </button>
          <button class="icon" data-action="pause" aria-label="${text.pause}" aria-keyshortcuts="${shortcuts.pause}">
            <span class="hint" aria-hidden="true">${text.pause}</span>${pauseBars}<kbd aria-hidden="true">${shortcuts.pause}</kbd>
          </button>
        </div>
      </div>
      <div id="start">
        <h1 class="brand" aria-label="${TITLE}"><span class="wordmark" aria-hidden="true"></span></h1>
        <div class="start-actions">
          <button class="primary" data-action="continueGame" type="button" hidden disabled>${text.continue}</button>
          <button class="primary" data-action="newGame" type="button">${text.newGame}</button>
        </div>
      </div>
      <div id="shade" aria-hidden="true"></div>
      <div id="modal" hidden></div>
      <div id="achievement-notices" role="status" aria-live="polite"></div><pre id="debug" hidden></pre>`;
    const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
    this.surface = get<HTMLCanvasElement>('#view');
    this.minimap = new Minimap(get<HTMLCanvasElement>('#map'));
    this.debug = get('#debug'); this.overlay = get('#hud'); this.start = get('#start'); this.modalRoot = get('#modal');
    this.backdrop = get<HTMLVideoElement>('#menu-backdrop');
    const kitten = get('#pet-kitten');
    const brand = get('.brand');
    kitten.onclick = () => {
      controlSound('meow');
      this.floatHeart(kitten);
    };
    const logo = get('.wordmark');
    let press: Animation | undefined;
    brand.onclick = () => {
      if (this.reducedMotion.matches || press?.playState === 'running') return;
      press = logo.animate([
        { transform: 'scale(1)', easing: 'ease-in-out' },
        { transform: 'scale(.975)', offset: 0.42, easing: 'ease-in-out' },
        { transform: 'scale(1)' },
      ], 360);
    };
    root.addEventListener('pointermove', event => {
      if (this.start.hidden || this.start.inert || this.reducedMotion.matches || event.pointerType === 'touch') return;
      const yaw = (event.clientX / innerWidth - 0.5) * 9;
      const pitch = (0.5 - event.clientY / innerHeight) * 7;
      brand.style.transform = `perspective(850px) rotateX(${pitch}deg) rotateY(${yaw}deg)`;
    });
    root.addEventListener('pointerleave', () => brand.style.removeProperty('transform'));
    this.reducedMotion.addEventListener('change', () => this.updateMenuBackdrop());
    this.continueButton = get('#start [data-action="continueGame"]');
    this.newGameButton = get('#start [data-action="newGame"]');
    this.objective = get('#objective'); this.prompt = get('#prompt'); this.notice = get('#notice');
    this.taskPanel = get('.objective'); this.navigation = get('.navigation');
    this.achievementNotices = get('#achievement-notices');
    this.zone = get('#zone'); this.musician = get<HTMLButtonElement>('#music'); this.label = get('#npc-label');
    this.pin = get('#waypoint');
    this.shade = get('#shade'); this.count = get('#count');
    this.collapseShade = get('#collapse-shade');
    this.objectiveMeter = get<HTMLProgressElement>('#objective-meter');
    this.blossoms = get('.blossoms');
    this.objectiveTitle = get('.objective h2'); this.friend = get('.objective .portrait');
    this.slots = [...root.querySelectorAll<HTMLButtonElement>('.gear-slot')];
    this.bookButton = get<HTMLButtonElement>('[data-action="book"]');
    this.slots.forEach((button, index) => { button.onclick = () => selectSlot(index); });
    // Treat a label and its input as one hover target. Only the forwarded input click makes sound.
    const hoverTarget = (node: EventTarget | null) => node instanceof Element
      ? node.closest('button:enabled, label:has(input:enabled)') ?? node.closest('input:enabled') : null;
    root.addEventListener('pointerover', event => {
      if (event.pointerType === 'touch' || event.buttons) return;
      const target = hoverTarget(event.target);
      if (target && target !== kitten && target !== hoverTarget(event.relatedTarget)) controlSound('hint');
    }, { capture: true });
    root.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('button:enabled:not(#pet-kitten), input:enabled')) controlSound('ui');
    }, { capture: true });
    root.addEventListener('focusin', event => {
      if (event.target instanceof HTMLElement && event.target.matches('button, input')) event.target.blur();
    });
    root.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-action]') : null;
      const action = actions.find(action => action === button?.dataset.action);
      if (action) this.action(action);
    });
  }

  started(value: boolean) {
    this.start.hidden = value;
    this.overlay.classList.toggle('playing', value);
    this.updateMenuBackdrop();
    if (value) this.surface.focus({ preventScroll: true });
  }
  private floatHeart(kitten: HTMLElement) {
    const heart = document.createElement('span');
    heart.className = 'kitten-heart';
    heart.setAttribute('aria-hidden', 'true');
    const bounds = kitten.getBoundingClientRect();
    const side = bounds.right > innerWidth - 68 ? -1 : Math.random() < 0.5 ? -1 : 1;
    const angle = Math.random() * 1.9 - 1.15;
    heart.style.left = (50 + side * 49 * Math.cos(angle)) + '%';
    heart.style.top = (40 + 46 * Math.sin(angle)) + '%';
    kitten.append(heart);
    const drift = side * (26 + Math.random() * 30);
    const frames = this.reducedMotion.matches ? [{ opacity: 1 }, { opacity: 0 }] : [
      { transform: 'scale(.5)', opacity: 0 },
      { transform: `translate(${drift * .2}px, -12px) scale(1.1)`, opacity: 1, offset: .18 },
      { opacity: 1, offset: .56 },
      { transform: `translate(${drift}px, -76px) rotate(${side * 15}deg) scale(.8)`, opacity: 0 },
    ];
    const flight = heart.animate(frames, { duration: 920, easing: 'ease-out' });
    flight.onfinish = () => heart.remove();
  }
  private updateMenuBackdrop() {
    const video = this.backdrop;
    video.hidden = this.start.hidden;
    if (video.hidden) {
      video.pause();
    } else if (this.reducedMotion.matches) {
      if (video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
    } else {
      if (!video.hasAttribute('src')) video.src = menuVideo;
      video.currentTime = 0;
      void video.play().catch(() => { /* Keep the poster if playback is unavailable. */ });
    }
  }
  mainMenu(canContinue: boolean) {
    this.started(false);
    this.continueButton.hidden = !canContinue;
    this.continueButton.disabled = !canContinue;
    this.newGameButton.className = canContinue ? 'ghost' : 'primary';
  }
  private pulse(element: Element) {
    if (this.reducedMotion.matches) return;
    for (const animation of element.getAnimations()) animation.cancel();
    element.animate([{ scale: '1' }, { scale: '1.13', offset: 0.38 }, { scale: '1' }], {
      duration: 230, easing: 'ease-out',
    });
  }
  setInventory(items: readonly (Equipment | null)[], selected: number, flowers: { kind: FlowerKind; count: number } | undefined, journal: boolean) {
    this.bookButton.hidden = !journal;
    if (flowers && flowers.count <= 0) flowers = undefined;
    this.slots.forEach((button, index) => {
      const item = items[index];
      const kind = flowers?.kind;
      const name = index === flowerSlot
        ? flowers ? flowers.count + ' ' + flowers.kind + (flowers.count === 1 ? ' flower' : ' flowers') : 'Flower pouch'
        : item ? equipment[item].name : 'Empty';
      const label = (index + 1) + ' · ' + name;
      if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
      const pressed = String(index === selected);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      if (index === flowerSlot) {
        button.dataset.flower = button.dataset.item = kind ?? '';
        const count = button.querySelector<HTMLElement>('.slot-count')!;
        const total = flowers ? String(flowers.count) : '';
        count.hidden = !kind;
        if (count.textContent !== total) {
          count.textContent = total;
          if (flowers) this.pulse(count);
        }
      } else if (button.dataset.item !== (item ?? '')) {
        button.dataset.item = item ?? '';
        drawEquipment(button.querySelector('canvas')!, item);
      }
    });
  }
  setZone(name: string) { if (this.zone.textContent !== name) this.zone.textContent = name; }
  setObjective(message: string, { title, animal, progress }: Objective = {}) {
    this.friend.dataset.animal = animal ?? 'cat';
    this.objectiveTitle.hidden = !title;
    this.objectiveTitle.textContent = title ?? '';
    if (this.objective.textContent !== message) {
      this.objective.textContent = message;
      this.pulse(this.friend);
    }
    this.objectiveMeter.parentElement!.hidden = !progress;
    if (!progress) return;
    const { kind, value, total } = progress;
    this.count.textContent = `${value}/${total}`;
    this.objectiveMeter.max = total;
    this.objectiveMeter.value = value;
    this.blossoms.dataset.flower = kind;
    if (this.blossoms.childElementCount !== total) this.blossoms.innerHTML = flower.repeat(total);
    for (const [i, bud] of [...this.blossoms.children].entries()) bud.classList.toggle('picked', i < value);
  }
  setMusic(on: boolean) {
    if (this.musician.getAttribute('aria-pressed') !== String(on)) {
      this.musician.setAttribute('aria-pressed', String(on));
      this.musician.querySelector('.hint')!.textContent = on ? 'Mute music' : 'Play music';
      this.pulse(this.musician.querySelector('svg')!);
    }
    const checkbox = this.modalRoot.querySelector<HTMLInputElement>('[data-setting="music"]');
    if (checkbox) checkbox.checked = on;
  }
  setPrompt(message?: string, shortcut = 'E', urgent = false) {
    const key = this.prompt.firstElementChild as HTMLElement;
    if (!message) {
      if (!this.prompt.hidden) this.prompt.hidden = true;
      return;
    }
    if (key.hidden !== !shortcut) key.hidden = !shortcut;
    if (key.textContent !== shortcut) key.textContent = shortcut;
    const label = this.prompt.lastElementChild!;
    if (label.textContent !== message) {
      label.textContent = message;
      if (!this.prompt.hidden) this.pulse(key);
    }
    if (this.prompt.classList.contains('urgent') !== urgent) this.prompt.classList.toggle('urgent', urgent);
    if (this.prompt.hidden) this.prompt.hidden = false;
  }
  npcLabel(message?: string, x = 0, y = 0) {
    if (message && y < 152 && (x < 350 || x > window.innerWidth - 196)) message = undefined;
    if (this.label.hidden !== !message) this.label.hidden = !message;
    if (!message) return false;
    if (this.label.textContent !== message) this.label.textContent = message;
    this.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`;
    return true;
  }
  waypoint(x?: number, y = 0, depth = 0, bearing = 0) {
    if (this.pin.hidden !== (x === undefined)) this.pin.hidden = x === undefined;
    if (x === undefined) return;
    const w = this.surface.clientWidth, h = this.surface.clientHeight;
    const bottom = h - Math.min(h * 0.4, w <= 418 ? 190 : 116);
    const topAt = (px: number) => {
      let top = 25;
      for (const panel of [this.taskPanel, this.navigation, this.achievementNotices]) {
        if (panel.offsetHeight && px > panel.offsetLeft - 20 && px < panel.offsetLeft + panel.offsetWidth + 20) {
          top = Math.max(top, panel.offsetTop + panel.offsetHeight + 24);
        }
      }
      return Math.min(top, bottom);
    };
    const behind = depth < -1 || depth > 1 || !Number.isFinite(depth);
    const edge = behind || x < 24 || x > w - 24 || y < topAt(x) || y > bottom;
    let turn = 0;
    if (edge) {
      // Behind the camera projection reverses. Use the horizontal bearing instead.
      const dx = behind ? Math.sin(bearing) : x - w / 2;
      const dy = behind ? -Math.cos(bearing) : y - h / 2;
      turn = Math.atan2(-dx, dy);
      const k = 1 / Math.max(0.0001, Math.abs(dx) / Math.max(1, w / 2 - 25), Math.abs(dy) / Math.max(1, h / 2 - 25));
      x = w / 2 + dx * k;
      y = Math.max(topAt(x), Math.min(bottom, h / 2 + dy * k));
    }
    this.pin.classList.toggle('edge', edge);
    this.pin.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${turn}rad)`;
  }
  collapseEdges(strength: number) {
    const active = strength > 0;
    if (this.collapseShade.hidden === active) {
      this.collapseShade.hidden = !active;
      this.overlay.classList.toggle('collapsing', active);
    }
    if (active) this.collapseShade.style.opacity = String(strength);
  }
  fade(value: number, caveTransition = false) {
    if (this.caveTransition !== caveTransition) {
      this.caveTransition = caveTransition;
      this.shade.classList.toggle('cave-transition', caveTransition);
    }
    if (this.fadeOpacity !== value) {
      this.fadeOpacity = value;
      this.shade.style.opacity = String(value);
    }
  }
  toast(message: string, duration = 2750) {
    window.clearTimeout(this.toastTimer);
    this.notice.textContent = message; this.notice.hidden = false;
    if (!this.reducedMotion.matches) {
      for (const animation of this.notice.getAnimations()) animation.cancel();
      this.notice.animate([
        { opacity: 0, transform: 'translateY(-7px)' },
        { opacity: 1, transform: 'none', offset: Math.min(0.35, 200 / duration) },
        { opacity: 1, transform: 'none', offset: Math.max(0.65, 1 - 220 / duration) },
        { opacity: 0, transform: 'translateY(-4px)' },
      ], { duration, easing: 'ease-out' });
    }
    this.toastTimer = window.setTimeout(() => { this.notice.hidden = true; }, duration);
  }
  clearToast() { window.clearTimeout(this.toastTimer); this.notice.hidden = true; }
  achievement(id: Achievement) {
    const { title, detail } = achievements[id];
    const card = document.createElement('div');
    card.className = 'achievement-notice';
    card.dataset.achievement = id;
    card.innerHTML = `<div class="achievement-medal" aria-hidden="true"><span></span></div>
      <div class="achievement-copy"><small>Achievement unlocked</small><strong></strong><p class="achievement-detail"></p></div>`;
    card.querySelector('strong')!.textContent = title;
    card.querySelector('.achievement-detail')!.textContent = detail;
    const cell = achievementArt[id];
    card.querySelector<HTMLElement>('.achievement-medal span')!.style.backgroundPosition =
      `${cell % 3 * 50}% ${Math.floor(cell / 3) * 50}%`;
    this.achievementNotices.prepend(card);
    this.showAchievements();
  }
  private showAchievements() {
    // Keep every medal readable for its full lifetime, even across a reward or catch dialog.
    if (this.modal !== 'none') return;
    for (const card of this.achievementNotices.children) {
      if (this.medalTimers.has(card)) continue;
      this.medalTimers.set(card, window.setTimeout(() => {
        this.medalTimers.delete(card);
        card.remove();
      }, 5500));
    }
  }
  private pauseAchievements() {
    for (const timer of this.medalTimers.values()) window.clearTimeout(timer);
    this.medalTimers.clear();
  }
  clearAchievements() { this.pauseAchievements(); this.achievementNotices.replaceChildren(); }

  private show(modal: Modal, markup: string) {
    this.pauseAchievements();
    this.modal = modal; this.modalRoot.className = modal; this.modalRoot.innerHTML = markup;
    this.modalRoot.hidden = false;
    this.overlay.inert = this.surface.inert = this.start.inert = true;
  }
  close() {
    this.modal = 'none'; this.modalRoot.hidden = true; this.modalRoot.replaceChildren();
    this.showAchievements();
    this.overlay.inert = this.surface.inert = this.start.inert = false;
  }
  dialogue(npc: NPC, message: string, choices: readonly { label: string; action: () => void }[]) {
    const continuing = this.modal === 'dialogue';
    this.show('dialogue', `<section class="dialog-card panel${continuing ? ' continuing' : ''}" data-speaker="${npc.animal}"
        role="dialog" aria-modal="true" aria-labelledby="speaker" aria-describedby="line">
      ${portrait(npc.animal)}
      <header class="speaker"><h2 id="speaker"></h2><small id="role"></small></header>
      <p id="line"></p>
      <div class="modal-actions"><button class="ghost" data-action="close" aria-keyshortcuts="E Escape">${text.close} <kbd aria-hidden="true">E</kbd></button></div>
    </section>`);
    this.modalRoot.querySelector('#speaker')!.textContent = npc.name;
    this.modalRoot.querySelector('#role')!.textContent = npc.role;
    this.modalRoot.querySelector('#line')!.textContent = message;
    const close = this.modalRoot.querySelector<HTMLButtonElement>('[data-action="close"]')!;
    for (const choice of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = choices.length === 1 ? 'primary' : 'reply';
      button.textContent = choice.label;
      button.onclick = choice.action;
      close.before(button);
    }
  }
  reward<T extends Gift>(npc: NPC, message: string, items: readonly T[], choose: (item: T) => void, title = 'Choose a gift') {
    this.show('reward', `<section class="panel reward-card" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      <header class="gift-heading">${portrait(npc.animal)}
        <div><h2 id="reward-title">${title}</h2><p class="reward-line"></p></div>
      </header>
      <div class="reward-options">${items.map(item => `<button type="button" class="reward-option">
        <canvas width="168" height="168" aria-hidden="true"></canvas>
        <strong>${gifts[item].name}</strong><span>${gifts[item].description}</span>
      </button>`).join('')}</div>
    </section>`);
    this.modalRoot.querySelector('.reward-line')!.textContent = npc.name + ' · ' + message;
    this.modalRoot.querySelectorAll<HTMLButtonElement>('.reward-option').forEach((button, index) => {
      drawEquipment(button.querySelector('canvas')!, items[index]);
      button.onclick = () => choose(items[index]);
    });
  }
  fishingKit(claim: () => void) {
    this.show('reward', `<section class="panel reward-card" role="dialog" aria-modal="true" aria-labelledby="kit-title">
      <header class="gift-heading">${portrait('squirrel')}
        <div><h2 id="kit-title">Fishing rod &amp; journal</h2>
          <p class="reward-line">Hazel · Something for your next visit to the river.</p></div>
      </header>
      <div class="kit-icons" aria-hidden="true"><canvas width="168" height="168"></canvas>${journal}</div>
      <p class="kit-guide">Equip the rod with <kbd>3</kbd>. Left-click at the river to cast, then click again when the float dips.
        Open your journal with <kbd>B</kbd>.</p>
      <button type="button" class="primary fishing-kit">Take the fishing rod and journal</button>
    </section>`);
    const button = this.modalRoot.querySelector<HTMLButtonElement>('.fishing-kit')!;
    drawEquipment(this.modalRoot.querySelector('canvas')!, 'rod');
    button.onclick = claim;
  }

  catchFish(caught: Fish, count: number) {
    this.show('catch', `<section class="panel catch-card" role="dialog" aria-modal="true" aria-labelledby="catch-title">
      <h2 id="catch-title">Fish caught!</h2>
      <div class="catch-specimen" data-rarity="${caught.rarity}">
        <canvas width="${fishArtWidth * 2}" height="${fishArtHeight * 2}" aria-hidden="true"></canvas>
        <strong>${caught.name}</strong><small>${rarityName[caught.rarity]}</small>
        <p>${count === 1 ? 'New entry in your fish journal' : `Caught ${count} times`}</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="primary" data-action="close">Nice!</button>
        <button type="button" class="ghost" data-action="book" aria-keyshortcuts="${shortcuts.book}">${text.book}<kbd aria-hidden="true">${shortcuts.book}</kbd></button>
      </div>
    </section>`);
    drawFish(this.modalRoot.querySelector('canvas')!, caught);
  }

  book(caught: readonly FishCatch[]) {
    const page = '<ul class="fish-page">' + '<li class="fish-slot" aria-label="Empty fish slot"></li>'.repeat(6) + '</ul>';
    this.show('book', `<section class="fish-book" role="dialog" aria-modal="true" aria-label="${text.book}">
      <button class="book-close" type="button" data-action="close" aria-label="${text.close}" title="${text.close} (Esc)">
        <span aria-hidden="true">×</span>
      </button>
      <div class="book-spread" tabindex="-1">
        <div class="book-leaf">
          <header class="book-heading"><h2>${text.book}</h2><p class="book-tally">${caught.length} / ${fish.length} caught</p></header>
          ${page}
        </div>
        <div class="book-leaf">
          <div class="book-folio" aria-hidden="true">${riverFish}</div>
          ${page}
        </div>
      </div>
      <span class="folio-number" aria-hidden="true">1</span><span class="folio-number" aria-hidden="true">2</span>
      <footer class="book-pagination">
        <span aria-live="polite">1 / 2</span>
        <button class="book-turn" type="button">${text.nextPage}</button>
      </footer>
    </section>`);
    const book = this.modalRoot.querySelector<HTMLElement>('.fish-book')!;
    const spread = book.querySelector<HTMLElement>('.book-spread')!;
    const position = book.querySelector<HTMLElement>('.book-pagination span')!;
    const turn = book.querySelector<HTMLButtonElement>('.book-turn')!;
    turn.onclick = () => {
      const secondPage = book.dataset.page !== '2';
      book.dataset.page = secondPage ? '2' : '1';
      position.textContent = secondPage ? '2 / 2' : '1 / 2';
      turn.textContent = secondPage ? text.previousPage : text.nextPage;
      spread.scrollTop = 0;
    };
    const slots = this.modalRoot.querySelectorAll<HTMLElement>('.fish-slot');
    const remaining = fish.filter(entry => !caught.some(record => record.id === entry.id));
    remaining.forEach((entry, i) => slots[caught.length + i].style.setProperty('--silhouette', fishSilhouette(entry)));
    caught.forEach(({ id, count }, i) => {
      const entry = fish.find(fish => fish.id === id)!;
      const slot = slots[i];
      slot.removeAttribute('aria-label');
      slot.dataset.rarity = entry.rarity;
      const icon = document.createElement('canvas');
      icon.width = fishArtWidth * 2; icon.height = fishArtHeight * 2;
      icon.setAttribute('aria-hidden', 'true');
      drawFish(icon, entry);
      const name = document.createElement('strong');
      name.textContent = entry.name;
      const rarity = document.createElement('small');
      rarity.textContent = rarityName[entry.rarity];
      const total = document.createElement('b');
      total.className = 'fish-count'; total.textContent = '×' + count;
      total.setAttribute('aria-label', count + ' caught');
      slot.append(icon, name, rarity, total);
    });
  }
  pause(settings: Settings, playing: boolean) {
    const rangeField = (label: string, setting: 'volume' | 'fxVolume' | 'sensitivity') => {
      const { min, max, step } = setting === 'sensitivity' ? mouseSensitivity : { min: 0, max: 1, step: 0.01 };
      const fill = (settings[setting] - min) / (max - min) * 100;
      const percent = Math.round(settings[setting] * 100);
      return `<label>${label}<span class="volume-field">
        <input data-setting="${setting}" type="range" min="${min}" max="${max}" step="${step}"
          value="${settings[setting]}" style="--volume: ${fill}%" aria-valuetext="${percent}%">
        <span aria-hidden="true">${percent}%</span>
      </span></label>`;
    };
    this.show('pause', `<section class="panel menu" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <header class="menu-heading">${portrait('cat')}<h2 id="pause-title">${text.paused}</h2></header>
      <div class="fields">
        <label>${text.music} <input data-setting="music" type="checkbox" ${settings.music ? 'checked' : ''}></label>
        ${rangeField(text.volume, 'volume')}
        <label>${text.effects} <input data-setting="effects" type="checkbox" ${settings.effects ? 'checked' : ''}></label>
        ${rangeField(text.fxVolume, 'fxVolume')}
        ${rangeField(text.sensitivity, 'sensitivity')}
        <div class="quality-field" role="radiogroup" aria-labelledby="quality-label">
          <span id="quality-label">${text.quality}</span>
          <div class="quality-options">${(['low', 'medium', 'high'] as const).map(value =>
            `<label><input type="radio" name="quality" data-setting="quality" value="${value}"
              ${settings.quality === value ? 'checked' : ''}><span>${text[value]}</span></label>`).join('')}</div>
        </div>
      </div>
      ${controls}
      <div class="modal-actions"><button class="primary" data-action="resume">${text.resume}<kbd aria-hidden="true">${shortcuts.pause}</kbd></button>
        ${playing ? `<button class="ghost" data-action="mainMenu">${text.mainMenu}</button>
        <button class="ghost" data-action="newGame">${text.newGame}</button>` : ''}</div>
      </section>`);
    for (const element of this.modalRoot.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      element.oninput = () => {
        const key = element.dataset.setting as keyof Settings;
        const value = element.type === 'checkbox' ? element.checked : element.type === 'radio' ? element.value : element.valueAsNumber;
        if (typeof value === 'number') {
          const percent = Math.round(value * 100) + '%';
          const fill = (value - Number(element.min)) / (Number(element.max) - Number(element.min));
          element.style.setProperty('--volume', fill * 100 + '%');
          element.setAttribute('aria-valuetext', percent);
          element.nextElementSibling!.textContent = percent;
        }
        this.setting(key, value);
      };
    }
  }
  confirm() {
    this.show('confirm', `<section class="panel menu" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="reset-warning">
      ${portrait('cat')}<h2 id="confirm-title">${text.confirm}</h2><p id="reset-warning">${text.resetWarning}</p>
      <div class="modal-actions"><button class="primary" data-action="cancel">${text.cancel}</button>
        <button class="ghost danger" data-action="reset">${text.newGame}</button></div></section>`);
  }
}
