<div align="center">

| [3x-ui WL-форк](https://github.com/Yar1klamer/3x-ui) | [WL-чекер и агрегатор](https://github.com/Yar1klamer/wl-checker) | [Установщик (3xui-cascade)](https://github.com/Yar1klamer/3xui-cascade) | [Скрипт WL-вкладки](https://github.com/Yar1klamer/3xui-cascade/blob/main/scripts/install-wl-tab.sh) | [Документация WL](WL-TAB.md) |
|---|---|---|---|---|

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./media/3x-ui-dark.png">
    <img alt="3x-ui" src="./media/3x-ui-light.png">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/Yar1klamer/3x-ui/releases"><img src="https://img.shields.io/github/v/release/Yar1klamer/3x-ui?include_prereleases" alt="Release"></a>
  <a href="https://github.com/Yar1klamer/3x-ui/actions"><img src="https://img.shields.io/github/actions/workflow/status/Yar1klamer/3x-ui/release.yml.svg" alt="Build"></a>
  <a href="#"><img src="https://img.shields.io/github/go-mod/go-version/Yar1klamer/3x-ui.svg" alt="GO Version"></a>
  <a href="https://www.gnu.org/licenses/gpl-3.0.en.html"><img src="https://img.shields.io/badge/license-GPL%20V3-blue.svg?longCache=true" alt="License"></a>
  <a href="https://github.com/Yar1klamer/3xui-cascade"><img src="https://img.shields.io/badge/installer-3xui--cascade-22c55e" alt="3xui-cascade"></a>
  <a href="https://github.com/Yar1klamer/wl-checker"><img src="https://img.shields.io/badge/checker-wl--checker-0ea5e9" alt="wl-checker"></a>
</p>

[Русский](/README.md) | [فارسی](/README.fa_IR.md) | [العربية](/README.ar_EG.md) | [中文](/README.zh_CN.md) | [Español](/README.es_ES.md) | [Türkçe](/README.tr_TR.md) | [English (upstream)](https://github.com/MHSanaei/3x-ui/blob/main/README.md)

# 3x-ui — WL Edition (вкладка «Белые списки» + экосистема)

**3x-ui WL Edition** — форк [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) v3.12.0 со встроенным разделом **«Белые списки» (WL)**, ручной перепроверкой узлов, приоритетными пресетами, статистикой выдачи подписок и связкой с внешним чекером и каскадным автоустановщиком.

При обновлении или переходе на форк база `/etc/x-ui/x-ui.db`, TLS-сертификаты, входящие подключения, клиенты, UUID и существующие подписки полностью сохраняются.

> [!NOTE]
> Вкладка «Белые списки» не меняет базу данных панели и конфиг Xray и ничего не перезапускает: она только читает статусы чекеров и атомарно пишет `panel-settings.json`, `checker_config.json`, `wl-usage.json` и `wl-manual-*.json` в `XUI_WL_STATUS_DIR` (по умолчанию `/var/lib/wl-sub`).

## Что добавлено в нашем форке (все улучшения и ссылки)

| Возможность | Что делает | Ссылки |
|---|---|---|
| **Вкладка «Белые списки»** | Отдельный раздел в меню и command palette: обзор серверов, статусы свежести публикации и HTTPS-зонда, фильтры по источникам, копирование URI | [`WL-TAB.md`](WL-TAB.md) · [`WlPage.tsx`](frontend/src/pages/wl/WlPage.tsx) · [`wl.go`](internal/web/service/wl.go) |
| **Редактор чекеров и источников** | Добавление, удаление и включение источников `file` / `http`, свои подписки `extra_sources`, полное управление настройками `wl-checker` прямо из UI через `checker_config.json` | [`wl.go` (API)](internal/web/controller/wl.go) · [`wl_settings.go`](internal/web/service/wl_settings.go) · [`entity/wl.go`](internal/web/entity/wl.go) |
| **Кнопка «Пересканировать»** | Ручная перепроверка последних 10 профилей с пустым кэшем по выбранному чекеру (`Оба чекера` / `Домашний` / `Резервный`), публикация топ-10 по скорости и автооткат при сбое пробы | [`wl_rescan.go`](internal/web/controller/wl_rescan.go) · [`wl-rescan.py`](scripts/wl-rescan.py) · [`wl-rescan-worker.py`](scripts/wl-rescan-worker.py) · [`подробнее`](WL-TAB.md#ручная-перепроверка-wl) |
| **Пресеты, тумблеры и статистика** | Комбинируемые веса пинга/страны/скорости, фильтр стран, выбор пресета через `?wl_preset=`, индивидуальный тумблер WL по `subId` и аудит запросов `wl-usage.json` | [`sub/controller.go`](internal/sub/controller.go) · [`WL-TAB.md`](WL-TAB.md#как-работает) |
| **Автономный WL-чекер и агрегатор** | Вынесенный многопоточный чекер (TCP → Xray 204 → скорость → YouTube → геовыход), 48-ч история устойчивости, кэш, push на VPS и агрегатор подписок | [**Yar1klamer/wl-checker**](https://github.com/Yar1klamer/wl-checker) · [архитектура](https://github.com/Yar1klamer/wl-checker/blob/main/docs/ARCHITECTURE.md) · [схемы JSON](https://github.com/Yar1klamer/wl-checker/blob/main/docs/schemas.md) |
| **Каскадный установщик РФ–NL** | Авторазвёртывание `3x-ui` + `Xray` + `nginx` TLS + `VLESS+XHTTP` через UDS, маршрутизация РФ (прямой выход) и зарубежного трафика через exit-узел, генератор/клонер сайта-заглушки, бэкапы | [**Yar1klamer/3xui-cascade**](https://github.com/Yar1klamer/3xui-cascade) · [установка](https://github.com/Yar1klamer/3xui-cascade#readme) · [`doctor.sh`](https://github.com/Yar1klamer/3xui-cascade/blob/main/scripts/doctor.sh) |
| **Установщик WL-сборки поверх панели** | Скрипт безопасной подмены бинарника `x-ui` на WL-форк с проверкой SHA-256/ELF, healthcheck и автооткатом | [`install-wl-tab.sh`](https://github.com/Yar1klamer/3xui-cascade/blob/main/scripts/install-wl-tab.sh) |
| **Переносимый патч и сборка** | Чистый diff против `MHSanaei/3x-ui` `59c9bdfb`, список затронутых файлов, параметры сборки и контрольные суммы | [`patches/wl-tab.patch`](patches/wl-tab.patch) · [`CHANGED-FILES.md`](CHANGED-FILES.md) · [`BUILD.md`](BUILD.md) · [`verify-checksums.sh`](scripts/verify-checksums.sh) |

<p align="center"><img src="docs/public/images/wl-tab-desktop.png" alt="Вкладка «Белые списки» — десктоп" width="900"></p>
<p align="center"><img src="docs/public/images/wl-tab-menu.png" alt="«Белые списки» в меню панели" width="420"></p>

## Как проверить, что установлен WL-форк

- В боковом меню панели (и в поиске по `Ctrl+K`) есть пункт **«Белые списки»** (`/panel/wl`).
- Эндпоинты `GET /panel/api/wl/servers` и `GET /panel/api/wl/rescan` отвечают JSON с `success: true` (при авторизованной сессии панели).
- По SSH команда `x-ui` открывает меню управления панелью (если `command not found` — панель не установлена или запущена в Docker).

## Установка и обновление

> [!IMPORTANT]
> Данные `/etc/x-ui/x-ui.db`, сертификаты, входящие, клиенты и подписки при установке и обновлении сохраняются.

### 1. Развёртывание сервера и каскада РФ–NL ([Yar1klamer/3xui-cascade](https://github.com/Yar1klamer/3xui-cascade))

Рекомендуемый способ для новых серверов (standalone, выходной `exit` за рубежом или входной `entry` в РФ с `nginx` + `VLESS XHTTP`):

```bash
git clone https://github.com/Yar1klamer/3xui-cascade.git
cd 3xui-cascade
chmod +x install.sh scripts/*.sh
sudo ./install.sh --mode standalone --domain node.example.com --email admin@example.com
```

Установка WL-сборки поверх уже развёрнутой панели с бэкапом и откатом ([`install-wl-tab.sh`](https://github.com/Yar1klamer/3xui-cascade/blob/main/scripts/install-wl-tab.sh)):

```bash
sudo ./scripts/install-wl-tab.sh --binary /path/to/x-ui-wl
```

### 2. Тихое обновление форка (без сброса порта, логина и БД)

```bash
bash <(curl -Ls https://raw.githubusercontent.com/Yar1klamer/3x-ui/main/update.sh)
```

Останавливает панель, скачивает архив релиза из `Yar1klamer/3x-ui`, проверяет `.sha256` и перезапускает `x-ui`.

### 3. Интерактивная установка форка

```bash
bash <(curl -Ls https://raw.githubusercontent.com/Yar1klamer/3x-ui/main/install.sh)
```

Чтобы установить `dev-latest` (скользящую сборку из ветки `main`):

```bash
bash <(curl -Ls https://raw.githubusercontent.com/Yar1klamer/3x-ui/main/install.sh) dev-latest
```

> [!TIP]
> Скрипты `install.sh` и `update.sh` скачивают готовые архивы из [Releases этого форка](https://github.com/Yar1klamer/3x-ui/releases). Чтобы архивы `dev-latest` собирались автоматически на каждый коммит, включите workflow во вкладке [Actions](https://github.com/Yar1klamer/3x-ui/actions) (либо соберите бинарник из исходников ниже).

### 4. Сборка из исходников или наложение патча

Требуются Go (версия из `go.mod`, сейчас `1.27.5`) и Node.js (версия из `.nvmrc`, сейчас `26`):

```bash
git clone https://github.com/Yar1klamer/3x-ui.git
cd 3x-ui
cd frontend && npm ci && npm run build && cd ..
CGO_ENABLED=1 go build -ldflags "-w -s" -o x-ui .
```

Подробности сборки и наложения [`patches/wl-tab.patch`](patches/wl-tab.patch) на чистый upstream — в [`WL-TAB.md`](WL-TAB.md) и [`BUILD.md`](BUILD.md).

### 5. Docker

```bash
git clone https://github.com/Yar1klamer/3x-ui.git
cd 3x-ui
docker compose up -d --build
```

Либо замените образ в `docker-compose.yml` на `ghcr.io/yar1klamer/3x-ui:latest` (при публикации образа через workflow [Docker](.github/workflows/docker.yml)). Для работы Fail2ban по лимитам IP контейнеру нужны `NET_ADMIN` и `NET_RAW`.

## Откат к оригинальной панели

Если нужно вернуться на оригинальную версию [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) (база, клиенты и сертификаты сохраняются):

```bash
bash <(curl -Ls https://raw.githubusercontent.com/MHSanaei/3x-ui/master/install.sh)
```

Если WL-сборка устанавливалась через [`install-wl-tab.sh`](https://github.com/Yar1klamer/3xui-cascade/blob/main/scripts/install-wl-tab.sh), используйте откат к сохранённому бэкапу:

```bash
sudo ./scripts/install-wl-tab.sh --rollback /root/cascade-backups/wl-tab-<UTC>
```

## Базовые возможности 3X-UI

- **Многопротокольные входящие подключения** — VLESS, VMess, Trojan, Shadowsocks, WireGuard, AmneziaWG (в пространстве пользователя без DKMS), TUIC v5, Hysteria2, MTProto, HTTP, SOCKS, Dokodemo-door и TUN.
- **Современные транспорты и безопасность** — TCP, mKCP, WebSocket, gRPC, HTTPUpgrade и XHTTP с TLS, XTLS и REALITY.
- **Управление клиентами и трафиком** — квоты, сроки действия, лимиты IP (Fail2ban), HWID, циклы продления, онлайн-статус, ссылки и QR-коды.
- **Поддержка нескольких узлов, маршрутизация и балансировщики** — WARP, NordVPN, PIA, правила geosite/geoip, цепочки исходящих прокси.
- **Встроенный сервер подписок** — raw, JSON, Clash и [пользовательские шаблоны](docs/custom-subscription-templates.md).
- **Telegram- и Discord-боты**, RESTful API с токенами, PWA, SQLite / PostgreSQL, 14 языков интерфейса.

<details>
<summary>Скриншоты базового интерфейса 3X-UI</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./media/01-overview-dark.png">
  <img alt="Overview" src="./media/01-overview-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./media/02-add-inbound-dark.png">
  <img alt="Inbounds" src="./media/02-add-inbound-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./media/03-add-client-dark.png">
  <img alt="Add client" src="./media/03-add-client-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./media/05-add-nodes-dark.png">
  <img alt="Configs" src="./media/05-add-nodes-light.png">
</picture>

</details>

## Поддерживаемые платформы и переменные окружения

**ОС:** Ubuntu, Debian, Armbian, Fedora, CentOS, RHEL, AlmaLinux, Rocky Linux, Oracle Linux, Amazon Linux, Arch, Manjaro, openSUSE, Alpine, Windows.
**Архитектуры:** `amd64` · `386` · `arm64` · `armv7` · `armv6` · `armv5` · `s390x`.

Ключевые переменные окружения для WL-вкладки и БД (полный список — в [документации upstream](https://docs.sanaei.dev/ru/docs/reference/env-vars)):

| Переменная | Описание | По умолчанию |
|---|---|---|
| `XUI_WL_STATUS_DIR` | Каталог статусов чекеров, `panel-settings.json`, `checker_config.json`, `wl-usage.json` | `/var/lib/wl-sub` |
| `WL_JOB_DIR` | Каталог состояния координатора ручной перепроверки `wl-rescan.py` | `/var/lib/x-ui-wl-rescan` |
| `XUI_DB_TYPE` | Бэкенд базы данных: `sqlite` или `postgres` | `sqlite` |
| `XUI_DB_FOLDER` | Каталог для SQLite | `/etc/x-ui` |
| `XUI_INIT_WEB_BASE_PATH` | Начальный URI-путь веб-панели | `/` |

## Благодарности и лицензия

- Базовая панель: [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) (лицензия **GPL-3.0**, см. [LICENSE](LICENSE)).
- Ядро: [XTLS/Xray-core](https://github.com/XTLS/Xray-core).
- Правила маршрутизации: [Russia v2ray rules](https://github.com/runetfreedom/russia-v2ray-rules-dat) и [Iran v2ray rules](https://github.com/FDeghy/Iran-v2ray-rules).
