# POS Droid — контракт локального API для POS agent

POS Droid запускает локальный HTTP-сервер **строго на `127.0.0.1:47210`** (настраивается в `config.json`).
Каждый запрос должен содержать заголовок:

```http
Authorization: Bearer <apiToken>
```

Токен создаётся автоматически при первом запуске и доступен на вкладке **«API для POS agent»** (или в `%APPDATA%\POSDroid\config.json`).

## Формат ответов

Успех:

```json
{ "ok": true, "data": ... }
```

Ошибка:

```json
{ "ok": false, "error": "Описание причины на русском" }
```

## Эндпоинты

| Метод | Путь | Параметры / тело | Что делает |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/status` | — | Статус сервиса, проверка WHPX, список инструментов SDK, `devices` и `avds` |
| `GET` | `/api/devices` | — | Подключённые эмуляторы и реальные телефоны (`adb devices -l`) |
| `POST` | `/api/avd/start` | `{ "avd": "Pixel_34", "ram_mb": 3072, "headless": false, "cold_boot": false, "wipe_data": false }` | Запуск AVD (поддерживает Cold Boot и Wipe Data) |
| `POST` | `/api/scrcpy` | `{ "serial": "1587e983" }` | Запуск окна зеркалирования `scrcpy` для телефона |
| `POST` | `/api/scrcpy/install` | — | Скачать и установить последний `scrcpy` с GitHub в `<папка_SDK>\scrcpy` (требуется Bearer-токен) |
| `POST` | `/api/avd/stop` | `{ "serial": "emulator-5554" }` | Остановка запущенного эмулятора |
| `POST` | `/api/install` | `{ "serial": "emulator-5554", "apk_path": "C:\\app\\debug.apk" }` | Установка или обновление APK (`adb install -r -t`) |
| `POST` | `/api/launch` | `{ "serial": "emulator-5554", "package": "ru.example.app" }` | Запуск стартовой Activity пакета |
| `POST` | `/api/clear` | `{ "serial": "emulator-5554", "package": "ru.example.app" }` | Сброс данных приложения (`pm clear`) |
| `GET` | `/api/logs` | `?serial=...&lines=200&package=...` | Свежий `logcat` с флагом `isCrash` |
| `POST` | `/api/logs/clear` | `{ "serial": "emulator-5554" }` | Очистка буфера `logcat -c` перед свежим запуском |
| `GET` | `/api/screenshot` | `?serial=...` | PNG-скриншот экрана в base64 |
| `GET` | `/api/ui` | `?serial=...&compact=1` | Дерево элементов интерфейса: XML по умолчанию или сжатый JSON-список `elements` с `center: [x, y]` при `compact=1` |
| `POST` | `/api/tap` | `{ "serial": "...", "x": 540, "y": 1200 }` | Нажатие по координатам |
| `POST` | `/api/tap-text` | `{ "serial": "...", "text": "Войти", "resource_id": "...", "index": 0 }` | Поиск элемента в UI-дереве и нажатие по его центру |
| `POST` | `/api/swipe` | `{ "serial": "...", "x1": 540, "y1": 1600, "x2": 540, "y2": 500, "duration_ms": 300 }` | Свайп |
| `POST` | `/api/type` | `{ "serial": "...", "text": "hello world" }` | Ввод текста в активное поле |
| `POST` | `/api/key` | `{ "serial": "...", "key": "back" }` | Системная клавиша (`back`, `home`, `recents`, `enter`, `power`, `vol_up`, `vol_down`) |

## Типовой цикл работы POS agent

1. `GET /api/status` — проверить, есть ли уже запущенное устройство или готовый AVD.
2. При необходимости `POST /api/avd/start` и ждать появления `emulator-*` в `GET /api/devices` со статусом `"device"`.
3. `POST /api/install` → `POST /api/launch`.
4. `GET /api/screenshot` + `GET /api/ui` — проверить экран глазами и по XML-дереву элементов.
5. `GET /api/logs?package=...` — найти `isCrash: true` (`FATAL EXCEPTION` / `ANR`).
6. Если есть ошибка — исправить исходники, пересобрать APK и повторить с шага 3.

## Хранение данных на Windows

- Настройки и токен: `%APPDATA%\POSDroid\config.json`
- SDK и образы Android: при первом запуске **автоматически выбирается не-системный диск (не `C:`) с наибольшим свободным местом** — например, `D:\Android\Sdk` или `E:\Android\Sdk` (строго без пробелов и кириллицы; системный диск `C:` берётся только если других дисков нет или на них меньше 5 ГБ свободно).
- Виртуальные устройства (AVD): `<выбранный_диск>:\Android\avd`
- Временные архивы загрузки: `<папка_SDK>\cmdline-tools-temp.zip` и `<папка_SDK>\.temp` (тоже не занимают `C:`).


## Подключение по MCP (Claude Code / Cursor / Codex / VS Code)

В репозитории есть готовая обёртка `mcp/pos-droid-mcp.mjs` без сторонних зависимостей (читает `%APPDATA%\POSDroid\config.json` автоматически):

```json
{
  "mcpServers": {
    "pos-droid": {
      "command": "node",
      "args": ["E:/Work/VSC/POS Droid/mcp/pos-droid-mcp.mjs"]
    }
  }
}
```
