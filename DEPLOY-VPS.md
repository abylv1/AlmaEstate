# AlmaEstate на своём VPS (как у GoodTill)

Так работает сайт друга: один сервер (VPS на Hostinger), на нём сразу сайт, сервер API и база данных, один адрес с HTTPS. Разделы открываются по адресам:

| Адрес | Что это |
|---|---|
| `https://ваш-домен/` | Сайт для покупателей: каталог, карта, объявления |
| `https://ваш-домен/business` | Для бизнеса: агентства и собственники подключаются и ведут кабинет |
| `https://ваш-домен/admin` | Панель управления: модерация, пользователи, жалобы, статистика |
| `https://ваш-домен/api/docs` | Документация API |

Сервер не засыпает, база и фото хранятся постоянно, HTTPS-сертификат получается и продлевается сам.

---

## 1. Купить VPS (один раз)

1. На hostinger.com выберите **VPS Hosting**, самый дешёвый план KVM 1 хватает.
2. Операционная система: **Ubuntu 24.04** (можно шаблон «Ubuntu 24.04 with Docker»).
3. Задайте пароль root. После создания в панели VPS будут видны:
   - **IP-адрес**, например `82.25.10.20`;
   - **Hostname**, например `srv123456.hstgr.cloud`. Это и есть готовый домен с HTTPS, как у друга.

> Свой домен (например `almaestate.kz`) тоже подходит: в настройках DNS домена создайте запись **A** на IP сервера и при установке введите этот домен.

## 2. Загрузить проект на сервер

На своём компьютере откройте PowerShell в папке, где лежит `AlmaEstate-full.zip`:

```
scp AlmaEstate-full.zip root@IP_СЕРВЕРА:/root/
ssh root@IP_СЕРВЕРА
```

(Пароль root из панели Hostinger. Можно и через кнопку **Browser terminal** в панели.)

На сервере:

```
apt-get update && apt-get install -y unzip
unzip -o AlmaEstate-full.zip -d /opt
cd /opt/almaestate
```

## 3. Установить и запустить

```
sudo bash deploy/install-vps.sh
```

Скрипт спросит:
- **Домен** — Enter, если подходит предложенный `srvXXXXXX.hstgr.cloud`, или введите свой;
- **Почта и пароль администратора** (пароль от 10 символов).

Дальше он сам поставит Docker, создаст секреты, соберёт проект, запустит базу, сервер и Caddy с HTTPS. Первый запуск 3–7 минут, в конце появятся ссылки.

Вход в админку: `https://ваш-домен/admin`, почта и пароль из этого шага.

## 4. Обновить сайт после изменений

Загрузите новый архив и распакуйте поверх (файл `.env` с паролями и база не затрагиваются):

```
scp AlmaEstate-full.zip root@IP_СЕРВЕРА:/root/
ssh root@IP_СЕРВЕРА
unzip -o AlmaEstate-full.zip -d /opt
cd /opt/almaestate && sudo bash deploy/update-vps.sh
```

## Полезные команды

```
cd /opt/almaestate
docker compose -f docker-compose.yml -f docker-compose.vps.yml ps          # что запущено
docker compose -f docker-compose.yml -f docker-compose.vps.yml logs -f app # логи сервера
docker compose -f docker-compose.yml -f docker-compose.vps.yml restart     # перезапуск
docker compose -f docker-compose.yml -f docker-compose.vps.yml exec app python -m app.manage create-admin  # ещё один админ
```

Резервная копия базы:

```
docker compose -f docker-compose.yml -f docker-compose.vps.yml exec -T db pg_dump -U postgres almaestate > backup.sql
```

## Если что-то не работает

- **Сайт не открывается по https** — проверьте, что домен указывает на IP сервера и порты 80 и 443 открыты (в панели Hostinger → Firewall). Логи: `... logs caddy`.
- **Не входит в админку** — почта и пароль берутся из `.env` только при первом запуске. Создайте нового админа командой `create-admin` выше.
- **Сменить домен** — исправьте `DOMAIN` и `PUBLIC_ORIGIN` в `/opt/almaestate/.env` и запустите `update-vps.sh`.

Что внутри: `docker-compose.yml` (база PostgreSQL и сервер), `docker-compose.vps.yml` (HTTPS через Caddy), `deploy/Caddyfile`, `deploy/install-vps.sh`, `deploy/update-vps.sh`.
