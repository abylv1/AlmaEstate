import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, Printer, Trash2, X, ArrowUpRight, Scale, Map } from 'lucide-react';
import { api, fmt, price, useGet, when } from '../services/api';
import { clear, remove, useCompare, LIMIT } from '../services/compare';
import { Empty, Loading, Problem } from '../components/UI';
import { MethodLink, SourceLine, verdict } from '../components/Market';
import { kinds } from '../components/Nearby';
import { Source, place } from '../components/Cards';
import type { CompareItem, CompareResult, Nearby } from '../types';
import { t } from '../i18n';

type Row = { label: string; value: (p: CompareItem, near?: Nearby | null) => string; best?: boolean };

const infra = (n?: Nearby | null) =>
  n
    ? kinds
        .filter(([k]) => n.groups[k]?.count)
        .map(([k, label]) => `${label}: ${n.groups[k].count}`)
        .join(', ') || t('В радиусе 1 км не найдено')
    : t('Нет данных');

const rows: Row[] = [
  { label: t('Цена, ₸'), value: (p) => price(p.price) },
  { label: t('Цена за м², ₸'), value: (p) => (p.market.ppm ? fmt(p.market.ppm) : t('Нет данных')), best: true },
  {
    label: t('Отклонение от медианы своего района'),
    value: (p) => verdict(p.market) + (p.market.median ? ` (${t('медиана')} ${fmt(p.market.median)} ₸/м²)` : ''),
  },
  { label: t('Район'), value: (p) => (p.district ? t(p.district) : t('Нет данных')) },
  { label: t('Микрорайон'), value: (p) => (p.microdistrict ? t(p.microdistrict) : t('Нет данных')) },
  { label: t('Площадь, м²'), value: (p) => fmt(p.area) },
  { label: t('Комнаты'), value: (p) => String(p.rooms) },
  { label: t('Этаж'), value: (p) => (p.floor ? String(p.floor) : t('Нет данных')) },
  { label: t('Этажность дома'), value: (p) => (p.floors ? String(p.floors) : t('Нет данных')) },
  { label: t('Год постройки'), value: (p) => (p.year ? String(p.year) : t('Нет данных')) },
  { label: t('Инфраструктура в радиусе 1 км'), value: (p, n) => infra(n ?? p.nearby) },
  { label: t('Источник'), value: (p) => (p.source === 'csv' ? t('Архивное предложение') : t('От продавца')) },
];

function exportCsv(items: CompareItem[], near: (Nearby | null | undefined)[], data: CompareResult) {
  const q = (v: string) => '"' + v.replace(/"/g, '""') + '"';
  const s = data.source;
  const lines = [
    [t('Сравнение квартир AlmaEstate')],
    [t('Дата выгрузки'), s.exported ? when(s.exported) : t('Дата выгрузки неизвестна')],
    [t('Загружено в базу'), s.imported ? when(s.imported) : t('Нет данных')],
    [t('Источник цен'), t('Архив предложений о продаже квартир в Алматы (CSV)')],
    [t('Параметры сравнения'), t('медиана ₸/м² по корректным архивным предложениям района; не меньше 5 записей')],
    [t('Инфраструктура'), t('© участники OpenStreetMap (ODbL), расстояние по прямой')],
    [],
    [t('Параметр'), ...items.map((p) => '№ ' + p.id)],
    ...rows.map((r) => [r.label, ...items.map((p, i) => r.value(p, near[i]))]),
    [t('Ссылка'), ...items.map((p) => location.origin + '/property/' + p.id)],
  ];
  const text = '\ufeff' + lines.map((l) => l.map((c) => q(String(c))).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = 'almaestate-compare.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Compare() {
  const ids = useCompare();
  const { data, error, isLoading } = useGet<CompareResult>('/compare?ids=' + ids.join(','), ids.length > 0, 0);
  const items = data?.items.filter((p) => ids.includes(p.id)) || [];
  // Infrastructure is asked only for the compared flats, never for the whole catalogue.
  const near = useQueries({
    queries: items.map((p) => ({
      queryKey: [`/properties/${p.id}/nearby`],
      queryFn: () => api<Nearby>(`/properties/${p.id}/nearby`),
      enabled: !p.nearby && p.lat != null,
      staleTime: 3600_000,
      retry: 1,
    })),
  }).map((r, i) => items[i]?.nearby ?? r.data);
  const values = items.map((p) => p.market.ppm || Infinity);
  const min = Math.min(...values);
  if (!ids.length)
    return (
      <main className="wrap">
        <Empty title={t('Сравнение пока пустое')}>
          <p>{t('Нажмите «Сравнить» у двух или трёх квартир в каталоге, на карте или в карточке объекта.')}</p>
          <div className="row">
            <Link className="btn" to="/catalog">
              {t('В каталог')}
            </Link>
            <Link className="btn outline" to="/map">
              <Map size={16} />
              {t('Карта цен')}
            </Link>
          </div>
        </Empty>
      </main>
    );
  return (
    <main className="wrap stack compare-page">
      <div className="row between compare-head">
        <div>
          <h1>
            <Scale size={26} /> {t('Сравнение квартир')}{' '}
            <span className="count">
              {ids.length}/{LIMIT}
            </span>
          </h1>
          <p className="muted">{t('Сохраняется в этом браузере: только номера объектов.')}</p>
        </div>
        <div className="row no-print">
          <button className="btn outline" disabled={!items.length} onClick={() => data && exportCsv(items, near, data)}>
            <Download size={16} />
            {t('Скачать CSV')}
          </button>
          <button className="btn outline" disabled={!items.length} onClick={() => print()}>
            <Printer size={16} />
            {t('Печать / PDF')}
          </button>
          <button className="btn outline danger-text" onClick={clear}>
            <Trash2 size={16} />
            {t('Очистить')}
          </button>
        </div>
      </div>
      {isLoading ? (
        <Loading />
      ) : error ? (
        <Problem error={error} />
      ) : (
        data && (
          <>
            {data.missing.filter((i) => ids.includes(i)).length > 0 && (
              <div className="warning row between">
                <span>
                  {t('Больше недоступны')}: {data.missing.map((i) => '№ ' + i).join(', ')}
                </span>
                <button className="link" onClick={() => data.missing.forEach(remove)}>
                  {t('Убрать из сравнения')}
                </button>
              </div>
            )}
            {items.length === 1 && <p className="muted">{t('Добавьте ещё одну квартиру, чтобы сравнить.')}</p>}
            <div className="compare-scroll">
              <table className="compare-table">
                <thead>
                  <tr>
                    <th scope="col">{t('Параметр')}</th>
                    {items.map((p) => (
                      <th scope="col" key={p.id}>
                        <div className="compare-item">
                          <Source item={p} />
                          <Link to={'/property/' + p.id} state={{ from: '/compare' }}>
                            {t(p.title)} <ArrowUpRight size={15} />
                          </Link>
                          <small className="muted">
                            № {p.id} · {place(p)}
                          </small>
                          <button
                            className="icon no-print"
                            aria-label={t('Убрать из сравнения')}
                            title={t('Убрать из сравнения')}
                            onClick={() => remove(p.id)}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      {items.map((p, i) => {
                        const best = r.best && items.length > 1 && p.market.ppm === min && min !== Infinity;
                        return (
                          <td key={p.id} className={best ? 'best' : ''}>
                            {r.value(p, near[i])}
                            {best && <span className="best-tag">{t('Минимальная цена за м²')}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">
              <SourceLine s={data.source} /> {t('Инфраструктура: © участники OpenStreetMap (ODbL).')}
            </p>
            <MethodLink />
          </>
        )
      )}
    </main>
  );
}
