# HTTP API AlmaEstate

Базовый адрес для локальной работы — [http://127.0.0.1:8000/api](http://127.0.0.1:8000/api). Интерактивная документация доступна по адресу [Swagger UI](http://127.0.0.1:8000/api/docs), схема — в [openapi.json](openapi.json) и [на сервере](http://127.0.0.1:8000/api/openapi.json). Дальнейшие пути указаны относительно /api.

## Вход и формат запросов

Все изменения требуют заголовка `X-Alma: 1`. При работе через Swagger нажмите **Authorize** и в поле AlmaHeader введите **1**. Для входа выполните POST /auth/login. Клиент должен сохранять cookie сеанса и возвращать её с последующими запросами. Пароли и JWT не записываются в Local Storage.

Отправляйте JSON, за исключением форм объявлений. Для операции без аргументов отправляйте пустой объект JSON. Сервер требует Content-Length и проверяет Origin браузера. Внешние источники для браузерных запросов не разрешены. Переход с 127.0.0.1 на localhost создаёт другую область cookies.

| Метод и путь | Назначение |
|---|---|
| POST /auth/register | Поля email, password, name, role. Роль buyer или seller. Поле phone необязательно. Возвращает пользователя и открывает сессию. |
| POST /auth/login | Поля email и password. |
| GET /auth/me | Текущий аккаунт или null. |
| PUT /auth/me | Имя name, необязательные phone и bio. Телефон и описание продавца видны на публичных карточках. |
| PUT /auth/password | Текущий пароль current, новый пароль password. Старые сессии закрываются. |
| POST /auth/logout | Отзыв текущей сессии и удаление cookie. |

## Поиск и карта

`GET /properties` возвращает поля items, total, page, size. Нумерация страниц начинается с 1, стандартный размер 12, максимум 48. Цена в целых тенге, площадь в м². Все заполненные условия применяются одновременно.

| Параметр | Значение |
|---|---|
| q | Название, локация, описание, код комплекса, номер записи. Для точного ID используйте # или № перед числом с URL-кодированием. |
| district, microdistrict | Значения из GET /options. Специальное значение __unknown выбирает пустое поле. |
| rooms, floor, floors, year | Точное количество комнат, этаж, этажность, год. |
| price_min, price_max, area_min, area_max | Включительные границы диапазонов. |
| building, renovation | Значения из GET /options, включая исходные коды. |
| source, seller_id | csv или seller и при необходимости ID конкретного продавца. |
| sort | new по времени создания, low и high по цене, area по убыванию площади. |

Пример для PowerShell, где объявления и маркеры имеют одни условия поиска.

```powershell
$api = 'http://127.0.0.1:8000/api'
$filter = 'rooms=2&price_max=50000000&area_min=45&sort=low'
$page = Invoke-RestMethod "$api/properties?$filter"
$markers = Invoke-RestMethod "$api/markers?$filter"
$page.total
$markers.Count
$page.items | Select-Object id, price, rooms, area, district
```

| Метод и путь | Назначение |
|---|---|
| GET /markers | Все совпавшие объекты с валидными координатами. Пагинация списка не применяется. Формат каждой строки — [id, lat, lon, price, rooms, area]. |
| GET /options | Справочники фильтров, текст сообщения и почта поддержки. |
| GET /locate?lat=43.25&lon=76.92 | Район и микрорайон по локальным полигонам. Неопределённые значения возвращаются как null. |
| GET /properties/{id} | Полная карточка, фотографии, продавец и похожие квартиры. Для неопубликованных объектов требуется владелец или администратор. |
| POST /properties/{id}/view | Учитывается один просмотр на объект и посетителя за 30-минутный интервал. Собственные просмотры продавца и администратора исключены. |
| GET /photos/{id} | Фотография WebP. Параметр small=true возвращает миниатюру. Доступ зависит от статуса объекта и пользователя. |
| GET /sellers/{id} | Публичная часть профиля продавца. |
| GET /health | Проверка соединения с базой и наличия таблицы properties. |

## Кабинет и обращения

| Метод и путь | Назначение |
|---|---|
| GET /favorites | Сохранённые публичные квартиры текущего пользователя с пагинацией. |
| PUT или DELETE /favorites/{id} | Сохранить или убрать объект из избранного. |
| GET, POST или DELETE /history | Показать до 50 последних наборов условий, добавить JSON фильтров или очистить свою историю. |
| POST /properties/{id}/inquiries | Обращение с полем message длиной 3–1600 символов. Для объектов без реального продавца обращение недоступно. |
| GET /inquiries | Собственные отправленные и полученные обращения. Поле incoming указывает направление. |
| PATCH /inquiries/{id} | Продавец объекта задаёт status из new, answered, closed. Для answered нужен текст reply. |
| POST /properties/{id}/reports | Отправить жалобу с текстом message. |
| GET /seller/overview | Количество объектов, опубликованных и ожидающих проверки, просмотры, сохранения и обращения. |
| GET /seller/properties | Только свои объявления. Параметры page и status. |

## Создание и редактирование

POST /properties доступен продавцу. PUT /properties/{id} доступен владельцу и администратору. Формат multipart/form-data, где payload содержит строку JSON по схеме Listing, а каждое новое фото передаётся отдельным полем files.

Обязательные поля продавца — title, description, price, district, microdistrict, rooms, area, floor, floors, year, building, renovation, furniture, bathroom, mortgage, lat и lon. Точный адрес address необязателен. Пара координат должна относиться к зоне сервиса. Приложение проверяет этажность и наличие от 1 до 12 фотографий. Допустимы JPEG, PNG и WebP до 8 МиБ каждый, минимум 100 пикселей с короткой стороны и до 24 миллионов пикселей. На диске остаются оптимизированные версии без исходных метаданных. Общий предел запроса — 102 МиБ.

Пример отправки из клиентского кода с уже заполненными полями и реальными файлами.

```javascript
async function submitListing(fields, photos, current) {
  const form = new FormData()
  const payload = {
    ...fields,
    revision: current?.revision,
    keep: current?.images.map(image => image.id) ?? [],
    main: 0
  }
  form.append('payload', JSON.stringify(payload))
  for (const photo of photos) form.append('files', photo)
  const endpoint = current ? '/api/properties/' + current.id : '/api/properties'
  const result = await fetch(endpoint, {
    method: current ? 'PUT' : 'POST',
    headers: {'X-Alma': '1'},
    body: form
  })
  if (!result.ok) throw new Error((await result.json()).detail)
  return result.json()
}
```

При изменении keep перечисляет ID старых фото, которые нужно оставить. Остальные будут удалены после успешного сохранения. Индекс main начинается с нуля в последовательности из keep и новых файлов. Ответ содержит id, revision и status. При конфликте версий сервер возвращает 409. Перечитайте карточку перед повторным изменением.

PATCH /properties/{id}/status принимает поля status, revision и необязательное note. Продавец может снять объявление в inactive или вернуть снятое в pending. Публикация published и отказ rejected доступны администратору. Для отказа требуется причина note. DELETE /properties/{id}?version=N удаляет объект и зависимые фото. Параметр version равен последней revision.

## Администрирование

Все маршруты /admin проверяют действующую роль администратора на сервере. Таблицы принимают q, page, sort=new или old. Размер страницы 12.

| Метод и путь | Параметры и действие |
|---|---|
| GET /admin/overview | days=7, 30 или 90. Пользователи, объекты, просмотры, жалобы и 6 наборов данных для графиков. |
| GET /admin/users | role, state=online, enabled или disabled. Дополнительная сортировка name. |
| PATCH /admin/users/{id} | Поле enabled разрешает или блокирует вход. Блокировка отзывает все сессии. |
| GET /admin/properties | status, source=csv, seller или flagged. Дополнительная сортировка low и high. Очередь проверки выбирается по status=pending. |
| GET /admin/reports | status=open или resolved. |
| PATCH /admin/reports/{id}?status=resolved | Закрыть жалобу. Значение open открывает её снова. |
| GET /admin/logs | Фильтрация действий по role и тексту. |
| PUT /admin/settings | notice до 250 символов и support_email. Значение null убирает соответствующий текст. |

Активным считается включённый пользователь с действующей сессией и запросом за последние пять минут. Даты группируются по времени Алматы. Средняя цена метра рассчитывается как среднее индивидуальных отношений цены к площади. Регистрации включают созданные через команду аккаунты администраторов. График новых объявлений учитывает существующие записи продавцов всех статусов за выбранный период.

Ошибки API возвращают JSON с полем detail. Типичные коды — 401 для недействительной сессии, 403 при недостаточных правах, 404 для недоступного объекта, 409 для конфликта, 413 при превышении лимита запроса, 422 для неверных полей и 429 для частых обращений. При 429 используйте Retry-After.
