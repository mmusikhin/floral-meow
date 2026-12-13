# Лицензии зависимостей и ресурсов

Геометрия персонажей и окружения создаётся кодом проекта. Для персонажей используются WebP-атласы из `src/art/`. Портреты `forest-friends.svg`, иллюстрация рыбы в журнале и значки снаряжения нарисованы для проекта средствами SVG и Canvas 2D. Логотип `floral-meow.webp` создан для игры с помощью ImageGen. Изображения игр, изученных при разработке интерфейса, в сборку не входят.

Сборка включает пять музыкальных тем, петли реки, леса и ветра и два банка эффектов из `public/audio/`. В приложении используются также записи проекта для взмаха мечом, приводнения поплавка, поклёвки, наведения, щелчка, мяуканья и атак растений. Источники и лицензии сторонних аудиоматериалов с подтверждённым происхождением перечислены отдельно. [Источники аудио](docs/AUDIO_SOURCES.md)

| Пакет | Роль | Лицензия |
| --- | --- | --- |
| [Nunito](https://fontsource.org/fonts/nunito/about) | Текст и кнопки, локальный Latin WOFF2 | [SIL OFL 1.1](public/licenses/nunito.txt) |
| [Fraunces](https://fontsource.org/fonts/fraunces/about) | Заголовки, локальный Latin WOFF2 | [SIL OFL 1.1](public/licenses/fraunces.txt) |
| Three.js | Рендеринг, геометрия и загрузка GLB | [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE) |
| Rapier 3D Compat | Физика и капсульный контроллер | [Apache-2.0](https://github.com/dimforge/rapier/blob/master/LICENSE) |
| TypeScript | Проверка типов | [Apache-2.0](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) |
| Vite | Разработка и сборка | [MIT](https://github.com/vitejs/vite/blob/main/LICENSE) |
| Vitest | Проверки логики и физики | [MIT](https://github.com/vitest-dev/vitest/blob/main/LICENSE.md) |
| Playwright | Проверки в браузере | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE) |

Тексты лицензий двух библиотек и обоих шрифтов находятся в `public/licenses` и копируются в статическую сборку. Точные версии зависимостей приведены в `package-lock.json`.
