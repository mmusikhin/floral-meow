import './styles/main.css';
import { text } from './content/strings';
import { PhysicsWorld } from './core/PhysicsWorld';
import { Game } from './game/Game';
import { TITLE } from './game/GameConfig';

const root = document.querySelector<HTMLElement>('#game')!;
async function boot() {
  try {
    document.title = TITLE;
    const physics = await PhysicsWorld.create();
    new Game(root, physics);
  } catch (cause) {
    console.error('FLORAL MEOW failed to start', cause);
    const shell = document.createElement('section');
    shell.className = 'boot-error panel';
    const message = document.createElement('p'), retry = document.createElement('button');
    message.textContent = text.error; retry.textContent = text.retry; retry.className = 'primary';
    retry.onclick = () => location.reload();
    shell.append(message, retry); root.replaceChildren(shell);
  }
}
void boot();
