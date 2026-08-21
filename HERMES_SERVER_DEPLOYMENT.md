# Руководство по развертыванию Hermes Agent на удаленном сервере (Ubuntu / Debian)

Пошаговое руководство по полной установке, настройке фонового сервиса, проксированию через Nginx с поддержкой SSE и выпуску SSL-сертификата (Let's Encrypt) для **Hermes Agent**.

---

## 1. Требования и подготовка

1. **Сервер:** Ubuntu 22.04 / 24.04 LTS (x86_64 или aarch64 / ARM).
2. **Доменное имя:** Домен / поддомен (например, `hermes.example.com`), DNS A-запись которого направлена на IP-адрес вашего сервера.
3. **Открытые порты:** `80` (HTTP) и `443` (HTTPS) в фаерволе сервера и облачного провайдера (Security Groups / Ingress Rules).

---

## 2. Шаг 1: Установка Hermes Agent на сервере

Подключитесь к серверу по SSH и выполните официальный установщик:

```bash
# 1. Запуск установки Hermes
curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash

# 2. Добавление бинарников в PATH
echo 'export PATH="$HOME/.local/bin:$HOME/.hermes/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc

# 3. Создание симлинков (если не создались автоматически)
ln -sf ~/.hermes/hermes-agent/venv/bin/hermes ~/.local/bin/hermes
ln -sf ~/.hermes/hermes-agent/venv/bin/hermes ~/.hermes/bin/hermes
```

---

## 3. Шаг 2: Конфигурация окружения и модели

Создайте и заполните файлы конфигурации в папке `~/.hermes/`:

### 3.1. Файл окружения `~/.hermes/.env`

```bash
cat << 'EOF' > ~/.hermes/.env
# --- Настройки встроенного API сервера ---
API_SERVER_ENABLED=true
API_SERVER_HOST=127.0.0.1
API_SERVER_PORT=8642
API_SERVER_KEY=ваш_секретный_ключ_от_16_символов
API_SERVER_CORS_ORIGINS=*

# --- Настройки LLM провайдера (на примере Gemini Proxy) ---
GEMINI_API_KEY=ваш_api_ключ
GOOGLE_API_KEY=ваш_api_ключ
GEMINI_BASE_URL=https://gateway.example.com/v1beta
EOF

# Ограничение прав доступа
chmod 600 ~/.hermes/.env
```

### 3.2. Файл настроек `~/.hermes/config.yaml`

```bash
cat << 'EOF' > ~/.hermes/config.yaml
model:
  default: gemini-3.7-flash
  provider: gemini
  base_url: https://gateway.example.com/v1beta
database:
  journal_mode: wal
EOF
```

---

## 4. Шаг 3: Применение патчей совместимости

При использовании сторонних прокси Gemini или интеграции с веб-клиентом примените скрипт совместимости:

```bash
python3 -c '
import os

base_dir = os.path.expanduser("~/.hermes/hermes-agent")

# 1. Патч поддержки reverse proxy для Gemini
p_adapter = f"{base_dir}/agent/gemini_native_adapter.py"
if os.path.exists(p_adapter):
    with open(p_adapter, "r") as f:
        code = f.read()
    
    # Разрешаем любые base_url для Gemini native (не только generativelanguage.googleapis.com)
    old_url = """def is_native_gemini_base_url(base_url: str) -> bool:
    """Return True when the endpoint speaks Gemini\x27s native REST API."""
    normalized = str(base_url or "").strip().rstrip("/").lower()
    if not normalized:
        return False
    if "generativelanguage.googleapis.com" not in normalized:
        return False
    return not normalized.endswith("/openai")"""
    
    new_url = """def is_native_gemini_base_url(base_url: str) -> bool:
    """Return True when the endpoint speaks Gemini\x27s native REST API."""
    normalized = str(base_url or "").strip().rstrip("/").lower()
    if not normalized:
        return False
    return not normalized.endswith("/openai")"""
    
    # Преобразование thinkingLevel в thinkingBudget
    old_think = """def _normalize_thinking_config(config: Any) -> Optional[Dict[str, Any]]:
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
        normalized["thinkingLevel"] = level.strip().lower()
    return normalized or None"""
    
    new_think = """def _normalize_thinking_config(config: Any) -> Optional[Dict[str, Any]]:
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
    return normalized or None"""
    
    if old_url in code:
        code = code.replace(old_url, new_url)
    if old_think in code:
        code = code.replace(old_think, new_think)
    with open(p_adapter, "w") as f:
        f.write(code)

# 2. Патч верхнего регистра типов JSON Schema
p_schema = f"{base_dir}/agent/gemini_schema.py"
if os.path.exists(p_schema):
    with open(p_schema, "r") as f:
        s_code = f.read()
    old_s = """    enum_val = cleaned.get("enum")
    type_val = cleaned.get("type")"""
    new_s = """    type_val = cleaned.get("type")
    if isinstance(type_val, str):
        cleaned["type"] = type_val.upper()

    enum_val = cleaned.get("enum")"""
    if old_s in s_code:
        s_code = s_code.replace(old_s, new_s)
        with open(p_schema, "w") as f:
            f.write(s_code)

# 3. Патч CORS заголовков и передачи аргументов инструментов в API сервере
p_api = f"{base_dir}/gateway/platforms/api_server.py"
if os.path.exists(p_api):
    with open(p_api, "r") as f:
        a_code = f.read()
    
    old_cors = """_CORS_HEADERS = {
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
}"""
    new_cors = """_CORS_HEADERS = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key, X-Hermes-Session-Id, X-Hermes-Session-Key, *",
}"""
    if old_cors in a_code:
        a_code = a_code.replace(old_cors, new_cors)
    
    t1 = """                _stream_q.put_threadsafe(("__tool_progress__", {
                    "tool": function_name,
                    "emoji": get_tool_emoji(function_name),
                    "label": label,
                    "toolCallId": tool_call_id,
                    "status": "running",
                }))"""
    r1 = """                _stream_q.put_threadsafe(("__tool_progress__", {
                    "tool": function_name,
                    "emoji": get_tool_emoji(function_name),
                    "label": label,
                    "toolCallId": tool_call_id,
                    "status": "running",
                    "arguments": function_args,
                }))"""
    
    t2 = """                _stream_q.put_threadsafe(("__tool_progress__", {
                    "tool": function_name,
                    "toolCallId": tool_call_id,
                    "status": "completed",
                }))"""
    r2 = """                from agent.display import build_tool_preview, get_tool_emoji
                label = build_tool_preview(function_name, function_args) or function_name
                _stream_q.put_threadsafe(("__tool_progress__", {
                    "tool": function_name,
                    "emoji": get_tool_emoji(function_name),
                    "label": label,
                    "toolCallId": tool_call_id,
                    "status": "completed",
                    "arguments": function_args,
                    "result": function_result,
                }))"""
    
    if t1 in a_code: a_code = a_code.replace(t1, r1)
    if t2 in a_code: a_code = a_code.replace(t2, r2)
    with open(p_api, "w") as f:
        f.write(a_code)

print("Все патчи успешно применены!")
'
```

---

## 5. Шаг 4: Установка системного сервиса (Systemd + Linger)

Чтобы Гермес непрерывно работал в фоне и не останавливался при выходе из SSH:

```bash
# 1. Установка пользовательского сервиса systemd
hermes gateway install

# 2. Включение linger (сервис продолжает работать после закрытия терминала)
loginctl enable-linger $USER

# 3. Перезапуск шлюза
hermes gateway restart

# 4. Проверка локальной работоспособности
curl -s -H "Authorization: Bearer ваш_секретный_ключ_от_16_символов" http://127.0.0.1:8642/v1/models
```

---

## 6. Шаг 5: Настройка Nginx с поддержкой SSE

Создайте конфигурационный файл виртуального хоста в `/etc/nginx/sites-available/`:

```bash
sudo bash -c 'cat << "EOF" > /etc/nginx/sites-available/hermes.example.com
server {
    server_name hermes.example.com;

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:8642;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Отключение буферизации для мгновенного SSE-стриминга
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    listen 80;
    listen [::]:80;
}
EOF'

# Активация сайта и проверка конфигурации
sudo ln -sf /etc/nginx/sites-available/hermes.example.com /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

---

## 7. Шаг 6: Выпуск бесплатного SSL-сертификата (Certbot)

Выпустите сертификат Let's Encrypt:

```bash
sudo certbot --nginx -d hermes.example.com --non-interactive --agree-tos --redirect
```

Certbot автоматически настроит HTTPS (порт 443) и перенаправление с HTTP.

---

## 8. Шаг 7: Проверка работы через HTTPS

Проверьте доступность защищённого эндпоинта с любого внешнего устройства:

```bash
curl -H "Authorization: Bearer ваш_секретный_ключ_от_16_символов" https://hermes.example.com/v1/models
```

---

## 9. Шаг 8: Подключение в веб-клиенте (`ai-web-client`)

1. Откройте ваш сайт в браузере.
2. Перейдите в **Settings (шестерёнка)** → вкладка **Extra** → **Custom Providers** → нажмите **+ (Add Provider)**.
3. Заполните данные:
   * **Provider Name:** `Hermes Cloud`
   * **API Type:** выберите `Hermes Agent`
   * **Base URL:** `https://hermes.example.com/v1`
   * **API Key:** `ваш_секретный_ключ_от_16_символов`
4. Нажмите **Save**.
5. В верхнем выпадающем списке моделей выберите вкладку **Hermes Cloud** и модель `hermes-agent`.

---

## 10. Управление сервисом на сервере

```bash
# Статус сервиса
hermes gateway status

# Перезапуск сервиса
hermes gateway restart

# Просмотр логов в реальном времени
journalctl --user -u hermes-gateway -f

# Просмотр логов агента
tail -f ~/.hermes/logs/agent.log
```
