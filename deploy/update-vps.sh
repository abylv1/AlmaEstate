#!/usr/bin/env bash
# Обновление AlmaEstate на VPS после замены файлов проекта. База, фото и .env сохраняются.
# Запуск из папки проекта:  sudo bash deploy/update-vps.sh
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d --build --remove-orphans
docker image prune -f >/dev/null
docker compose -f docker-compose.yml -f docker-compose.vps.yml ps
