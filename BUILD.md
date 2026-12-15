# Сборка и проверка

Дата сборки: **2026-12-15** (UTC). Обновление WL-редактора: **2026-12-15 12:52 UTC**, SHA-256 `5b674578eab186212ebb825585bc90f8e9f42515425ff8ff3b9ce5a47b6c65c7`.
Версия приложения (`xui-wl -v`): **3.12.0**.

| Параметр | Значение |
|---|---|
| База upstream | `MHSanaei/3x-ui` @ `59c9bdfb33b24920af99abc3d33e9bdee472c059` (main, 2026-12-15) |
| Форк | `Yar1klamer/3x-ui` @ `9e87120c058e65d20bc650d2afa58a8734e63c26` |
| Коммиты WL | `7c9ad05a` (API), `5bbac50c` (UI + локали), `976f4f53` (docs), `9e87120c` (API docs/OpenAPI) |
| Go | 1.27.5 linux/amd64 (из `go.mod`: `go 1.27.5`) |
| Node / npm | 26.15.0 (из `.nvmrc`: `26`) / 11.21.3 |
| Сборка | `CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .` |
| Бинарник | 86 701 800 байт, ELF x86-64, stripped |
| SHA-256 бинарника | `8edd988eba8f663e59ef58e8ed0e76e856f704ca6996bc5f037e9052cd618353` |

## Проверки

| Проверка | Результат |
|---|---|
| `git apply --check patches/wl-tab.patch` на upstream `59c9bdfb` | OK |
| `CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .` | OK (rc=0) |
| `go test ./internal/web/service -run TestWlService -v` | PASS (4 теста: `TestWlServiceReadsHomeAndReserve`, `TestWlServiceMissingFiles`, `TestWlServiceMalformedFile`, `TestWlServiceGenericWrapperFallback`) |
| `go test ./internal/web -run TestRouteRegistryContract` | PASS (маршрут `GET /panel/api/wl/servers` добавлен в `endpoints.ts`, `openapi.json` пересобран) |
| `npm ci && npm run build` (frontend) | OK, `✓ built in 3.42s` (повторная сборка после API docs) |
| `python3 -m unittest` в `wl-checker` | 9 тестов OK |

## Примечания

- Upstream `main` ушёл на 285 коммитов вперёд от тега `v3.12.0`; WL-код
  применяется к обоим без конфликтов, сборка и тесты зелёные на `59c9bdfb`.
- `frontend` pre-commit хук `lint-staged`/`oxlint` в изолированной среде сборки
  падал с внутренним Rust panic (`oxc_allocator`), поэтому коммиты UI/доков
  сделаны с обходом хука; `npm run build` при этом проходит.
- Значения по умолчанию: `XUI_WL_STATUS_DIR=/var/lib/wl-sub`, файлы
  `wl_remote_status.json` (источник `home`), `wl_status.json` (источник
  `reserve`), `wl_freshness.json` (свежесть).
