# ХЕНДОФФ: автоустановка scrcpy в POS Droid (2027-01-02, вечер)

> ✅ **ВЫПОЛНЕНО (2027-01-02, след. сессия):** оба дефекта исправлены + обе желательные правки и живая проверка GitHub сделаны; все проверки зелёные (lint, npm test 17/17, cargo test 15/15, build). Коммит **751cd0b** на `main`, **не пушен**. Файл можно удалять.

## Что было сделано в этой сессии (всё проверено, НО не закоммичено)

Задача из прошлого хэндоффа доведена до зелёных проверок. Изменения (все в рабочем дереве, ветка `main`, не закоммичены):

- `src-tauri/src/scrcpy.rs` — новый модуль: статус scrcpy, поиск в PATH, разбор JSON релиза GitHub, скачивание+распаковка в `<sdk>\scrcpy` (3 юнит-теста).
- `src-tauri/src/lib.rs` — команды `scrcpy_status`, `install_scrcpy` (прогресс через `ManagedProgress`, событие `sdk-progress`), в `generate_handler` добавлены.
- `src-tauri/src/api.rs` — `POST /api/scrcpy/install` (Bearer-проверка).
- `src-tauri/src/adb.rs` — `launch_scrcpy`: если scrcpy нет ни в SDK, ни в PATH → понятная ошибка «…нажмите „Установить scrcpy“…»; в тексте ошибки при сбое запуска тоже подсказка.
- `src/lib/types.ts` — интерфейс `ScrcpyStatus`.
- `src/lib/bridge.ts` — `getScrcpyStatus()`, `installScrcpy()`, эндпоинт в `API_ENDPOINTS`.
- `src/App.tsx` — состояние `scrcpyStatus`, обновление в `refreshAll`/`refreshQuiet` (только tauri), `handleInstallScrcpy`, прокинуты в `SetupView`.
- `src/components/SetupView.tsx` — карточка «scrcpy — зеркалирование телефона» со статусом/версией/путём и кнопкой «Установить scrcpy» / «Переустановить»; ЗА ОДНО исправлен старый баг отображения путей в таблице (одиночный `\` в шаблонных строках съедался — теперь `\\`).
- `docs/POS-DROID-AGENT-API.md` — строка `/api/scrcpy/install` в таблице.
- `tests/pos-droid.test.mjs` — тест «POS Droid v0.2.3: автоустановка scrcpy…» (17/17 зелёные).
- Версия 0.2.2 → **0.2.3** в `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (строка 3), `src-tauri/Cargo.lock` (после `name = "pos-droid"`).

Проверки (все зелёные): `npm run lint`, `npm test` (17/17), `cargo test --manifest-path src-tauri/Cargo.toml` (13/13), `npm run build`.

## Что ОБЯЗАТЕЛЬНО сделать перед коммитом (найдены 2 дефекта)

1. **Версия парсится грязно.** `scrcpy --version` первой строкой печатает `scrcpy 3.1 <https://github.com/Genymobile/scrcpy>`, а `check_scrcpy_version` в `scrcpy.rs` возвращает её целиком → в карточке будет «Установлен · scrcpy 3.1 <https://…>». Нужно: вынести чистый парсер, например
   `pub fn parse_scrcpy_version(output: &str) -> Option<String>` — взять первую строку, split по пробелам, вернуть первый токен, начинающийся с цифры (даст `3.1`); фолбэк — обрезанная первая строка. Использовать в `check_scrcpy_version`. Юнит-тест на парсер приветствуется (формат выше — реальный вывод scrcpy).
2. **Путь в статусе врёт, если scrcpy найден в PATH, а не в SDK.** Сейчас `scrcpy_status` всегда возвращает `path = <sdk>\scrcpy\scrcpy.exe`, даже когда файл лежит в PATH. Переделать: активный бинарь = SDK-путь если `is_file()`, иначе результат `find_scrcpy_in_path()`; `path` = путь активного бинаря, а если не установлен — целевой SDK-путь (для карточки). `installed = активный.is_some()`.

## Желательно (если хватит времени)

- `download_scrcpy` в `scrcpy.rs`: срезать верхнюю папку zip только если ВСЕ записи лежат в одной общей верхней папке (сейчас `strip_zip_top_dir` срезает первую компоненту у каждой записи — ломается, если будущий релиз придёт без верхней папки). Плюс: при ошибке записи файла добавить контекст «закройте запущенные окна scrcpy» (файл может быть занят при переустановке).
- Проверить живые данные GitHub (я не успел): `curl -s https://api.github.com/repos/Genymobile/scrcpy/releases/latest` — убедиться, что ассет матчится маской `scrcpy-win64-*.zip`; HEAD на фолбэк `…/v3.1/scrcpy-win64-v3.1.zip`; скачать zip во временную пустую папку и `unzip -l` — убедиться, что сверху одна папка и внутри `scrcpy.exe` (подтвердить допущение `strip_zip_top_dir`).

## Коммит (после правок — перегнать проверки ещё раз)

- Перегнать: `npm run lint`, `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml`, `npm run build`.
- Коммитить ТОЛЬКО эти файлы (git add по списку): `src-tauri/src/scrcpy.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/api.rs`, `src-tauri/src/adb.rs`, `src/lib/types.ts`, `src/lib/bridge.ts`, `src/App.tsx`, `src/components/SetupView.tsx`, `docs/POS-DROID-AGENT-API.md`, `tests/pos-droid.test.mjs`, `package.json`, `package-lock.json` (если содержит версию — проверить и обновить на 0.2.3 при необходимости), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`.
- НЕ коммитить: `.gitignore` (сторонняя правка до задачи — добавлен игнор `docs/перенос-sdk-на-e-промт.txt`; оставить в рабочем дереве), `HANDOFF.md`, `docs/исследование-проекта-2027-01-02.md` (справка, вне git).
- Сообщение на русском с префиксом, например: `v0.2.3: автоустановка scrcpy с GitHub — карточка и кнопка в «Компонентах SDK», POST /api/scrcpy/install, подсказка при отсутствии scrcpy`.
- **Не пушить** (пользователь не просил). Полная сборка NSIS (`build-windows.bat`) не обязательна.

## Проверка в живом приложении (остаётся пользователю/след. сессии)

«Компоненты SDK» → «Установить scrcpy» (прогресс в существующем блоке) → у телефона «Экран». Если scrcpy уже стоит — кнопка станет «Переустановить». Проверить версию в карточке (после фикса парсера — чистая, типа `3.3.3`).
