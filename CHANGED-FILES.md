# Изменённые файлы

Полный diff — в [patches/wl-tab.patch](patches/wl-tab.patch). Список из
`git diff --name-status 59c9bdfb..HEAD -- internal/web frontend/src frontend/public`:

| Файл | Статус | Зачем |
|---|---|---|
| `internal/web/service/wl.go` | A | сервис чтения файлов состояния, нормализация серверов и ссылок |
| `internal/web/service/wl_test.go` | A | 4 теста: два источника, отсутствие файлов, битый JSON, fallback ссылок |
| `internal/web/entity/wl.go` | A | структуры `WlServer`, `WlSource`, `WlOverview` |
| `internal/web/controller/wl.go` | A | `GET /panel/api/wl/servers` |
| `internal/web/controller/api.go` | M | регистрация группы `/wl` |
| `frontend/src/pages/wl/WlPage.tsx` | A | страница «Белые списки» (таблица, фильтры, карточки, копирование) |
| `frontend/src/pages/wl/WlPage.css` | A | стили страницы |
| `frontend/src/routes/panelRoutes.tsx` | M | маршрут `/wl` |
| `frontend/src/components/command-palette/CommandPalette.tsx` | M | ключевые слова для поиска команды |
| `internal/web/translation/*.json` (14 шт.) | M | ключи `pages.wl.*` и `menu.wl` |
| `frontend/src/pages/api-docs/endpoints.ts` | M | запись `GET /panel/api/wl/servers` для каталога API (требование `TestRouteRegistryContract`) |
| `frontend/public/openapi.json` | M | пересобран из `endpoints.ts` при `npm run build` |

Новые файлы также продублированы в каталоге `new-files/`.
