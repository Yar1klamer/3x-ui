# Вкладка «Белые списки» (WL) для 3x-ui

Форк [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) с дополнительной
вкладкой **«Белые списки»**: она показывает серверы, которые отобрали внешние
WL-чекеры, состояние публикации и даёт редактировать настройки WL из панели.
Вкладка не меняет БД и конфиг Xray и ничего не перезапускает: она пишет только
`panel-settings.json`, `checker_config.json` и `wl-usage.json` в каталоге
`XUI_WL_STATUS_DIR` (по умолчанию `/var/lib/wl-sub`).

Возможности:

- источники-чекеры (`file` или `http`) добавляются и выключаются в панели;
- настройки `wl-checker` (лимиты, потоки, TTL, индекс, приоритет источников);
- свои подписки `extra_sources` (ID + список URL);
- пресеты приоритета: комбинируемые веса пинга, страны и скорости, лимит серверов;
- для каждого клиента (subId) — свой переключатель WL и пресет; значение по умолчанию для новых;
- статистика: кто запрашивал подписку, когда и сколько WL-серверов получил.

Скриншоты (тестовые данные, RFC 5737):

- [desktop](docs/public/images/wl-tab-desktop.png)
- [меню/сайдбар](docs/public/images/wl-tab-menu.png)
- [mobile](docs/public/images/wl-tab-mobile.png)

## Что добавлено

| Файл | Назначение |
|---|---|
| `internal/web/service/wl.go` | чтение файлов состояния, сборка `WlOverview`, нормализация ссылок |
| `internal/web/entity/wl.go` | модели `WlServer`, `WlSource`, `WlOverview` |
| `internal/web/controller/wl.go` | `GET /panel/api/wl/servers`, `POST /panel/api/wl/settings` |
| `internal/web/service/wl_settings.go` | настройки, запись `checker_config.json`, ранжирование и выдача WL в подписке, статистика |
| `internal/web/controller/api.go` | регистрация `api.Group("/wl")` |
| `internal/web/service/wl_test.go` | тесты сервиса (чтение, пустые/битые файлы, fallback) |
| `frontend/src/pages/wl/WlPage.tsx` | страница вкладки (таблица, фильтры, копирование ссылок) |
| `frontend/src/pages/wl/WlPage.css` | стили |
| `frontend/src/routes/panelRoutes.tsx` | маршрут `/wl` |
| `frontend/src/components/command-palette/CommandPalette.tsx` | поиск по команде «Белые списки» |
| `internal/web/translation/*.json` | переводы для 16 языков (`pages.wl`, `menu.wl`) |

## Как работает

1. Сервис читает каталог `XUI_WL_STATUS_DIR` (по умолчанию `/var/lib/wl-sub`):
   - `wl_remote_status.json` → источник `home` (последний пуш домашнего чекера);
   - `wl_status.json` → источник `reserve` (локальный прогон резервного чекера);
   - `wl_freshness.json` → блок свежести публикации и HTTPS-подписки.
2. Битые или отсутствующие файлы не ломают страницу: источник помечается
   ошибкой (`available: false`, `error`), остальные показываются как обычно.
3. Серверы объединяются по адресу `host:port`; в таблице — метка, адрес,
   транспорт (`net`/`sec`), скорость, TCP/TTFB, признак кэша, источник и ссылка
   «Копировать». Метка не обязана содержать скорость.
4. Фильтры: «Все», «Домашний чекер», «Резервный чекер»; на мобильных таблица
   прокручивается горизонтально.
5. `GET /panel/api/wl/servers` и `POST /panel/api/wl/settings` защищены обычной сессией/API-токеном панели.
6. `wl-checker` автоматически читает `checker_config.json` из своего `state_dir` (или из `WL_CONFIG`); если файла нет — работает на прежних дефолтах.
7. При запросе `/sub/<subId>` панель добавляет отобранные WL-ссылки в конец подписки, если для `subId` включён WL. Пресет берётся из настройки пользователя, затем `defaultPreset`, либо из `?wl_preset=` (если разрешено). Ссылки сортируются по выбранным весам; дубликаты URI убираются.

## Установка

Это форк: код вкладки уже в `main`. Сборка стандартная для 3x-ui.

```bash
# Go 1.27.5, Node 26.15.0
cd frontend && npm ci && npm run build && cd ..
CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .
# бинарник ставится как /usr/local/x-ui/x-ui в вашей инсталляции 3x-ui
```

Требования к окружению панели:

- каталог состояния чекеров доступен процессу `x-ui` на чтение
  (`XUI_WL_STATUS_DIR`, по умолчанию `/var/lib/wl-sub`);
- версии Go/Node — как в upstream `go.mod` и `.nvmrc` (сейчас Go 1.27.5, Node 26).

## Патч против upstream

Если не нужен форк целиком, вкладку можно применить патчем к чистому upstream
`MHSanaei/3x-ui` на базе `59c9bdfb`:

```bash
git clone https://github.com/MHSanaei/3x-ui.git 3x-ui
cd 3x-ui && git checkout 59c9bdfb
git apply /path/to/patches/wl-tab.patch
# сборка: Go 1.27.5, Node 26.15.0
cd frontend && npm ci && npm run build && cd ..
CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .
```

- `patches/wl-tab.patch` — полный diff против upstream `59c9bdfb`.
- `CHANGED-FILES.md` — что и зачем изменено в каждом файле.
- `new-files/` — новые файлы WL в раскладке репозитория.
- `BUILD.md` — версии инструментов, SHA-256 бинарника и результаты проверок.
- `bash scripts/verify-checksums.sh` — проверка контрольных сумм патча и исходников.

## Тесты и проверка

```bash
# Go-тесты WL-сервиса
CGO_ENABLED=1 go test ./internal/web/service -run TestWlService -v

# фронтенд
cd frontend && npm run build
```

Результат на чистом upstream `main` (коммит `59c9bdfb`): WL-патч применяется
без конфликтов, `go build` и `go test ./internal/web/service -run TestWlService`
зелёные, `npm run build` собирается.

## Формат файлов состояния

Ожидаемые файлы описаны в публичном репозитории чекера
**[Yar1klamer/wl-checker](https://github.com/Yar1klamer/wl-checker)**
(раздел «Архитектура»): `wl_status.json`, `wl_remote_status.json`,
`wl_freshness.json`, `wl_links.txt`.

Кратко:

- `wl_status.json` / `wl_remote_status.json` содержат `source_host`,
  `count`, `updated_at_utc`/`received_at_utc`, `status` с `selected_count`,
  `servers` (или `links` + телеметрию в `status`).
- `wl_freshness.json` — `publication` (`published_at_utc`, `age_seconds`,
  `published_count`, `result`) и `client` (`result`, `checked_at_utc`).

## Ограничения

- Вкладка не управляет чекером: запуск, настройка источников и публикация —
  задачи `wl-checker` и systemd-таймеров.
- Скорость и доступность узлов — по данным чекера на момент его прогона.
- Стили страницы учитывают тёмную/светлую тему панели; отдельного API для
  записи нет намеренно.

## Безопасность

- Вкладка только читает файлы состояния из `XUI_WL_STATUS_DIR` (по умолчанию
  `/var/lib/wl-sub`) и не изменяет БД, конфиг Xray и не перезапускает сервис.
  Каталог должен быть доступен процессу `x-ui` только на чтение.
- В публичном репозитории нет IP-адресов, доменов и логинов реальной
  инфраструктуры; на скриншотах — синтетические данные (RFC 5737).
- Об уязвимостях upstream-кода сообщайте по политике [SECURITY.md](SECURITY.md).

## Лицензия

Как у upstream 3x-ui — GPL-3.0 (см. [LICENSE](LICENSE)).
