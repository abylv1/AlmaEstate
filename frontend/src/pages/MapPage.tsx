import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { List, LocateFixed, ArrowUpRight, SlidersHorizontal, X, ChevronsUpDown } from 'lucide-react';
import L from 'leaflet';
import Supercluster from 'supercluster';
import { useMap, center, locationIcon } from '../components/Geo';
import { Fields, changed } from '../components/Filters';
import { Problem } from '../components/UI';
import { CompareButton } from '../components/Compare';
import { api, clean, fmt, href, price, short, useGet } from '../services/api';
import { useSession } from '../hooks/session';
import type { MarkerRow, Point, Filters, Page, Item } from '../types';
import { bands, bandOf, perMeter } from '../services/bands';

import { t } from '../i18n';
type Sums = { cost: number; size: number };
const sums = (r: MarkerRow): Sums => (r[3] > 0 && r[5] > 0 ? { cost: r[3], size: r[5] } : { cost: 0, size: 0 });
function Legend() {
  const [open, show] = useState(true);
  return (
    <div className={'map-legend' + (open ? '' : ' closed')}>
      <button type="button" className="legend-head" aria-expanded={open} onClick={() => show(!open)}>
        {t('Цена за м², ₸')}
        <ChevronsUpDown size={14} />
      </button>
      {open && (
        <>
          <ul>
            {bands.map((b) => (
              <li key={b.id}>
                <i className={'dot band-' + b.id} />
                {b.label}
              </li>
            ))}
            <li>
              <i className="dot band-0" />

              {t('Площадь не указана')}
            </li>
          </ul>
          <p>
            {t('Кружок с числом — несколько квартир рядом, цвет показывает их среднюю цену за м².')}{' '}
            {t('Это среднее группы точек, а не медиана района.')}
          </p>
        </>
      )}
    </div>
  );
}
function SourceSplit({ rows }: { rows: MarkerRow[] }) {
  const sellers = rows.filter((r) => r[6] === 1).length;
  return (
    <small className="muted">
      {t('Архивных')}: {fmt(rows.length - sellers)} · {t('От продавцов')}: {fmt(sellers)}
    </small>
  );
}
function fit(map: L.Map, rows: MarkerRow[], all = false) {
  const local = all ? rows : rows.filter((r) => r[1] > 43.05 && r[1] < 43.5 && r[2] > 76.65 && r[2] < 77.2);
  const points = (local.length ? local : rows).map((r) => [r[1], r[2]] as Point);
  if (points.length) map.fitBounds(points, { padding: [32, 32], maxZoom: 16, animate: true });
  else map.setView(center, 12);
}
export default function MapPage() {
  const [params, setParams] = useSearchParams(),
    { user } = useSession();
  const { node, map } = useMap();
  const [open, toggle] = useState(false);
  const [picked, select] = useState<MarkerRow[]>([]);
  const focus = Number(params.get('focus'));
  const active = useMemo(() => clean({ ...Object.fromEntries(params), page: '', size: '', focus: '' }), [params]);
  const [f, set] = useState<Filters>(active);
  const { data, error, isFetching } = useGet<MarkerRow[]>(href('/markers', active));
  // The list and the map share one selection; records without coordinates exist only in the list.
  const { data: listed } = useGet<Page<Item>>(href('/properties', { ...active, size: '1', sort: '' }));
  const hidden = listed && data ? listed.total - data.length : 0;
  const previous = useRef('');
  useEffect(() => {
    const id = setTimeout(() => {
      if (JSON.stringify(f) !== JSON.stringify(active)) {
        setParams(f, { replace: true });
        if (user) void api('/history', 'POST', f).catch(() => {});
      }
    }, 360);
    return () => clearTimeout(id);
  }, [f, active]);
  const index = useMemo(() => {
    if (!data) return;
    // Clusters keep the summed price and area of priced flats, so their colour shows the average price per m².
    return new Supercluster<Sums & { row: MarkerRow }, Sums>({
      radius: 133,
      maxZoom: 19,
      minPoints: 2,
      map: (p) => ({ cost: p.cost, size: p.size }),
      reduce: (a, b) => {
        a.cost += b.cost;
        a.size += b.size;
      },
    }).load(
      data.map((row) => ({
        type: 'Feature',
        properties: { row, ...sums(row) },
        geometry: { type: 'Point', coordinates: [row[2], row[1]] },
      })),
    );
  }, [data]);
  useEffect(() => {
    select([]);
    if (!map || !data || !index) return;
    const layer = L.layerGroup().addTo(map);
    const chosen = data.find((r) => r[0] === focus);
    const key = params.toString();
    if (chosen) {
      map.setView([chosen[1], chosen[2]], 17);
      select([chosen]);
    } else if (previous.current !== key || !key) {
      fit(map, data);
    }
    previous.current = key;
    function paint() {
      if (!map || !index) return;
      const b = map.getBounds().pad(0.1),
        z = map.getZoom();
      const hits = index.getClusters([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], Math.round(z));
      layer.clearLayers();
      for (const obj of hits) {
        const [x, y] = obj.geometry.coordinates,
          p = obj.properties,
          pt: Point = [y, x];
        const multi = 'cluster' in p;
        const label = multi ? fmt(p.point_count) : short(p.row[3]);
        const size = multi ? (p.point_count > 99 ? 46 : 36) : 80;
        const ppm = multi ? perMeter(p.cost, p.size) : perMeter(p.row[3], p.row[5]);
        const band = 'band-' + bandOf(ppm);
        const marker = L.marker(pt, {
          title:
            (multi ? t('Объектов · ') + label : price(p.row[3])) +
            (ppm ? (multi ? t(' · в среднем ') : ' · ') + fmt(Math.round(ppm)) + t(' ₸/м²') : ''),
          icon: L.divIcon({
            className: (multi ? 'bundle ' : 'price-marker ') + band,
            html: label,
            iconSize: [size, multi ? size : 30],
          }),
        });
        marker.on('click', () => {
          if (!multi) {
            select([p.row]);
            return;
          }
          const expand = index.getClusterExpansionZoom(p.cluster_id);
          if (expand > 19 || z >= 19) {
            const group = index.getLeaves(p.cluster_id, Infinity).map((a) => a.properties.row);
            select(group);
            if (z < 17) map.flyTo(pt, 17, { duration: 0.45 });
          } else {
            select([]);
            map.flyTo(pt, expand, { duration: 0.42 });
          }
        });
        layer.addLayer(marker);
      }
      if (chosen)
        layer.addLayer(
          L.marker([chosen[1], chosen[2]], { icon: locationIcon, zIndexOffset: 1000 }).on('click', () =>
            select([chosen]),
          ),
        );
    }
    const clear = () => select([]);
    map.on('moveend', paint);
    map.on('click', clear);
    paint();
    return () => {
      map.off('moveend', paint);
      map.off('click', clear);
      map.removeLayer(layer);
    };
  }, [map, data, index, focus]);
  return (
    <main className="map-page">
      <aside className={open ? 'panel open' : 'panel'}>
        <div className="row between">
          <h2>{t('Фильтры')}</h2>
          <button className="link" onClick={() => set({})}>
            {t('Сбросить')}
          </button>
          <button className="icon mob" onClick={() => toggle(false)} aria-label={t('Закрыть')}>
            <X />
          </button>
        </div>
        <label>
          {t('Поиск')}
          <input
            placeholder={t('Район, адрес или номер')}
            value={f.q || ''}
            onChange={(e) => set(changed(f, 'q', e.target.value))}
          />
        </label>
        <Fields value={f} change={(k, v) => set(changed(f, k, v))} />
        <div className="map-result">
          {error ? (
            <Problem error={error} />
          ) : (
            <div>
              <b>{isFetching ? t('Ищем…') : fmt(data?.length || 0) + t(' на карте')}</b>
              {!isFetching && data && data.length > 0 && <SourceSplit rows={data} />}
              {!isFetching && hidden > 0 && (
                <small className="muted">
                  {t('Без координат, только в списке')}: {fmt(hidden)}
                </small>
              )}
            </div>
          )}
          <Link className="btn" to={href('/catalog', f)}>
            <List size={17} />
            {t('К списку квартир')}
          </Link>
          <button className="btn mob outline" onClick={() => toggle(false)}>
            {t('Посмотреть на карте')}
          </button>
        </div>
      </aside>
      <div className="map-stage">
        <div ref={node} className="full-map" aria-label={t('Карта квартир Алматы')} />
        <div className="map-tools">
          <button className="btn mob" onClick={() => toggle(true)}>
            <SlidersHorizontal size={16} />
            {t('Фильтры')} {data ? fmt(data.length) : ''}
          </button>
          <Link className="btn mob outline" to={href('/catalog', f)}>
            <List size={16} />

            {t('Список')}
          </Link>
          <button
            title={t('Центрировать на Алматы')}
            aria-label={t('Центрировать на Алматы')}
            className="icon"
            onClick={() => map?.flyTo(center, 12)}
          >
            <LocateFixed />
          </button>
          <button
            title={t('Показать все точки')}
            aria-label={t('Показать все точки')}
            className="icon"
            onClick={() => map && data && fit(map, data, true)}
          >
            <ChevronsUpDown />
          </button>
        </div>
        <Legend />
        {!open && (error || data?.length === 0) && (
          <div className="map-none">{error ? <Problem error={error} /> : t('По заданным условиям квартир нет')}</div>
        )}
        {picked.length > 0 && (
          <div className="preview">
            <div className="row between">
              <b>{picked.length === 1 ? t('Квартира') : t('Объектов в этой точке · ') + picked.length}</b>
              <button aria-label={t('Закрыть')} className="icon" onClick={() => select([])}>
                <X size={17} />
              </button>
            </div>
            {picked.map((r) => (
              <div className="map-item" key={r[0]}>
                <Link to={'/property/' + r[0]} state={{ from: '/map?' + params.toString() }} className="map-link">
                  <div>
                    <strong>{price(r[3])}</strong>
                    <p>
                      {r[4]}
                      {t('-комн. ·')} {r[5]} {t('м² · №')} {r[0]}
                    </p>
                    {perMeter(r[3], r[5]) > 0 && (
                      <p className="ppm">
                        <i className={'dot band-' + bandOf(perMeter(r[3], r[5]))} />
                        {fmt(Math.round(perMeter(r[3], r[5])))} {t('₸/м²')}
                      </p>
                    )}
                  </div>
                  <ArrowUpRight />
                </Link>
                <CompareButton id={r[0]} />
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
