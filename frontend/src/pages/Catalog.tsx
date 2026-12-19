import { useMemo } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDownUp, Map, LayoutGrid, Heart, MapPin, BarChart3 } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, fmt, href, useGet, clean, useOptions } from '../services/api';
import { Dropdown, Loading, Empty, Problem, Pages } from '../components/UI';
import { SearchBar, Chips } from '../components/Filters';
import { Grid } from '../components/Cards';
import type { Page, Filters, Item } from '../types';
import { Method } from '../components/Market';

import { t } from '../i18n';
export function Catalog({ favorites = false }: { favorites?: boolean }) {
  const [params] = useSearchParams(),
    nav = useNavigate(),
    loc = useLocation(),
    { user } = useSession();
  const { data: options } = useOptions();
  const home = loc.pathname === '/';
  const f = useMemo(() => Object.fromEntries(params), [params]);
  const { data, error, isLoading } = useGet<Page<Item>>(href(favorites ? '/favorites' : '/properties', f));
  function apply(value: Filters, record = true) {
    const next = clean(value);
    if (user && record) void api('/history', 'POST', next).catch(() => {});
    nav(href(favorites ? '/favorites' : '/catalog', next));
    window.scrollTo(0, 0);
  }
  return (
    <main className="wrap catalog">
      {!favorites && (
        <>
          <div className={home ? 'hero hero-compact' : 'compact-search'}>
            {home && (
              <div className="hero-text">
                <h1>{t('Сравните цены на квартиры в Алматы')}</h1>
                <p>{t('Цена за м² по районам, ваша квартира на фоне района и сравнение до трёх вариантов.')}</p>
              </div>
            )}
            <SearchBar filters={f} apply={apply} />
            {home && (
              <div className="hero-actions row">
                <Link className="btn primary" to={href('/map', f)}>
                  <Map size={17} />
                  {t('Открыть карту цен')}
                </Link>
                <Link className="btn glass" to="/analytics">
                  <BarChart3 size={17} />
                  {t('Где хватает бюджета?')}
                </Link>
              </div>
            )}
          </div>
          {options?.notice && <p className="reply multiline notice">{options.notice}</p>}
          <Chips filters={f} apply={apply} />
        </>
      )}
      <div className="toolbar row between">
        <div className="row">
          <h2>{favorites ? t('Избранное') : t('Каталог квартир')}</h2>
          {data && <span className="count">{fmt(data.total)}</span>}
          {data?.sources && data.total > 0 && (
            <span className="muted source-split">
              {t('Архивных')}: {fmt(data.sources.csv)} · {t('От продавцов')}: {fmt(data.sources.seller)}
            </span>
          )}
        </div>
        {!favorites && (
          <div className="row tools">
            <Dropdown
              className="sort"
              align="right"
              icon={<ArrowDownUp size={16} />}
              label={t('Сортировка')}
              value={f.sort || 'new'}
              onChange={(v) => apply({ ...f, page: '', sort: v }, false)}
              choices={[
                { value: 'new', label: t('Сначала новые') },
                { value: 'low', label: t('Сначала дешевле') },
                { value: 'high', label: t('Сначала дороже') },
                { value: 'area', label: t('Сначала просторнее') },
                { value: 'ppm_low', label: t('Дешевле за м²') },
                { value: 'ppm_high', label: t('Дороже за м²') },
              ]}
            />
            <div className="switch row">
              <span className="on">
                <LayoutGrid size={16} />

                {t('Список')}
              </span>
              <Link to={href('/map', f)}>
                <Map size={16} />

                {t('Карта')}
              </Link>
            </div>
          </div>
        )}
      </div>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <Problem error={error} />
      ) : (
        data && (
          <>
            {data.items.length ? (
              <Grid items={data.items} />
            ) : favorites ? (
              <Empty title={t('В избранном пока пусто')}>
                <p>{t('Нажмите на сердечко у квартиры, чтобы вернуться к ней позже.')}</p>
                <Link className="btn" to="/catalog">
                  <Heart size={17} />

                  {t('Выбрать квартиру')}
                </Link>
              </Empty>
            ) : (
              <Empty title={t('Нет квартир по этим условиям')}>
                <button className="btn" onClick={() => apply({})}>
                  {t('Сбросить фильтры')}
                </button>
              </Empty>
            )}
            <Pages {...data} onPage={(page) => apply({ ...f, page: String(page) }, false)} />
          </>
        )
      )}
    </main>
  );
}

export function About() {
  const { data: o } = useOptions();
  return (
    <main className="wrap narrow stack about">
      <div className="hero">
        <div>
          <h1>{t('О проекте AlmaEstate')}</h1>
          <p>{t('Понятные цены на квартиры в Алматы: карта, медианы районов и сравнение')}</p>
        </div>
      </div>
      <h2>{t('Зачем нужен AlmaEstate')}</h2>
      <p>
        {t(
          'Помочь покупателю в Алматы быстро понять, в каких районах хватает бюджета на нужную площадь, как цена конкретной квартиры соотносится с ценами района и чем отличаются два-три выбранных варианта.',
        )}
      </p>
      <h2>{t('Источники данных')}</h2>
      <p>
        {t(
          '«Архивное предложение» — запись из архива объявлений о продаже квартир в Алматы (CSV). Она нужна для сравнения цен и расположения. Актуальность продажи не подтверждена: квартира могла быть уже продана. Имён, телефонов, фотографий и адресов в архиве нет.',
        )}
      </p>
      <p>
        {t(
          '«От продавца» — объявления, которые добавили пользователи. Перед публикацией их проверяет администратор. Уточняйте документы, цену и условия у владельца. В счётчиках каталога и карты эти источники показаны отдельно.',
        )}
      </p>
      <h2>{t('Как определяется район')}</h2>
      <p>
        {t(
          'Район и микрорайон записи из архива определяются по её координатам и границам OpenStreetMap. Если совпадения нет, поле остаётся пустым, а такие записи не входят в медианы районов. Звёздочка у этажа обозначает расхождение с этажностью дома.',
        )}
      </p>
      <h2>{t('Как мы считаем медиану')}</h2>
      <Method />
      <h2>{t('Ограничения архива')}</h2>
      <p>
        {t(
          'Это цены предложений, а не сделок. Дата выгрузки архива неизвестна, поэтому мы не строим динамику цен по времени. Часть полей архива хранится в виде кодов без подтверждённой расшифровки: мы их не показываем, но сохраняем в базе. Фотографий, отзывов, рейтингов и оценок ИИ на сайте нет.',
        )}
      </p>
      <div className="row">
        <Link className="btn" to="/map">
          <MapPin size={16} />

          {t('Открыть карту цен')}
        </Link>
        <Link className="btn outline" to="/catalog">
          {t('В каталог')}
        </Link>
      </div>
      {o?.support_email && (
        <a className="link" href={'mailto:' + o.support_email}>
          {t('Поддержка ·')} {o.support_email}
        </a>
      )}
      <p className="muted">
        {t('Панорама Алматы ©')}{' '}
        <a href="https://commons.wikimedia.org/wiki/File:Almaty_K%C3%B6k_T%C3%B6be.jpg">Dauren Nabijan, CC0</a>
        {t('. Данные карт ©')} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors, ODbL</a>
        {t('. Границы и схема улиц получены из')}{' '}
        <a href="https://download.geofabrik.de/asia/kazakhstan.html">{t('выгрузки Geofabrik')}</a>.{' '}
        <a href="https://www.openstreetmap.org/fixthemap">{t('Сообщить об ошибке карты')}</a>.
      </p>
    </main>
  );
}
