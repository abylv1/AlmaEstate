#!/usr/bin/env bash
# Установка AlmaEstate на VPS (Ubuntu 22.04/24.04, например Hostinger).
# Запуск из папки проекта:  sudo bash deploy/install-vps.sh
# Повторный запуск безопасен: .env и база сохраняются, сайт пересобирается.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$(id -u)" -ne 0 ]; then echo "Запустите через sudo: sudo bash deploy/install-vps.sh"; exit 1; fi

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "== Устанавливаю Docker =="
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true

if [ ! -f .env ]; then
  echo "== Первая настройка =="
  default_domain="$(hostname -f 2>/dev/null || hostname)"
  read -rp "Домен сайта [$default_domain]: " domain
  domain="${domain:-$default_domain}"
  domain="${domain#https://}"; domain="${domain#http://}"; domain="${domain%%/*}"
  read -rp "Почта администратора: " admin_email
  while true; do
    read -rsp "Пароль администратора (от 10 символов): " admin_password; echo
    [ "${#admin_password}" -ge 10 ] && break
    echo "Слишком короткий пароль."
  done
  secret() { openssl rand -hex 32; }
  cp .env.example .env
  chmod 600 .env
  sed -i \
    -e "s|^POSTGRES_ADMIN_PASSWORD=.*|POSTGRES_ADMIN_PASSWORD=$(secret)|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(secret)|" \
    -e "s|^JWT_SECRET=.*|JWT_SECRET=$(secret)|" \
    -e "s|^SECURE_COOKIE=.*|SECURE_COOKIE=true|" \
    -e "s|^PUBLIC_ORIGIN=.*|PUBLIC_ORIGIN=https://$domain|" \
    -e "s|^DOMAIN=.*|DOMAIN=$domain|" \
    -e "s|^MEDIA_STORAGE=.*|MEDIA_STORAGE=database|" \
    .env
  # Почту и пароль пишем без sed, чтобы спецсимволы в пароле не мешали.
  grep -v -e '^ADMIN_EMAIL=' -e '^ADMIN_PASSWORD=' .env > .env.tmp
  printf 'ADMIN_EMAIL=%s\nADMIN_PASSWORD=%s\n' "$admin_email" "$admin_password" >> .env.tmp
  mv .env.tmp .env && chmod 600 .env
  echo "Создан .env для $domain"
fi

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
fi

echo "== Собираю и запускаю (первый раз 3-7 минут) =="
docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d --build --remove-orphans

domain="$(grep '^DOMAIN=' .env | cut -d= -f2)"
echo "== Жду запуска сервера =="
for i in $(seq 1 60); do
  if docker compose -f docker-compose.yml -f docker-compose.vps.yml exec -T app \
     python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health',timeout=3)" >/dev/null 2>&1; then
    echo
    echo "Готово!"
    echo "  Сайт:            https://$domain/"
    echo "  Для бизнеса:     https://$domain/business"
    echo "  Админка:         https://$domain/admin"
    echo "  Документация API https://$domain/api/docs"
    exit 0
  fi
  printf '.'; sleep 5
done
echo
echo "Сервер не ответил за 5 минут. Логи: docker compose -f docker-compose.yml -f docker-compose.vps.yml logs app"
exit 1
