import { School, Baby, ShoppingCart, Trees, Store, Drama, Landmark } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, fmt } from '../services/api';
import type { Nearby, NearbyKind } from '../types';
import { t, lang } from '../i18n';

export const kinds: [NearbyKind, string, typeof School][] = [
  ['school', t('Школы'), School],
  ['kindergarten', t('Детсады'), Baby],
  ['shop', t('Магазины'), ShoppingCart],
  ['park', t('Парки'), Trees],
  ['mall', t('ТРЦ'), Store],
  ['theatre', t('Театры'), Drama],
  ['museum', t('Музеи'), Landmark],
];
export const metres = (n: number) => fmt(n) + t(' м');

/** "Рядом в радиусе 1 км": loaded only for the opened flat, cached on the server. */
export function NearbyBlock({ id }: { id: number }) {
  const url = `/properties/${id}/nearby`;
  const { data, error, isLoading } = useQuery<Nearby>({
    queryKey: [url],
    queryFn: ({ signal }) => api<Nearby>(url, 'GET', undefined, signal),
    staleTime: 3600_000,
    retry: 1,
  });
  return (
    <section className="nearby">
      <h2>{t('Рядом в радиусе 1 км')}</h2>
      {isLoading ? (
        <p className="muted">{t('Загружаем данные OpenStreetMap…')}</p>
      ) : error || !data ? (
        <p className="muted">
          {t(
            'Данные об инфраструктуре сейчас недоступны. Мы берём их из OpenStreetMap и не показываем выдуманных объектов.',
          )}
        </p>
      ) : (
        <>
          <ul className="nearby-list">
            {kinds.map(([k, label, Icon]) => {
              const g = data.groups[k];
              return (
                <li key={k} className={g.count ? '' : 'none'}>
                  <Icon size={18} />
                  <div>
                    <b>
                      {label} · {g.count}
                    </b>
                    <small>
                      {g.count
                        ? g.nearest
                            .map((n) => {
                              const name = n.names ? n.names[lang] : null;
                              return (name ? name + ', ' : '') + metres(n.distance);
                            })
                            .join(' · ')
                        : t('В радиусе 1 км не найдено')}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>
          <small className="muted">
            {t('Расстояние по прямой. Данные © участники OpenStreetMap (ODbL); в базе OSM может быть не всё.')}
            {data.stale ? ' ' + t('Показаны сохранённые данные.') : ''}
          </small>
        </>
      )}
    </section>
  );
}
