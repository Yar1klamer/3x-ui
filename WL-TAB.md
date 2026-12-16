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
| `internal/web/service/wl_settings.go` | настройки WL, запись `checker_config.json`, пресеты, выдача WL в подписке, статистика |
| `internal/web/entity/wl.go` | модели `WlServer`, `WlSource`, `WlOverview`, настроек и статистики |
| `internal/web/controller/wl.go` | `GET /panel/api/wl/servers`, `POST /panel/api/wl/settings` |
| `internal/web/controller/api.go` | регистрация `api.Group("/wl")` |
| `internal/sub/controller.go` | добавление WL-ссылок в `/sub/<subId>` при включённом WL |
| `internal/web/service/wl_test.go` | тесты чтения состояния (два источника, пустые/битые файлы, fallback) |
| `internal/web/service/wl_settings_test.go` | тесты настроек, пресетов, ранжирования и выдачи WL |
| `frontend/src/pages/wl/WlPage.tsx` | страница вкладки: обзор, редактор чекеров/настроек, пресеты, пользователи, статистика |
| `frontend/src/pages/wl/WlPage.css` | стили страницы |
| `frontend/src/routes/panelRoutes.tsx` | маршрут `/wl` |
| `frontend/src/components/command-palette/CommandPalette.tsx` | поиск по команде «Белые списки» |
| `internal/web/translation/*.json` (14 файлов) | ключи `menu.wl`, `pages.wl.*` для всех локалей панели |
| `frontend/src/pages/api-docs/endpoints.ts`, `frontend/public/openapi.json` | каталог API и OpenAPI для WL-эндпоинтов |

## Как работает

1. Сервис читает каталог `XUI_WL_STATUS_DIR` (по умолчанию `/var/lib/wl-sub`):
   - `wl_remote_status.json` → домашний чекер;
   - `wl_status.json` → резервный/локальный источник;
   - `wl_freshness.json` → блок свежести публикации и HTTPS-подписки;
   - дополнительные источники (`file`/`http`), перечисленные в `panel-settings.json`.
2. Битые или отсутствующие файлы не ломают страницу: источник помечается ошибкой (`available: false`, `error`), остальные показываются как обычно.
3. Серверы объединяются по адресу `host:port`; в таблице — метка, адрес, транспорт (`net`/`sec`), скорость, TCP/TTFB, признак кэша, источник и ссылка «Копировать». Метка не обязана содержать скорость.
4. Фильтры: «Все», «Домашний чекер», «Резервный чекер», а также динамические источники; на мобильных таблица прокручивается горизонтально.
5. `GET /panel/api/wl/servers` и `POST /panel/api/wl/settings` защищены обычной сессией/API-токеном панели. Настройки пишутся в `panel-settings.json` и `checker_config.json`.
6. В интерфейсе можно менять источники-чекеры, параметры `wl-checker` (лимиты, потоки, TTL, индекс, push, приоритет источников), свои подписки `extra_sources`, пресеты приоритета и WL-тумблер/пресет для каждого `subId`.
7. `wl-checker` автоматически читает `checker_config.json` из своего `state_dir` (если не задан `--config`/`WL_CONFIG`); если файла нет — работает на прежних дефолтах.
8. При запросе `/sub/<subId>` панель добавляет отобранные WL-ссылки в конец подписки, если для `subId` включён WL. Пресет берётся из настройки пользователя, затем `defaultPreset`, либо из `?wl_preset=` (если разрешено). Ссылки сортируются по выбранным весам; дубликаты URI убираются.
9. Каждый запрос подписки фиксируется в `wl-usage.json`: `subId`, время, IP/User-Agent, был ли WL, пресет и число выданных WL-серверов.

## Установка

Это форк: код вкладки уже в `main`. Сборка стандартная для 3x-ui.

```bash
# Go 1.27.5, Node 26.15.0
cd frontend && npm ci && npm run build && cd ..
CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .
# бинарник ставится как /usr/local/x-ui/x-ui в вашей инсталляции 3x-ui
```

Требования к окружению панели:

- каталог состояния (`XUI_WL_STATUS_DIR`, по умолчанию `/var/lib/wl-sub`) доступен процессу `x-ui` на чтение статусов и запись файлов настроек/статистики; `wl-checker` читает из него `checker_config.json` и пишет статусы;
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
# Go-тесты WL-сервиса и подписки
CGO_ENABLED=1 go test ./internal/web/service ./internal/sub -v
CGO_ENABLED=1 go test ./internal/web -run TestRouteRegistryContract

# фронтенд
cd frontend && npx tsc --noEmit && npm run build
```

Результат на резерве (15.12.2026): `go test ./internal/web/service` и `./internal/sub` — PASS
(включая тесты настроек, пресетов и выдачи WL), контракт маршрутов — PASS, `tsc --noEmit`
и `npm run build` — OK; в `wl-checker` — 29 офлайн-тестов. Патч против upstream проверен
через `git apply --check` на базе `59c9bdfb`.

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

### Файлы панели

Панель пишет в `XUI_WL_STATUS_DIR` только собственные JSON-файлы (БД панели и конфиг Xray
не изменяются):

- `panel-settings.json` — источники-чекеры, `extra_sources`, пресеты приоритета, WL-тумблеры
  и пресеты пользователей, значение по умолчанию;
- `checker_config.json` — сгенерированная конфигурация `wl-checker`, которую он читает из
  своего `state_dir`;
- `wl-usage.json` — статистика запросов подписки (`subId`, время, IP/UA, WL, пресет, число
  WL-серверов).

## Ограничения

- Вкладка не запускает проверки и публикацию: запуск, таймеры и push остаются на `wl-checker`
  и systemd; панель только пишет `checker_config.json` и настройки.
- WL-ссылки добавляются только в основную подписку `/sub/<subId>` (base64/loon);
  JSON/Clash-эндпоинты не изменяются и по умолчанию выключены (`subJsonEnable`/`subClashEnable`).
- Если `wl-checker` работает на другом хосте, каталог `state_dir` с `checker_config.json`
  нужно расшарить/скопировать или указать `WL_CONFIG`.
- Скорость и доступность узлов — по данным чекера на момент его прогона.
- `wl_freshness.json` читается как есть; если отдельных меток нет, баннер просто не показывается.
- Порог «устарело» — 45 минут (как в существующем HTTPS-зонде).
- API возвращает приватные `uri` профилей и статистику использования (IP/UA): доступ только
  по сессии панели, не публиковать ответы API и не давать доступ к вкладке посторонним.
- `x-ui update` перезаписывает кастомный бинарник официальным — после обновления панели
  WL-сборку нужно установить заново.

## Безопасность

- Вкладка читает статусы из `XUI_WL_STATUS_DIR` и пишет только `panel-settings.json`,
  `checker_config.json` и `wl-usage.json`; она не изменяет БД панели, конфиг Xray и не
  перезапускает сервисы.
- Процессу `x-ui` нужны чтение статусов и запись файлов настроек/статистики в
  `XUI_WL_STATUS_DIR`; `wl-checker` — чтение `checker_config.json` и запись статусов. Права
  лучше ограничить владельцем/группой сервиса.
- `wl-usage.json` содержит IP и User-Agent клиентов — считать эти данные приватными.
- В публичном репозитории нет IP-адресов, доменов и логинов реальной инфраструктуры; на
  скриншотах — синтетические данные (RFC 5737).
- Об уязвимостях upstream-кода сообщайте по политике [SECURITY.md](SECURITY.md).

## Лицензия

Как у upstream 3x-ui — GPL-3.0 (см. [LICENSE](LICENSE)).
## Ручная перепроверка WL

Кнопка «Пересканировать» позволяет выбрать домашний чекер, резервный или оба. Каждый выбранный чекер повторяет свои штатные тесты на последних десяти отобранных профилях, с отдельным пустым кэшем. Сбои и пустые результаты сохраняют предыдущую публикацию. Результаты сортируются по убыванию скорости, затем по TTFB и TCP. После исключения повторов по URI без метки в подписку попадает до десяти профилей. Панель показывает успех после проверки HTTPS-выдачи. Следующая плановая публикация снова обновляет подписку по правилам установки.

API панели принимает POST /panel/api/wl/rescan с полем source (all, home или reserve). GET по тому же маршруту возвращает состояние задания и число опубликованных профилей. Панель вызывает установленный администратором /usr/local/libexec/x-ui-wl-rescan. Координатор хранит одно задание в закрытом каталоге. Внешний работник может только получить своё задание и отправить результат с его идентификатором по настроенному аутентифицированному каналу. HTTP-источники панели сами по себе работниками не являются.

В комплект входят scripts/wl-rescan.py и scripts/wl-rescan-worker.py. Для интеграции с действующим Python-чекером задайте в закрытом wl-rescan-worker.json путь checker и общий с плановой службой lock. Домашнему работнику также нужен путь push к установленному SSH-клиенту публикации. Команды poll и finish на центральном узле привязывают к личности работника. Периодическое действие publish выполняется на издателе. Ссылки и параметры доступа хранятся только в закрытых рабочих файлах.

