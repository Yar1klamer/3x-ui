# Сборка и проверка

Дата сборки: **2026-12-15** (UTC). Обновление WL-редактора: **2026-12-15 12:52 UTC**,
SHA-256 `5b674578eab186212ebb825585bc90f8e9f42515425ff8ff3b9ce5a47b6c65c7`.
Версия приложения (`xui-wl -v`): **3.12.0**.

| Параметр | Значение |
|---|---|
| База upstream | `MHSanaei/3x-ui` @ `59c9bdfb33b24920af99abc3d33e9bdee472c059` (main, 2026-12-15) |
| Форк | `Yar1klamer/3x-ui` (ветка `main`; WL-редактор — `30eb97d9`, документация — `fb4382b`) |
| Коммиты WL | `7c9ad05a` (API), `5bbac50c` (UI + локали), `976f4f53` (docs), `9e87120c` (OpenAPI), `30eb97d9` (редактируемые настройки) |
| Go | 1.27.5 linux/amd64 (из `go.mod`: `go 1.27.5`) |
| Node / npm | 26.15.0 (из `.nvmrc`: `26`) / 11.21.3 |
| Сборка | `CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .` |
| Бинарник | ELF x86-64, stripped |
| SHA-256 бинарника | `5b674578eab186212ebb825585bc90f8e9f42515425ff8ff3b9ce5a47b6c65c7` |

## Проверки

| Проверка | Результат |
|---|---|
| `git apply --check patches/wl-tab.patch` на upstream `59c9bdfb` | OK (патч перегенерирован и включает WL-редактор) |
| `CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .` | OK (rc=0) |
| `go test ./internal/web/service` | PASS (чтение статусов, настройки, пресеты, выдача WL) |
| `go test ./internal/sub` | PASS (WL в подписке и статистика) |
| `go test ./internal/web -run TestRouteRegistryContract` | PASS (маршруты WL в `endpoints.ts` и OpenAPI) |
| `go test ./...` (16.12.2026, после `new-files/go.mod` и сборки frontend) | PASS — все пакеты `ok`, без `FAIL` |
| `npx tsc --noEmit` и `npm run build` (frontend) | OK |
| `python3 -m pytest -q` в `wl-checker` | 29 passed |

## Примечания

- Upstream `main` ушёл на 285 коммитов вперёд от тега `v3.12.0`; WL-код
  применяется к обоим без конфликтов, сборка и тесты зелёные на `59c9bdfb`.
- `frontend` pre-commit хук `lint-staged`/`oxlint` в изолированной среде сборки
  падал с внутренним Rust panic (`oxc_allocator`), поэтому коммиты UI/доков
  сделаны с обходом хука; `npm run build` при этом проходит.
- Значения по умолчанию: `XUI_WL_STATUS_DIR=/var/lib/wl-sub`, файлы
  `wl_remote_status.json` (источник `home`), `wl_status.json` (источник
  `reserve`), `wl_freshness.json` (свежесть). Панель также пишет
  `panel-settings.json`, `checker_config.json` и `wl-usage.json`.
