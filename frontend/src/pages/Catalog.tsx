import { useMemo } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDownUp, Map, LayoutGrid, Heart, MapPin } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, fmt, href, useGet, clean, useOptions } from '../services/api';
import { Loading, Empty, Problem, Pages } from '../components/UI';
import { SearchBar, Chips } from '../components/Filters';
import { Grid } from '../components/Cards';
import type { Page, Filters, Item } from '../types';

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
          <div className={home ? 'hero' : 'compact-search'}>
            {home && (
              <div className="hero-text">
                <h1>{t('Ваша квартира в Алматы')}</h1>
                <p>{t('Сравните цены, выберите район и найдите свой дом на карте.')}</p>
              </div>
            )}
            <SearchBar filters={f} apply={apply} />
          </div>
          {options?.notice && <p className="reply multiline notice">{options.notice}</p>}
          <Chips filters={f} apply={apply} />
        </>
      )}
      <div className="toolbar row between">
        <div className="row">
          <h2>{favorites ? t('Избранное') : t('Каталог квартир')}</h2>
          {data && <span className="count">{fmt(data.total)}</span>}
        </div>
        {!favorites && (
          <div className="row tools">
            <label className="sort">
              <ArrowDownUp size={16} />
              <select
                aria-label={t('Сортировка')}
                value={f.sort || 'new'}
                onChange={(e) => apply({ ...f, page: '', sort: e.target.value }, false)}
              >
                <option value="new">{t('Сначала новые')}</option>
                <option value="low">{t('Сначала дешевле')}</option>
                <option value="high">{t('Сначала дороже')}</option>
                <option value="area">{t('Сначала просторнее')}</option>
              </select>
            </label>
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
          <p>{t('Жильё в Алматы на одной карте')}</p>
        </div>
      </div>
      <h2>{t('Откуда берутся объявления')}</h2>
      <p>
        {t(
          'Карточки «Из базы CSV» показывают исходные сведения из набора данных. Они нужны для сравнения цен и расположения. Актуальность продажи не подтверждена. Имена владельцев, номера телефонов, фотографии и адреса в файле отсутствуют.',
        )}
      </p>
      <p>
        {t(
          'Карточки «От продавца» добавляют пользователи. Перед публикацией администратор проверяет объявление. Уточняйте документы, цену и условия у владельца.',
        )}
      </p>
      <h2>{t('Что означают отметки')}</h2>
      <p>
        {t(
          'Район и микрорайон или квартал объекта из базы определяются по его координатам и доступным границам OpenStreetMap. При отсутствии однозначного совпадения поле остаётся пустым. Звёздочка у этажа обозначает расхождение с этажностью дома. Условные коды без расшифровки сохранены как в исходном файле.',
        )}
      </p>
      <div className="row">
        <Link className="btn" to="/map">
          <MapPin size={16} />

          {t('Открыть карту')}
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
