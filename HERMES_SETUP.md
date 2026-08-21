# Руководство по интеграции и настройке Hermes Agent

В данном документе подробно описаны все изменения, патчи и шаги конфигурации, выполненные для полноценной интеграции **Hermes Agent** с веб-клиентом `ai-web-client`.

---

## 1. Архитектура интеграции

Интеграция реализована через **Hermes API Server** (OpenAI-совместимый интерфейс с поддержкой Server-Sent Events, сессий и вызовов инструментов):

```
┌────────────────────────────────────────────────────────────┐
│              Веб-клиент (ai-web-client / Vue 3)            │
│  • SSE-стриминг текста и мыслей (ThoughtBlock)             │
│  • Заголовки сессий X-Hermes-Session-Key / Id               │
│  • Карточки вызовов инструментов (Tool Calls)              │
│  • Управление в Settings → Custom Providers                │
└────────────────────────────┬───────────────────────────────┘
                             │ HTTP POST /v1/chat/completions (SSE)
                             ▼
┌────────────────────────────────────────────────────────────┐
│                  Hermes Agent API Gateway                  │
│              (порт 8642 / api_server.py)                   │
│  • Автономный цикл выполнения агента                       │
│  • Локальные инструменты (терминал, файлы, веб и т.д.)     │
│  • Хранилище сессий SessionDB                              │
└────────────────────────────┬───────────────────────────────┘
                             │ Gemini-native REST API
                             ▼
┌────────────────────────────────────────────────────────────┐
│               LLM Backend (Gemini Proxy / AI)              │
│               gemini-3.7-flash / Google API                │
└────────────────────────────────────────────────────────────┘
```

---

## 2. Изменения в кодовой базе фронтенда (`ai-web-client`)

### 2.1. Транспортный слой (`src/api/hermes.ts`)
Создан специализированный модуль для работы с Hermes API:
* **`generateHermesResponseStream`**:
  * Потоковое чтение SSE-ответов (`/v1/chat/completions`).
  * Перехват событий инструментов `hermes.tool.progress` и `tool_calls` с автоматической трансляцией в HTML-структуры:
    * `<details class="tool-call" data-tool="...">` (индикатор запуска и аргументы);
    * `<details class="tool-completed" data-tool="...">` (результат работы инструмента).
    Эти структуры нативно отображаются в существующем компоненте `ThoughtBlock.vue`.
  * Передача заголовков `X-Hermes-Session-Key` и `X-Hermes-Session-Id` для сохранения контекста в базе данных агента.
* **`fetchHermesModels`**: автодискавери моделей через `/v1/models` и `/api/model/options`.
* **Функции управления агентом**: `steerHermesRun`, `approveHermesRun`, `stopHermesRun`, `fetchHermesCapabilities`.

### 2.2. Хранилище конфигураций (`src/stores/config.ts`)
* В интерфейс `CustomProvider` добавлен тип провайдера `'hermes'`:
  ```ts
  export interface CustomProvider {
      id: string;
      name: string;
      type: 'gemini' | 'openai' | 'hermes';
      baseUrl: string;
      apiKey: string;
      models: string;
      customHeaders?: string;
  }
  ```

### 2.3. Панель провайдеров (`PanelCustomProviders.vue`)
* Добавлен выбор типа API: **Hermes Agent**.
* Реализованы динамические плейсхолдеры для Base URL и API Key.
* Подключено автообновление списка моделей через `fetchHermesModels`.

### 2.4. Генератор чата (`src/composables/chat/useChatGenerator.ts`)
* Подключен вызов `generateHermesResponseStream` при выборе модели Hermes.
* **Исправлена подмена Base URL:** исключено принудительное перенаправление `finalBaseUrl` на `auth.baseUrl` при включенных MCP-серверах фронтенда.

### 2.5. Вспомогательные модули
* **`src/stores/chat.ts`**: автоматическая генерация названий диалогов (`generateChatTitle`) теперь поддерживает провайдер Hermes.
* **`src/components/shared/ModelSelector.vue`**: добавлено обновление моделей Hermes в выпадающем селекторе.
* **`useTokenCounter.ts` и `useAttachmentManager.ts`**: добавлен быстрый локальный подсчёт токенов без лишних сетевых блокировок.

---

## 3. Патчи и настройка Hermes Agent (`~/.hermes/`)

### 3.1. Конфигурация окружения (`~/.hermes/.env`)
Для включения API сервера и привязки к Gemini Proxy заданы переменные:
```env
# Включение API сервера для веб-клиента
API_SERVER_ENABLED=true
API_SERVER_PORT=8642
API_SERVER_KEY=hermes-secret-key-1234567890
API_SERVER_CORS_ORIGINS=*

# Подключение к LLM бэкенду
GEMINI_API_KEY=your-gemini-api-key
GOOGLE_API_KEY=your-gemini-api-key
GEMINI_BASE_URL=https://gateway.example.com/v1beta
```

### 3.2. Конфигурация модели (`~/.hermes/config.yaml`)
```yaml
model:
  default: gemini-3.7-flash
  provider: gemini
  base_url: https://gateway.example.com/v1beta
```

---

### 3.3. Патчи в коде Hermes Agent (`~/.hermes/hermes-agent/`)

#### Патч 1: Поддержка кастомных Gemini Reverse Proxies
* **Файл:** `agent/gemini_native_adapter.py`
* **Проблема:** Hermes принудительно проверял вхождение `"generativelanguage.googleapis.com" in base_url`, из-за чего любые прокси ошибочно отправлялись в OpenAI-совместимый режим `/chat/completions` (вызывая 404).
* **Исправление:**
  ```python
  def is_native_gemini_base_url(base_url: str) -> bool:
      """Return True when the endpoint speaks Gemini's native REST API."""
      normalized = str(base_url or "").strip().rstrip("/").lower()
      if not normalized:
          return False
      return not normalized.endswith("/openai")
  ```

#### Патч 2: Преобразование `thinkingLevel` в `thinkingBudget`
* **Файл:** `agent/gemini_native_adapter.py`
* **Проблема:** Google Gemini API 3.7 / 2.5 возвращает `HTTP 400: Invalid argument`, если в `thinkingConfig` передаётся строковый `thinkingLevel: "medium"`.
* **Исправление:** трансляция строковых уровней в целочисленный `thinkingBudget`:
  ```python
  def _normalize_thinking_config(config: Any) -> Optional[Dict[str, Any]]:
      if not isinstance(config, dict) or not config:
          return None
      budget = config.get("thinkingBudget", config.get("thinking_budget"))
      include = config.get("includeThoughts", config.get("include_thoughts"))
      level = config.get("thinkingLevel", config.get("thinking_level"))
      normalized: Dict[str, Any] = {}
      if isinstance(budget, (int, float)):
          normalized["thinkingBudget"] = int(budget)
      if isinstance(include, bool):
          normalized["includeThoughts"] = include
      if isinstance(level, str) and level.strip():
          lvl = level.strip().lower()
          if "thinkingBudget" not in normalized:
              if lvl in ("off", "none", "0"):
                  normalized["thinkingBudget"] = 0
              elif lvl in ("low", "minimal"):
                  normalized["thinkingBudget"] = 1024
              elif lvl in ("high", "ultra", "max"):
                  normalized["thinkingBudget"] = 8192
              else:
                  normalized["thinkingBudget"] = 4096
      return normalized or None
  ```

#### Патч 3: Верхний регистр типов схемы параметров инструментов
* **Файл:** `agent/gemini_schema.py`
* **Проблема:** Google REST API требует типы JSON Schema в верхнем регистре (`OBJECT`, `STRING`, `INTEGER`, `NUMBER`, `BOOLEAN`, `ARRAY`). Строчные типы приводили к `HTTP 400`.
* **Исправление:**
  ```python
  type_val = cleaned.get("type")
  if isinstance(type_val, str):
      cleaned["type"] = type_val.upper()
  ```

#### Патч 4: CORS preflight для кастомных заголовков сессий
* **Файл:** `gateway/platforms/api_server.py`
* **Проблема:** Браузер блокировал OPTIONS-запросы из-за отсутствия `x-hermes-session-id` и `x-hermes-session-key` в `Access-Control-Allow-Headers`.
* **Исправление:**
  ```python
  _CORS_HEADERS = {
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key, X-Hermes-Session-Id, X-Hermes-Session-Key, *",
  }
  ```

#### Патч 5: Передача переданных аргументов и результатов тулов в поток SSE
* **Файл:** `gateway/platforms/api_server.py`
* **Проблема:** Обработчики `_on_tool_start` и `_on_tool_complete` отправляли события `hermes.tool.progress` только со статусом `running` / `completed`, не включая поля `arguments` и `result` (из-за чего на фронтенде блоки параметров и вывода оставались пустыми).
* **Исправление:**
  ```python
  def _on_tool_start(tool_call_id, function_name, function_args):
      ...
      _stream_q.put_threadsafe(("__tool_progress__", {
          "tool": function_name,
          "emoji": get_tool_emoji(function_name),
          "label": label,
          "toolCallId": tool_call_id,
          "status": "running",
          "arguments": function_args,
      }))

  def _on_tool_complete(tool_call_id, function_name, function_args, function_result):
      ...
      _stream_q.put_threadsafe(("__tool_progress__", {
          "tool": function_name,
          "emoji": get_tool_emoji(function_name),
          "label": label,
          "toolCallId": tool_call_id,
          "status": "completed",
          "arguments": function_args,
          "result": function_result,
      }))
  ```

---

## 4. Быстрый запуск и проверка

1. **Перезапуск шлюза Гермеса:**
   ```bash
   hermes gateway restart
   ```

2. **Проверка работы API:**
   ```bash
   curl -H "Authorization: Bearer hermes-secret-key-1234567890" http://127.0.0.1:8642/v1/models
   ```

3. **Подключение на сайте:**
   * Откройте **Settings → Custom Providers**.
   * Нажмите **+**.
   * **Provider Name:** `Hermes Agent`
   * **API Type:** `Hermes Agent`
   * **Base URL:** `http://127.0.0.1:8642/v1`
   * **API Key:** `hermes-secret-key-1234567890`
   * Нажмите **Save** и выберите модель `hermes-agent` в верхнем меню.
