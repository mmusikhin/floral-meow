# Лицензии зависимостей и ресурсов

Геометрия персонажей и окружения создаётся кодом проекта. Для персонажей используются WebP-атласы из `src/art/`. Прикреплённое изображение использовалось как референс и не входит в сборку.

Сборка включает пять музыкальных тем, петли реки, леса и ветра и банк эффектов из `public/audio/`. В приложении используются также записи проекта для взмаха мечом, приводнения поплавка и поклёвки. Источники и лицензии сторонних аудиоматериалов с подтверждённым происхождением перечислены отдельно. [Источники аудио](docs/AUDIO_SOURCES.md)

| Пакет | Роль | Лицензия |
| --- | --- | --- |
| Three.js | Рендеринг, геометрия и загрузка GLB | [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE) |
| Rapier 3D Compat | Физика и капсульный контроллер | [Apache-2.0](https://github.com/dimforge/rapier/blob/master/LICENSE) |
| TypeScript | Проверка типов | [Apache-2.0](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) |
| Vite | Разработка и сборка | [MIT](https://github.com/vitejs/vite/blob/main/LICENSE) |
| Vitest | Проверки логики и физики | [MIT](https://github.com/vitest-dev/vitest/blob/main/LICENSE.md) |
| Playwright | Проверки в браузере | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE) |

Тексты лицензий двух библиотек, поставляемых браузеру, находятся в `public/licenses` и копируются в статическую сборку. Точные версии зависимостей приведены в `package-lock.json`.
