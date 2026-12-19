import { FormEvent, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, Wallet, ArrowUpRight, Map } from 'lucide-react';
import { clean, fmt, href, price, short, useGet, useOptions } from '../services/api';
import { Dropdown, Loading, Problem } from '../components/UI';
import { MethodLink, SourceLine } from '../components/Market';
import { roomLabel } from '../components/Filters';
import { bands } from '../services/bands';
import type { Budget, DistrictTable } from '../types';
import { t, locale } from '../i18n';

const ordered = [...bands].sort((a, b) => a.min - b.min); // blue → red, the order of the API buckets

function Districts() {
  const { data, error, isLoading } = useGet<DistrictTable>('/market/districts', true, 300_000);
  if (isLoading) return <Loading />;
  if (error || !data) return <Problem error={error} />;
  const top = Math.max(...data.districts.map((d) => d.median || 0));
  return (
    <section className="surface stack">
      <div className="row between">
        <h2>{t('Медиана цены за м² по районам')}</h2>
        <MethodLink />
      </div>
      <p className="muted">
        {t('Нажмите на район, чтобы открыть его на карте цен. Цвета распределения совпадают с цветами карты.')}
      </p>
      <div className="district-table" role="table" aria-label={t('Медиана цены за м² по районам')}>
        <div className="dt-row dt-head" role="row">
          <span role="columnheader">{t('Район')}</span>
          <span role="columnheader">{t('Медиана, ₸/м²')}</span>
          <span role="columnheader">{t('Записей')}</span>
          <span role="columnheader">{t('Распределение цен за м²')}</span>
        </div>
        {data.districts.map((d) => (
          <Link
            key={d.district}
            to={href('/map', { district: d.district })}
            className="dt-row"
            role="row"
            title={t('Открыть на карте')}
          >
            <b role="cell">{t(d.district)}</b>
            <span role="cell" className="dt-median">
              {d.median ? fmt(d.median) : t('Недостаточно данных')}
              {d.median && <i style={{ width: (d.median / top) * 100 + '%' }} />}
              {d.p25 != null && d.p75 != null && (
                <small>
                  {t('половина записей')}: {fmt(d.p25)} – {fmt(d.p75)}
                </small>
              )}
            </span>
            <span role="cell">
              <small className="only-mob">{t('Записей')}</small>
              {fmt(d.count)}
              {d.sellers > 0 && (
                <small>
                  + {fmt(d.sellers)} {t('от продавцов')}
                </small>
              )}
            </span>
            <span role="cell" className="spread" aria-label={t('Распределение цен за м²')}>
              {d.bands.map((n, i) =>
                n ? (
                  <i
                    key={i}
                    style={{ flexGrow: n, background: ordered[i].color }}
                    title={`${ordered[i].label}: ${fmt(n)}`}
                  />
                ) : null,
              )}
            </span>
          </Link>
        ))}
      </div>
      <div className="spread-legend row">
        {ordered.map((b) => (
          <span key={b.id}>
            <i className={'dot band-' + b.id} />
            {b.label}
          </span>
        ))}
      </div>
      <p className="muted small">
        {t('В расчёт вошли архивные предложения с известным районом и корректными ценой и площадью. Исключено записей')}
        : {fmt(data.excluded)}. {t('Динамику по времени не показываем: в архиве нет достоверных дат наблюдений.')}{' '}
        <SourceLine s={data.source} />
      </p>
    </section>
  );
}

function BudgetFinder() {
  const [params, setParams] = useSearchParams();
  const { data: o } = useOptions();
  const applied = useMemo(() => Object.fromEntries(params), [params]);
  const [f, set] = useState<Record<string, string>>(applied);
  const change = (k: string, v: string) => set((p) => ({ ...p, [k]: v }));
  const ready = +applied.budget > 0;
  const { data, error, isFetching } = useGet<Budget>(href('/market/budget', clean(applied)), ready, 60_000);
  function submit(e: FormEvent) {
    e.preventDefault();
    setParams(clean(f), { replace: true });
  }
  const filters = (district: string | null) =>
    clean({
      district: district || '__unknown',
      price_max: applied.budget,
      area_min: applied.area_min,
      area_max: applied.area_max,
      rooms: applied.rooms,
    });
  const total = data?.districts.reduce((s, r) => s + r.csv + r.seller, 0) || 0;
  const s = data?.similar;
  return (
    <section className="surface stack budget">
      <h2>
        <Wallet size={22} /> {t('Где хватает моего бюджета?')}
      </h2>
      <form className="budget-form" onSubmit={submit}>
        <label>
          {t('Бюджет, ₸')}
          <input
            type="number"
            min="1"
            required
            placeholder={t('Например, 30000000')}
            value={f.budget || ''}
            onChange={(e) => change('budget', e.target.value)}
          />
        </label>
        <label>
          {t('Площадь от, м²')}
          <input
            type="number"
            min="0"
            step="any"
            value={f.area_min || ''}
            onChange={(e) => change('area_min', e.target.value)}
          />
        </label>
        <label>
          {t('Площадь до, м²')}
          <input
            type="number"
            min="0"
            step="any"
            placeholder={t('Любая')}
            value={f.area_max || ''}
            onChange={(e) => change('area_max', e.target.value)}
          />
        </label>
        <label>
          {t('Комнаты')}
          <Dropdown
            className="field"
            label={t('Комнаты')}
            value={f.rooms || ''}
            onChange={(v) => change('rooms', v)}
            choices={[
              { value: '', label: t('Любые') },
              ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: roomLabel(n) })),
            ]}
          />
        </label>
        <label className="wide-mob">
          {t('Район для похожих квартир')}
          <Dropdown
            className="field"
            label={t('Район')}
            value={f.district || ''}
            onChange={(v) => change('district', v)}
            choices={[
              { value: '', label: t('Не выбран') },
              ...[...(o?.districts || [])]
                .sort((a, b) => t(a).localeCompare(t(b), locale))
                .map((d) => ({ value: d, label: t(d) })),
            ]}
          />
        </label>
        <button className="btn primary">{t('Показать районы')}</button>
      </form>
      {!ready ? (
        <p className="muted">
          {t('Укажите бюджет, площадь и комнаты: покажем, сколько реальных вариантов есть в каждом районе.')}
        </p>
      ) : error ? (
        <Problem error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className={'stack' + (isFetching ? ' fading' : '')}>
          {s && (
            <div className="similar-box">
              <h3>
                {t('Похожие квартиры')}: {t(s.district)}
              </h3>
              <p className="muted small">
                {t('Фильтры расчёта')}: {t(s.district)}
                {s.rooms ? ', ' + roomLabel(s.rooms) : ''}
                {s.area_min != null || s.area_max != null
                  ? ', ' +
                    (s.area_min === s.area_max && s.area_min != null
                      ? fmt(s.area_min) + t(' м²')
                      : [
                          s.area_min != null && t('от ') + fmt(s.area_min),
                          s.area_max != null && t('до ') + fmt(s.area_max),
                        ]
                          .filter(Boolean)
                          .join(' ') + t(' м²'))
                  : ''}
                . {t('Бюджет в медиану не входит. Только архивные предложения.')}
              </p>
              <dl className="similar-facts">
                <div>
                  <dt>{t('Медиана похожих квартир')}</dt>
                  <dd>{s.price ? short(s.price) + ' ₸' : t('Недостаточно данных')}</dd>
                </div>
                <div>
                  <dt>{t('Медиана похожих, ₸/м²')}</dt>
                  <dd>{s.ppm ? fmt(s.ppm) : '—'}</dd>
                </div>
                <div>
                  <dt>{t('Похожих записей')}</dt>
                  <dd>{fmt(s.count)}</dd>
                </div>
                <div>
                  <dt>{t('Осталось в бюджете')}</dt>
                  <dd>
                    {fmt(s.within_budget)} {t('из')} {fmt(s.count)}
                  </dd>
                </div>
              </dl>
              <p className="muted small">
                {t('Медиана всего района')}: {s.district_median ? fmt(s.district_median) + ' ₸/м²' : '—'}.{' '}
                {t('Это разные показатели: медиана похожих учитывает комнаты и площадь.')}
              </p>
            </div>
          )}
          <p>
            <b>
              {t('Подходящих вариантов до')} {price(+applied.budget)}: {fmt(total)}
            </b>
          </p>
          {data.districts.length ? (
            <ul className="budget-list">
              {data.districts.map((r) => (
                <li key={r.district || 'none'} className="row between">
                  <span>
                    <b>{r.district ? t(r.district) : t('Район не определён')}</b>
                    <small>
                      {t('Архивных')}: {fmt(r.csv)} · {t('От продавцов')}: {fmt(r.seller)}
                    </small>
                  </span>
                  <span className="row">
                    <Link className="link" to={href('/map', filters(r.district))}>
                      <Map size={15} />
                      {t('На карте')}
                    </Link>
                    <Link className="btn outline" to={href('/catalog', filters(r.district))}>
                      {t('Смотреть')} {fmt(r.csv + r.seller)}
                      <ArrowUpRight size={15} />
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('В этом бюджете вариантов нет. Увеличьте бюджет или уменьшите площадь.')}</p>
          )}
        </div>
      )}
    </section>
  );
}

export default function Analytics() {
  return (
    <main className="wrap stack analytics">
      <div>
        <h1>
          <BarChart3 size={28} /> {t('Аналитика цен')}
        </h1>
        <p className="muted">
          {t('Цены предложений о продаже квартир в Алматы по районам. Это ориентир, а не оценка конкретной квартиры.')}
        </p>
      </div>
      <BudgetFinder />
      <Districts />
    </main>
  );
}
