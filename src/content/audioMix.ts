import type { CueName } from './foleyClips';

// Общие уровни. Для личных настроек без конфликтов используйте audioMix.local.ini.
// 0 — выключить, 0.5 — половина амплитуды, 1 — исходный уровень, выше 1 — усилить.
// После сохранения обновите страницу в режиме разработки. Для dist повторите npm run build.
export const audioMix = {
  music: {
    menu: 0.48,       // Главное меню
    main: 0.4,        // Долина и свободная прогулка
    pip: 0.48,        // Тема Пипа
    hazel: 0.48,      // Тема Хейзел
    cave: 0.6,        // Пещера
  },
  // Окружение и отдельные эффекты зависят от ползунка Effects volume.
  ambience: {
    river: 0.43,      // Река вблизи берега
    forest: 0.62,     // Лес и птицы
    wind: 0.6,        // Максимум ветра на вершине
  },
  effects: {
    // Интерфейс и задания
    ui: 0.70,         // Нажатие
    hint: 0.75,       // Наведение
    book: 0.78,       // Открытие журнала рыбалки
    equip: 0.55,      // Переключение слота клавишей
    dialogue: 0.82,   // Начало разговора
    gather: 0.66,     // Срыв одного цветка
    quest: 0.86,      // Начало задания
    bouquet: 0.86,    // Собран последний нужный цветок
    turnIn: 0.86,     // Передача букета
    reward: 0.75,     // Получение подарка
    checkpoint: 0.5,  // Контрольная точка
    portal: 0.76,     // Проход в пещеру и обратно

    // Движение и вода
    turf: 0.5,        // Шаги по траве
    stone: 0.5,       // Шаги по камням и в пещере
    wood: 0.48,       // Шаги по дереву
    jump: 0.72,       // Свист воздуха при прыжке
    trip: 0.72,       // Падение
    rise: 0.84,       // Подъём после падения
    sink: 0.6,        // Погружение камня
    splash: 0.65,     // Падение в воду
    meow: 0.80,       // Мяуканье (меню ×⅔, падение в пещеру ×0.55)

    // Снаряжение, растения и пещера
    sword: 0.8,       // Взмах меча
    strike: 0.54,     // Попадание мечом
    shield: 0.90,     // Удар в щит
    warning: 1.4,     // Подготовка к атаке
    lunge: 0.99,      // Выпад кусачего растения
    snap: 0.90,       // Клацанье при промахе
    bite: 0.96,       // Укус на поляне
    caveLunge: 0.97,  // Рык пещерного цветка
    caveBite: 0.98,   // Укус в пещере
    crack: 2,         // Трещины на вершине
    crystal: 0.62,    // Касание кристалла
    collapse: 2,      // Обвал

    // Рыбалка
    cast: 0.80,       // Заброс
    floatLand: 0.8,   // Поплавок касается воды
    floatBite: 0.8,   // Поклёвка
    reel: 0.66,       // Подмотка лески
    catchSplash: 0.7, // Всплеск при подсечке
    catchFish: 0.83,  // Окно с уловом
  } satisfies Record<CueName, number>,
};

// Read the optional local file at build time, including in an offline iframe.
const files = import.meta.glob<string>('./audioMix.local.ini', { query: '?raw', import: 'default', eager: true });
const local = files['./audioMix.local.ini'];
if (local) {
  let section: Record<string, number> | undefined;
  for (const raw of local.split('\n')) {
    const line = raw.split('#')[0].trim();
    if (line.startsWith('[')) {
      const name = line.slice(1, -1);
      section = name === 'music' || name === 'ambience' || name === 'effects' ? audioMix[name] : undefined;
      continue;
    }
    const pair = /^(\w+)\s*=\s*(\d+(?:[.,]\d+)?)$/.exec(line);
    if (!section || !pair || !Object.hasOwn(section, pair[1])) continue;
    const value = Number(pair[2].replace(',', '.'));
    if (Number.isFinite(value)) section[pair[1]] = value;
  }
}
