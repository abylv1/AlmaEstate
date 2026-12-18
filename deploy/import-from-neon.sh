#!/usr/bin/env bash
# Переносит все данные (аккаунты, объявления, фото) из базы Neon в базу на этом VPS.
# Данные на VPS при этом заменяются данными из Neon. Копия Neon остаётся в /root/neon-backup.sql.
# Запуск из папки проекта:  sudo bash deploy/import-from-neon.sh
set -euo pipefail
cd "$(dirname "$0")/.."
dc="docker compose -f docker-compose.yml -f docker-compose.vps.yml"

read -rsp "Вставьте строку подключения Neon (postgresql://...), она не отображается: " NEON; echo
case "$NEON" in postgres://*|postgresql://*) ;; *) echo "Это не строка подключения Neon."; exit 1;; esac

echo "== Скачиваю данные из Neon =="
umask 077
docker run --rm -e NEON="$NEON" postgres:17-bookworm \
  sh -c 'pg_dump "$NEON" --no-owner --no-acl' > /root/neon-backup.sql
[ -s /root/neon-backup.sql ] || { echo "Не удалось скачать данные."; exit 1; }
echo "Скачано: $(du -h /root/neon-backup.sql | cut -f1)"

echo "== Заменяю данные на сервере =="
$dc stop app
$dc exec -T db psql -U postgres -d almaestate -v ON_ERROR_STOP=1 \
  -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION almaestate;"
# Строки о настройках новой версии PostgreSQL (например transaction_timeout) база пропускает.
$dc exec -T db psql -q -U almaestate -d almaestate < /root/neon-backup.sql 2>&1 \
  | grep -v -e 'transaction_timeout' -e '^$' || true

echo "== Запускаю сервер =="
$dc start app
for i in $(seq 1 40); do
  if $dc exec -T app python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health',timeout=3)" >/dev/null 2>&1; then
    $dc exec -T db psql -U almaestate -d almaestate -tAc \
      "select 'Аккаунтов: '||(select count(*) from users)||', объявлений: '||(select count(*) from properties)"
    echo "Готово, данные перенесены."
    exit 0
  fi
  printf '.'; sleep 5
done
echo; echo "Сервер не запустился. Логи: $dc logs app"; exit 1
