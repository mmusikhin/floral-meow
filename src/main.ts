import './styles/main.css';
import { text } from './content/strings';
import { TITLE } from './game/GameConfig';

const root = document.querySelector<HTMLElement>('#game')!;
const loading = document.querySelector<HTMLElement>('#boot')!;
const stage = loading.querySelector('p')!;
const meter = loading.querySelector('progress')!;

function showError(cause: unknown) {
  console.error('FLORAL MEOW stopped', cause);
  loading.remove();
  const shell = document.createElement('section');
  shell.className = 'boot-error panel';
  const heading = document.createElement('h2');
  heading.textContent = TITLE;
  const message = document.createElement('p'), retry = document.createElement('button');
  message.textContent = text.error; retry.textContent = text.retry; retry.className = 'primary';
  retry.onclick = () => location.reload();
  shell.innerHTML = '<span class="portrait" data-animal="cat" aria-hidden="true"></span>';
  shell.append(heading, message, retry); root.replaceChildren(shell);
  retry.focus({ preventScroll: true });
}

async function boot() {
  try {
    document.title = TITLE;
    const [{ PhysicsWorld }, { Game }, { loadCharacterCoats }] = await Promise.all([
      import('./core/PhysicsWorld'), import('./game/Game'), import('./world/CharacterCoats'),
    ]);
    stage.textContent = 'Preparing physics…';
    meter.value = 0.40;
    const [physics] = await Promise.all([PhysicsWorld.create(), loadCharacterCoats()]);
    stage.textContent = 'Growing the meadow…';
    meter.value = 0.72;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    new Game(root, physics, () => loading.remove(), showError);
  } catch (cause) {
    showError(cause);
  }
}
void boot();
