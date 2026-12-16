# Изменённые файлы

Полный diff — в [patches/wl-tab.patch](patches/wl-tab.patch). Список из
`git diff --name-status 59c9bdfb..HEAD -- internal frontend/src frontend/public`:

| Файл | Статус | Зачем |
|---|---|---|
| `frontend/public/openapi.json` | M | пересобран OpenAPI с WL-эндпоинтами |
| `frontend/src/components/command-palette/CommandPalette.tsx` | M | команда «Белые списки» в command palette |
| `frontend/src/pages/api-docs/endpoints.ts` | M | каталог API для `GET /panel/api/wl/servers` и `POST /panel/api/wl/settings` |
| `frontend/src/pages/wl/WlPage.css` | A | стили страницы WL |
| `frontend/src/pages/wl/WlPage.tsx` | A | страница WL: обзор, редактор чекеров/настроек, пресеты, пользователи, статистика |
| `frontend/src/routes/panelRoutes.tsx` | M | маршрут `/wl` |
| `internal/sub/controller.go` | M | выдача WL-ссылок в `/sub/<subId>` и запись статистики |
| `internal/web/controller/api.go` | M | регистрация группы `/panel/api/wl` |
| `internal/web/controller/wl.go` | A | `GET /panel/api/wl/servers`, `POST /panel/api/wl/settings` |
| `internal/web/entity/wl.go` | A | модели WL, настроек, пресетов и статистики |
| `internal/web/service/wl.go` | A | чтение статусов, сборка `WlOverview`, нормализация ссылок |
| `internal/web/service/wl_settings.go` | A | настройки WL, `checker_config.json`, пресеты, ранжирование и статистика |
| `internal/web/service/wl_settings_test.go` | A | тесты настроек, пресетов, ранжирования и выдачи WL |
| `internal/web/service/wl_test.go` | A | тесты чтения статусов и устойчивости к битым файлам |
| `internal/web/translation/*.json` (14 файлов) | M | ключи `menu.wl`, `pages.wl.*` для всех локалей панели |

Новые файлы продублированы в каталоге `new-files/`; актуальный список изменений —
`new-files/modified-file-lists/changed-files.txt`. Контрольные суммы патча и `new-files/`
лежат в `scripts/CHECKSUMS.sha256` (проверка: `bash scripts/verify-checksums.sh`).
`new-files/go.mod` — служебная заглушка модуля, чтобы `go test ./...` не собирал
снимок `new-files/` как отдельный пакет.
