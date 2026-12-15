#!/bin/bash
# Проверить контрольные суммы файлов снимка WL-кода.
set -euo pipefail
cd "$(dirname "$0")/.."
sha256sum -c scripts/CHECKSUMS.sha256
