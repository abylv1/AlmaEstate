import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, CameraOff, Database, Heart, MapPin, House, CheckCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { Item } from '../types';
import { useSession } from '../hooks/session';
import { api, price, fmt, errorOf } from '../services/api';
import { streets, draw } from '../services/streets';
import { CompareButton } from './Compare';

import { t } from '../i18n';
export function MapArt({ item, large = false }: { item: Item; large?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || item.lat == null || item.lon == null || item.outside) return;
    let active = true;
    streets()
      .then((index) => {
        if (active) {
          draw(node, index, item.lat!, item.lon!, large ? 4100 : 3100);
          setReady(true);
        }
      })
      .catch(() => setReady(false));
    return () => {
      active = false;
    };
  }, [item.lat, item.lon, item.outside, large]);
  return (
    <div className="map-art" aria-label={t('Фотографий нет')}>
      <canvas width={large ? 1320 : 800} height={large ? 740 : 420} ref={ref} />
      {ready ? (
        <>
          <div className="pin-ring">
            <div className="house-pin">
              <House size={18} strokeWidth={2.3} />
            </div>
          </div>
          <span className="credit">© OpenStreetMap</span>
        </>
      ) : (
        <CameraOff size={35} />
      )}
      {large && (
        <span className="photo-note">
          <CameraOff size={16} />

          {t('Фото не добавлены')}
        </span>
      )}
    </div>
  );
}
export function Like({ item, label = false }: { item: Item; label?: boolean }) {
  const { requireUser, refresh, notify } = useSession();
  const [saving, set] = useState(false);
  async function toggle() {
    if (!requireUser()) return;
    set(true);
    try {
      await api('/favorites/' + item.id, item.favorite ? 'DELETE' : 'PUT', {});
      refresh();
      notify(item.favorite ? t('Удалено из избранного') : t('Сохранено в избранном'));
    } catch (e) {
      notify(errorOf(e));
    } finally {
      set(false);
    }
  }
  const title = item.favorite ? t('Убрать из избранного') : t('В избранное');
  return (
    <button
      type="button"
      className={(label ? 'btn outline ' : 'icon like ') + (item.favorite ? 'liked' : '')}
      aria-label={title}
      aria-pressed={item.favorite}
      disabled={saving}
      onClick={toggle}
    >
      <Heart fill={item.favorite ? 'currentColor' : 'none'} size={19} />
      {label && title}
    </button>
  );
}
export function Source({ item }: { item: Item }) {
  return item.source === 'csv' ? (
    <span className="source" title={t('Актуальность продажи не подтверждена')}>
      <Database size={14} />

      {t('Архивное предложение')}
    </span>
  ) : (
    <span className="source verified">
      <CheckCheck size={16} />

      {t('От продавца')}
    </span>
  );
}
export const place = (p: Item) =>
  [p.district ? t(p.district) : t('Район не указан'), p.microdistrict && t(p.microdistrict)]
    .filter(Boolean)
    .join(' · ');
export function Card({ item: p }: { item: Item }) {
  const loc = useLocation();
  return (
    <article className="card">
      <div className="visual">
        {p.cover ? <img loading="lazy" src={p.cover} alt={t(p.title)} /> : <MapArt item={p} />}
        <Source item={p} />
        <div className="card-actions">
          <CompareButton id={p.id} />
          <Like item={p} />
        </div>
      </div>
      <div className="card-copy">
        <div className="between row">
          <h3>{price(p.price)}</h3>
          <span className="muted">
            {fmt(Math.round(p.price / p.area))} {t('₸/м²')}
          </span>
        </div>
        <div className="traits">
          <span>
            {p.rooms}
            {t('-комн.')}
          </span>
          <span>
            {fmt(p.area)} {t('м²')}
          </span>
          <span>
            {p.floor ?? '–'}/{p.floors ?? '–'} {t('этаж')}
            {p.inconsistent ? '*' : ''}
          </span>
          <span>{p.year ? p.year + t(' г.') : t('Год не указан')}</span>
        </div>
        <div className="place">
          <MapPin size={16} />
          <span>{place(p)}</span>
        </div>
        <Link
          className="details"
          aria-label={t('Подробнее · ') + p.title}
          to={'/property/' + p.id}
          state={{ from: loc.pathname + loc.search }}
        >
          {t('Подробнее')}
          <ArrowUpRight size={17} />
        </Link>
      </div>
    </article>
  );
}
export const Grid = ({ items }: { items: Item[] }) => (
  <div className="grid">
    {items.map((p) => (
      <Card key={p.id} item={p} />
    ))}
  </div>
);
