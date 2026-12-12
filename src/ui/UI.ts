import { shortcuts, TITLE } from '../game/GameConfig';
import { text } from '../content/strings';
import { achievements } from '../content/achievements';
import type { Achievement } from '../content/achievements';
import type { FlowerKind, NPC } from '../content/types';
import type { Settings } from '../systems/Progress';
import { equipment, flowerSlot, gifts, slotKeys } from '../content/equipment';
import type { Equipment, Gift } from '../content/equipment';
import { drawEquipment } from './EquipmentIcon';
import { fish, rarityName } from '../content/fish';
import type { Fish } from '../content/fish';
import type { FishCatch } from '../content/fish';
import { drawFish, fishArtHeight, fishArtWidth } from '../world/FishArt';
import { Minimap } from './Minimap';

export type Modal = 'none' | 'dialogue' | 'pause' | 'confirm' | 'book' | 'reward' | 'catch';
const actions = ['continueGame', 'mainMenu', 'music', 'book', 'pause', 'resume', 'newGame', 'cancel', 'reset', 'close'] as const;
const menuVideo = new URL('../art/menu-fishing.webm', import.meta.url).href;
const menuPoster = new URL('../art/menu-fishing.webp', import.meta.url).href;
const meadowDaisies = new URL('../art/meadow-daisies.webp', import.meta.url).href;
const seal = '<span class="flower-seal" aria-hidden="true">✿</span>';
// Cell indices in the 3 × 3 achievement atlas, in reading order.
const achievementArt: Record<Achievement, number> = {
  'clean-river': 0, 'clean-glade': 1, summit: 2, 'clean-cave': 3,
  'story-complete': 4, 'first-fish': 5, 'legendary-fish': 6,
};
export type Action = typeof actions[number];
interface ObjectiveProgress { kind: FlowerKind; value: number; total: number }
export class UI {
  readonly surface: HTMLCanvasElement;
  readonly minimap: Minimap;
  readonly debug: HTMLPreElement;
  private readonly overlay: HTMLElement;
  private readonly start: HTMLElement;
  private readonly backdrop: HTMLVideoElement;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly continueButton: HTMLButtonElement;
  private readonly newGameButton: HTMLButtonElement;
  private readonly modalRoot: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly notice: HTMLElement;
  private readonly achievementNotices: HTMLElement;
  private readonly zone: HTMLElement;
  private readonly musician: HTMLButtonElement;
  private readonly label: HTMLElement;
  private readonly shade: HTMLElement;
  private readonly count: HTMLElement;
  private readonly objectiveMeter: HTMLProgressElement;
  private readonly objectiveFill: HTMLElement;
  private readonly slots: HTMLButtonElement[];
  private readonly bookButton: HTMLButtonElement;
  private toastTimer = 0;
  private previousFocus: HTMLElement | null = null;
  modal: Modal = 'none';

  constructor(root: HTMLElement, private readonly action: (action: Action) => void,
    private readonly setting: (key: keyof Settings, value: boolean | number | string) => void,
    selectSlot: (index: number) => void, controlSound: () => void) {
    root.innerHTML = `
      <canvas id="view" aria-label="${TITLE}" tabindex="-1"></canvas>
      <video id="menu-backdrop" muted loop playsinline preload="none" poster="${menuPoster}" aria-hidden="true"></video>
      <div class="vignette" aria-hidden="true"></div>
      <div id="hud">
        <section class="objective" aria-label="${text.objective}">
          <div class="objective-kicker">${seal}${text.diary}</div>
          <div class="objective-row"><p id="objective" aria-live="polite"></p><span id="count" hidden></span></div>
          <div class="objective-track" hidden>
            <progress id="objective-meter" aria-label="Flowers collected" value="0" max="1"></progress>
            <span class="objective-fill" aria-hidden="true"></span>
          </div>
        </section>
        <aside class="navigation" aria-label="${text.map}">
          <div class="map-shell"><canvas id="map" aria-label="${text.map}"></canvas><span class="north" aria-hidden="true">N</span></div>
          <span id="zone"></span>
        </aside>
        <div id="npc-label" class="npc-label" hidden></div>
        <div id="prompt" hidden><kbd>E</kbd><span></span></div>
        <div id="notice" role="status" hidden></div>
        <div class="controls">
          <span><kbd>WASD</kbd> ${text.move}</span>
          <span><kbd>SHIFT</kbd> ${text.sprint}</span>
          <span><kbd>SPACE</kbd> ${text.jump}</span>
          <span><kbd>E</kbd> ${text.interact}</span>
        </div>
        <div class="gear-bar" role="group" aria-label="Inventory">
          ${slotKeys.map((_, index) => `<button class="gear-slot${index === flowerSlot ? ' flower-slot' : ''}" aria-keyshortcuts="${index + 1}" type="button">
            <kbd aria-hidden="true">${index + 1}</kbd><canvas width="48" height="48" aria-hidden="true"></canvas>
            ${index === flowerSlot ? '<span class="slot-flower" aria-hidden="true">✿</span><b class="slot-count" hidden></b>' : ''}
          </button>`).join('')}
        </div>
        <div class="buttons" role="group" aria-label="Quick actions">
          <button id="music" class="icon" data-action="music" title="${text.music} (${shortcuts.music})" aria-label="${text.music}" aria-keyshortcuts="${shortcuts.music}">
            <span class="music-symbol" aria-hidden="true"><i></i></span><kbd aria-hidden="true">${shortcuts.music}</kbd>
          </button>
          <button class="icon" data-action="book" hidden title="${text.book} (${shortcuts.book})" aria-label="${text.book}" aria-keyshortcuts="${shortcuts.book}">
            <span class="book-symbol" aria-hidden="true"></span><kbd aria-hidden="true">${shortcuts.book}</kbd>
          </button>
          <button class="icon" data-action="pause" title="${text.pause} (${shortcuts.pause})" aria-label="${text.pause}" aria-keyshortcuts="${shortcuts.pause}">
            <span class="pause-symbol" aria-hidden="true"></span><kbd aria-hidden="true">${shortcuts.pause}</kbd>
          </button>
        </div>
      </div>
      <div id="start">
        <header class="brand">
          <img class="brand-daisies" src="${meadowDaisies}" width="680" height="340" alt="">
          <h1 aria-label="${TITLE}">Floral <em>Meow</em></h1>
        </header>
        <div class="start-actions">
          <button class="primary" data-action="continueGame" type="button" hidden disabled>${text.continue}<span aria-hidden="true">›</span></button>
          <button class="primary" data-action="newGame" type="button">${text.newGame}<span aria-hidden="true">›</span></button>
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
    this.reducedMotion.addEventListener('change', () => this.updateMenuBackdrop());
    this.continueButton = get('#start [data-action="continueGame"]');
    this.newGameButton = get('#start [data-action="newGame"]');
    this.objective = get('#objective'); this.prompt = get('#prompt'); this.notice = get('#notice');
    this.achievementNotices = get('#achievement-notices');
    this.zone = get('#zone'); this.musician = get<HTMLButtonElement>('#music'); this.label = get('#npc-label');
    this.shade = get('#shade'); this.count = get('#count');
    this.objectiveMeter = get<HTMLProgressElement>('#objective-meter');
    this.objectiveFill = get('.objective-fill');
    this.slots = [...root.querySelectorAll<HTMLButtonElement>('.gear-slot')];
    this.bookButton = get<HTMLButtonElement>('[data-action="book"]');
    this.slots.forEach((button, index) => { button.onclick = () => selectSlot(index); });
    root.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
      if (button && !button.disabled && !button.matches('[data-action], .gear-slot')) controlSound();
    }, { capture: true });
    root.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-action]') : null;
      const action = actions.find(action => action === button?.dataset.action);
      if (action) this.action(action);
    });
    root.addEventListener('change', event => {
      if (event.target instanceof HTMLElement && event.target.matches('[data-setting]')) controlSound();
    });
    this.modalRoot.addEventListener('keydown', event => this.handleModalTab(event));
  }

  started(value: boolean) {
    this.start.hidden = value;
    this.overlay.classList.toggle('playing', value);
    this.updateMenuBackdrop();
    if (value) this.surface.focus({ preventScroll: true });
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
    (canContinue ? this.continueButton : this.newGameButton).focus({ preventScroll: true });
  }
  private pulse(element: HTMLElement) {
    if (this.reducedMotion.matches) return;
    for (const animation of element.getAnimations()) animation.cancel();
    element.animate([{ scale: '1' }, { scale: '1.13', offset: 0.38 }, { scale: '1' }], {
      duration: 230, easing: 'ease-out',
    });
  }
  setInventory(items: readonly (Equipment | null)[], selected: number, flowers: { kind: FlowerKind; count: number } | undefined, journal: boolean) {
    this.bookButton.hidden = !journal;
    this.slots.forEach((button, index) => {
      const item = items[index];
      const kind = flowers?.kind;
      const label = (index + 1) + ' · ' + (index === flowerSlot
        ? flowers ? flowers.count + ' ' + flowers.kind + ' flowers' : 'Flower pouch'
        : item ? equipment[item].name : 'Empty');
      if (button.title !== label) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
      const pressed = String(index === selected);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      if (index === flowerSlot) {
        button.dataset.flower = kind ?? '';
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
  setObjective(message: string, progress?: ObjectiveProgress) {
    if (this.objective.textContent !== message) this.objective.textContent = message;
    const count = progress ? `${progress.value}/${progress.total}` : '';
    this.count.hidden = this.objectiveMeter.parentElement!.hidden = !progress;
    if (this.count.textContent !== count) {
      this.count.textContent = count;
      if (progress?.value) this.pulse(this.count);
    }
    this.objectiveMeter.max = progress?.total ?? 1;
    this.objectiveMeter.value = progress?.value ?? 0;
    const fraction = this.objectiveMeter.position;
    this.objectiveFill.style.scale = `${fraction} 1`;
    this.objectiveFill.dataset.flower = progress?.kind ?? '';
    this.count.classList.toggle('complete', fraction === 1);
  }
  setMusic(on: boolean) {
    this.musician.setAttribute('aria-pressed', String(on));
    const checkbox = this.modalRoot.querySelector<HTMLInputElement>('[data-setting="music"]');
    if (checkbox) checkbox.checked = on;
  }
  setPrompt(message?: string, shortcut = 'E', urgent = false) {
    const key = this.prompt.firstElementChild as HTMLElement;
    key.hidden = !shortcut;
    if (key.textContent !== shortcut) key.textContent = shortcut;
    const label = this.prompt.lastElementChild!;
    if (label.textContent !== (message ?? '')) label.textContent = message ?? '';
    if (this.prompt.classList.contains('urgent') !== urgent) this.prompt.classList.toggle('urgent', urgent);
    this.prompt.hidden = !message;
  }
  npcLabel(message?: string, x = 0, y = 0) {
    this.label.hidden = !message;
    if (!message) return;
    if (this.label.textContent !== message) this.label.textContent = message;
    this.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`;
  }
  fade(value: number, caveTransition = false) {
    this.shade.classList.toggle('cave-transition', caveTransition);
    this.shade.style.opacity = String(value);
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
    const duration = 5500;
    card.style.setProperty('--achievement-duration', `${duration}ms`);
    this.achievementNotices.prepend(card);
    window.setTimeout(() => card.remove(), duration);
  }
  clearAchievements() { this.achievementNotices.replaceChildren(); }

  private handleModalTab(event: KeyboardEvent) {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const active = document.activeElement;
    // Keep the pause shortcut on Resume and let Tab navigate the other controls.
    if (this.modal === 'pause' && !event.shiftKey && active?.matches('[data-action="resume"]')) return;
    event.stopPropagation();
    const controls = [...this.modalRoot.querySelectorAll<HTMLElement>(':is(button, input, select):enabled:not([hidden])')]
      .filter(control => control.getClientRects().length);
    const edge = event.shiftKey ? controls.at(0) : controls.at(-1);
    if (active === edge) {
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls.at(0))?.focus();
    }
  }

  private show(modal: Modal, markup: string, initial?: string) {
    if (this.modal === 'none') this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.modal = modal; this.modalRoot.className = modal; this.modalRoot.innerHTML = markup;
    this.modalRoot.hidden = false;
    this.overlay.inert = this.surface.inert = this.start.inert = true;
    this.modalRoot.querySelector<HTMLElement>(initial ?? 'button')?.focus({ preventScroll: true });
  }
  close() {
    this.modal = 'none'; this.modalRoot.hidden = true; this.modalRoot.replaceChildren();
    this.overlay.inert = this.surface.inert = this.start.inert = false;
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
    this.previousFocus = null;
  }
  dialogue(npc: NPC, message: string, choices: readonly { label: string; action: () => void }[]) {
    this.show('dialogue', `<section class="dialog-card panel" role="dialog" aria-modal="true" aria-labelledby="speaker" aria-describedby="line">
      <header class="speaker"><span class="speaker-mark" data-animal="${npc.animal}" aria-hidden="true"></span>
        <div><h2 id="speaker"></h2><small id="role"></small></div>
      </header>
      <div class="dialog-copy"><p id="line"></p><div class="modal-actions">
        <button class="ghost" data-action="close">${text.close}</button>
      </div></div></section>`);
    this.modalRoot.querySelector('#speaker')!.textContent = npc.name;
    this.modalRoot.querySelector('#role')!.textContent = npc.role;
    this.modalRoot.querySelector('#line')!.textContent = message;
    const close = this.modalRoot.querySelector<HTMLButtonElement>('[data-action="close"]')!;
    for (const choice of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary';
      button.textContent = choice.label;
      button.onclick = choice.action;
      close.before(button);
    }
    this.modalRoot.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true });
  }
  reward<T extends Gift>(name: string, message: string, items: readonly T[], choose: (item: T) => void, title = 'Choose a gift') {
    this.show('reward', `<section class="panel reward-card" role="dialog" aria-modal="true" aria-labelledby="reward-title">
      ${seal}<h2 id="reward-title">${title}</h2><p class="reward-line"></p>
      <div class="reward-options">${items.map(item => `<button type="button" class="reward-option">
        <canvas width="48" height="48" aria-hidden="true"></canvas>
        <strong>${gifts[item].name}</strong><span>${gifts[item].description}</span>
      </button>`).join('')}</div>
    </section>`);
    this.modalRoot.querySelector('.reward-line')!.textContent = name + ' · ' + message;
    this.modalRoot.querySelectorAll<HTMLButtonElement>('.reward-option').forEach((button, index) => {
      drawEquipment(button.querySelector('canvas')!, items[index]);
      button.onclick = () => choose(items[index]);
    });
  }
  fishingKit(claim: () => void) {
    this.show('reward', `<section class="panel reward-card" role="dialog" aria-modal="true" aria-labelledby="kit-title">
      ${seal}<h2 id="kit-title">Fishing rod &amp; journal</h2>
      <p class="reward-line">Hazel · Something for your next visit to the river.</p>
      <button type="button" class="reward-option fishing-kit">
        <span class="kit-icons" aria-hidden="true"><canvas width="48" height="48"></canvas><span class="book-symbol"></span></span>
        <strong>Take the fishing rod and journal</strong>
        <span>Equip the rod with <kbd>3</kbd>. Left-click at the river to cast and click again when the float dips.
          Open your journal with <kbd>B</kbd> to see what you caught.</span>
      </button>
    </section>`);
    const button = this.modalRoot.querySelector<HTMLButtonElement>('.fishing-kit')!;
    drawEquipment(button.querySelector('canvas')!, 'rod');
    button.onclick = claim;
  }

  catchFish(caught: Fish) {
    this.show('catch', `<section class="panel catch-card" role="dialog" aria-modal="true" aria-labelledby="catch-title">
      ${seal}<h2 id="catch-title">Fish caught!</h2>
      <div class="catch-specimen" data-rarity="${caught.rarity}">
        <canvas width="${fishArtWidth * 2}" height="${fishArtHeight * 2}" aria-hidden="true"></canvas>
        <strong>${caught.name}</strong><small>${rarityName[caught.rarity]}</small>
      </div>
      <button type="button" class="primary" data-action="close">Nice!</button>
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
          <div class="book-folio" aria-hidden="true"><img src="${meadowDaisies}" width="680" height="340" alt=""></div>
          ${page}
        </div>
      </div>
      <footer class="book-pagination">
        <span aria-live="polite">1 / 2</span>
        <button class="book-turn" type="button">${text.nextPage}</button>
      </footer>
    </section>`);
    const journal = this.modalRoot.querySelector<HTMLElement>('.fish-book')!;
    const spread = journal.querySelector<HTMLElement>('.book-spread')!;
    const position = journal.querySelector<HTMLElement>('.book-pagination span')!;
    const turn = journal.querySelector<HTMLButtonElement>('.book-turn')!;
    turn.onclick = () => {
      const secondPage = journal.dataset.page !== '2';
      journal.dataset.page = secondPage ? '2' : '1';
      position.textContent = secondPage ? '2 / 2' : '1 / 2';
      turn.textContent = secondPage ? text.previousPage : text.nextPage;
      spread.scrollTop = 0;
    };
    const slots = this.modalRoot.querySelectorAll<HTMLElement>('.fish-slot');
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
    const volumeField = (label: string, setting: 'volume' | 'fxVolume') => {
      const percent = Math.round(settings[setting] * 100);
      return `<label>${label}<span class="volume-field">
        <input data-setting="${setting}" type="range" min="0" max="1" step="0.01"
          value="${settings[setting]}" style="--volume: ${percent}%">
        <span aria-hidden="true">${percent}%</span>
      </span></label>`;
    };
    this.show('pause', `<section class="panel menu" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <header class="menu-heading">${seal}<h2 id="pause-title">${text.paused}</h2></header>
      <div class="fields">
        <label>${text.music} <input data-setting="music" type="checkbox" ${settings.music ? 'checked' : ''}></label>
        ${volumeField(text.volume, 'volume')}
        <label>${text.effects} <input data-setting="effects" type="checkbox" ${settings.effects ? 'checked' : ''}></label>
        ${volumeField(text.fxVolume, 'fxVolume')}
        <label>${text.quality} <select data-setting="quality">${(['low', 'medium', 'high'] as const).map(value =>
          `<option value="${value}" ${settings.quality === value ? 'selected' : ''}>${text[value]}</option>`).join('')}</select></label>
      </div>
      <div class="modal-actions"><button class="primary" data-action="resume">${text.resume}<kbd aria-hidden="true">${shortcuts.pause}</kbd></button>
        ${playing ? `<button class="ghost" data-action="mainMenu">${text.mainMenu}</button>` : ''}
        <button class="ghost" data-action="newGame">${text.newGame}</button></div>
      </section>`, '[data-action="resume"]');
    for (const element of this.modalRoot.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
      element.oninput = () => {
        const key = element.dataset.setting as keyof Settings;
        const value = element instanceof HTMLInputElement ? element.type === 'checkbox' ? element.checked : element.valueAsNumber : element.value;
        if (typeof value === 'number') {
          const percent = Math.round(value * 100) + '%';
          element.style.setProperty('--volume', percent);
          element.nextElementSibling!.textContent = percent;
        }
        this.setting(key, value);
      };
    }
  }
  confirm() {
    this.show('confirm', `<section class="panel menu" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="reset-warning">
      <h2 id="confirm-title">${text.confirm}</h2><p id="reset-warning">${text.resetWarning}</p>
      <div class="modal-actions"><button class="primary" data-action="cancel">${text.cancel}</button>
        <button class="ghost danger" data-action="reset">${text.newGame}</button></div></section>`);
  }
}
