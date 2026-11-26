# FLORAL MEOW

Небольшая одиночная 3D-игра для браузера. Котик знакомится с кроликом-садовником Пипом, собирает синие цветы, открывает калитку и помогает лисёнку Финчу на другом берегу. Игровой интерфейс и диалоги по умолчанию на английском.

## Запуск

Установите Node.js 22.12 или новее в ветке 22, 24 или 26+. В PowerShell выполните:

```powershell
Set-Location 'C:\Dev\floral-meow'
npm.cmd ci
npm.cmd run dev
```

Откройте адрес Vite из терминала и нажмите **Begin exploring**. Игровой прогресс и настройки записываются в LocalStorage текущего браузера и адреса. Сеть после загрузки файлов игре не нужна.

| Действие | Управление |
| --- | --- |
| Перемещение | WASD или стрелки |
| Камера | Мышь после щелчка по сцене или перетаскивание с зажатой левой кнопкой |
| Приближение | Колесо мыши |
| Прыжок | Space |
| Разговор и сбор | E |
| Пауза и закрытие окна | Esc |
| Музыка и наушники | M |

Меню паузы позволяет настроить качество, громкость и звуковые эффекты. **New game** запрашивает подтверждение и сбрасывает прохождение, сохраняя настройки.

## Сборка и проверки

```powershell
npm.cmd run typecheck
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run test:e2e
npm.cmd run build
npm.cmd run preview
```

Артефакт находится в `dist`. Для локальной проверки используйте адрес Vite Preview. На статическом хостинге раздавайте содержимое `dist` с `index.html` в корне выбранного URL. Относительные пути поддерживают размещение во вложенном каталоге.

Локальная проверка упаковки OpenGame запускается командой `opengame check . --build`. Настройки сборки описаны в `opengame.json`. [Официальное руководство по упаковке](https://docs.opengame.io/guides/packaging)

## Где менять игру

| Задача | Файл |
| --- | --- |
| Изменить скорость или прыжок | `src/game/GameConfig.ts`, объект `movement` |
| Добавить NPC | `src/content/world.ts`, массив нужной зоны `npcs` |
| Добавить цветок | `src/content/world.ts`, массив `flowers` с ID квеста и координатами |
| Добавить квест | `src/content/world.ts`, массив `quests`, связать NPC, цветы и условия |
| Добавить зону | `src/content/world.ts`, новая запись `Zone` и соединение с миром по [руководству](docs/CONTENT_GUIDE.md) |
| Подключить GLB котика | Положить файл в `public/assets/models` и задать `playerModel` в `src/game/GameConfig.ts` |
| Изменить интерфейс и тексты | `src/styles/main.css`, `src/content/strings.ts` и диалоги в `src/content/world.ts` |

В разработке, а также в собранной игре по адресу с `?debug`, клавиша **F3** показывает статистику. Команды `floralDebug.snapshot()`, `floralDebug.colliders(true)`, `floralDebug.checkpoint('near-bank')` и `floralDebug.clearSave()` доступны в консоли при включённом режиме разработки. Перемещение к чекпоинту учитывает открытые зоны.

[Дизайн](docs/GAME_DESIGN.md) · [Архитектура](docs/ARCHITECTURE.md) · [Контент](docs/CONTENT_GUIDE.md) · [Статус](docs/STATUS.md)
