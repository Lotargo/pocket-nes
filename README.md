<div align="center">
  <img src="docs/banner.jpg" alt="Pocket 16-Bit: Портативная 16-битная приставка Sega Mega Drive в браузере" width="100%" />
</div>

# Pocket 16-Bit

Портативная 16-битная ретро-приставка **Sega Mega Drive / Genesis** прямо в браузере на базе **Angular 21**, **Nostalgist** и WebAssembly-ядра **Genesis Plus GX**. Работает полностью на стороне клиента и собирается в статику для **GitHub Pages**.

<div align="center">
  <img src="docs/pocket-16bit-showcase.png" alt="Главное меню Pocket 16-Bit, настройки управления, Sonic the Hedgehog на экране 3D-приставки и Green Hill Zone в полноэкранном режиме с CRT" width="100%" />
</div>

## Возможности

- **10 встроенных игр** в каталоге (`public/roms/catalog.json`):
  - *Homebrew и порты:* Fix-It Felix Jr., Old Towers, Cave Story MD, IK+ Deluxe, Mega Cheril Perils, Papi Commando Remix.
  - *Классика:* Mortal Kombat II, Sonic the Hedgehog, Streets of Rage 2, Comix Zone.
- **Свои ROM-файлы в браузере:** перетаскивание или загрузка `.bin`, `.md`, `.gen`, `.smd`, `.sms`, `.gg` с проверкой заголовка и хранением в `IndexedDB`.
- **Интерактивная 3D-приставка (Blender + Three.js):** 6-кнопочный корпус (`docs/pocket-16bit.blend` -> `public/models/pocket-16bit.glb`) с живым 4:3 экраном, физическим ходом кнопок `X / Y / Z`, `A / B / C`, `START`, `MODE`, наклоном крестовины D-Pad и свободным обзором мышкой.
- **Клавиатура и геймпады:** автоопределение геймпадов **PS4 / PS5** и **Xbox**, переключение профилей и живое переназначение клавиш клавиатуры (`localStorage`).
- **Полноэкранный режим и CRT:** разворачивание `4:3` экрана на весь монитор (`F`) с плавающей панелью управления, сканлайнами CRT, выключением звука (`M`) и быстрыми сохранениями (`Save / Load State` в `IndexedDB`).

## Игра на телефоне

После запуска картриджа игра разворачивается в формате 4:3. Держите телефон горизонтально, чтобы кнопки были по бокам экрана, или вертикально, чтобы они располагались под игрой.

![Sonic the Hedgehog на телефоне с одновременно нажатыми кнопками «Вправо» и B](docs/pocket-16bit-touch.png)

Ведите палец по крестовине для смены направления, в том числе по диагонали. Верните его в центр, чтобы остановиться. Вторым пальцем можно скользить между кнопками A/B/C и X/Y/Z. При переходе в другое приложение игра встаёт на паузу.

В разделе **Меню → Управление → Сенсорное управление** можно отключить виброотклик и скрыть игровые кнопки в полном экране. Значок геймпада в левом верхнем углу возвращает кнопки. Настройки сохраняются в браузере. Виброотклик доступен на устройствах с поддержкой Vibration API.

## Управление по умолчанию

| Действие | Клавиша |
|---|---|
| Крестовина (`UP / DOWN / LEFT / RIGHT`) | `↑` `↓` `←` `→` |
| Кнопки `A / B / C` | `Z` / `X` / `C` |
| Кнопки `X / Y / Z` | `A` / `S` / `D` |
| `START` / `MODE` | `Enter` / `Right Shift` |
| Пауза / Меню | `P` / `Esc` |
| Полный экран | `F` |
| Звук вкл/выкл | `M` |

## Локальный запуск и сборка

Требования: **Node.js** (v20+).

```bash
# Установка зависимостей
npm install

# Запуск локального dev-сервера
npm start

# Проверка линтера
npm run lint

# Сборка статики для GitHub Pages (в dist/app)
npm run build:gh-pages
```

## Стек

- **Frontend и 3D:** Angular 21, Three.js (WebGL + GLTFLoader), Tailwind CSS v4, Angular Material Icons
- **3D-модель** · [Исходник Blender 5.2](docs/pocket-16bit.blend) · [GLB](public/models/pocket-16bit.glb) · [Рендер](docs/pocket-16bit.png)
- **Эмуляция:** `nostalgist` + `genesis_plus_gx_libretro` (WASM)
- **Хранение:** `IndexedDB` (пользовательские ROM-ы и сейвы) + `localStorage` (раскладка клавиш)
