import { useState } from 'react';
import { Info, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { fmt, when } from '../services/api';
import { Modal } from './UI';
import type { Market, SourceInfo } from '../types';
import { t, numberLocale } from '../i18n';

export const pct = (n: number) =>
  Math.abs(n).toLocaleString(numberLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Raw archive codes such as "Код 6" have no confirmed dictionary: never show them to people. */
export const known = (v: string | null | undefined) => (v && !/^Код \d+$/.test(v) ? v : null);

/** The comparison in words, so it reads without colour. */
export function verdict(m: Market) {
  if (m.status === 'insufficient' || m.deviation == null) return t('Недостаточно данных');
  if (m.status === 'level') return t('На уровне медианы');
  return (m.status === 'below' ? t('На {n} % ниже медианы района') : t('На {n} % выше медианы района')).replace(
    '{n}',
    pct(m.deviation),
  );
}
export function why(m: Market) {
  return m.reason === 'unknown_district'
    ? t('Район не определён по координатам.')
    : m.reason === 'invalid_record'
      ? t('Цена или площадь записи выглядят некорректно.')
      : m.reason === 'small_sample'
        ? t('В районе меньше {n} подходящих записей.').replace('{n}', String(m.min_sample))
        : '';
}
export function SourceLine({ s }: { s: SourceInfo }) {
  return (
    <>
      {t('Источник: архив предложений о продаже (CSV).')}{' '}
      {s.exported ? t('Дата выгрузки') + ': ' + when(s.exported) : t('Дата выгрузки неизвестна')}
      {s.imported ? '. ' + t('Загружено в базу') + ': ' + when(s.imported) : '.'}
    </>
  );
}
export function Method() {
  return (
    <div className="stack method">
      <p>
        {t(
          'Цена за м² каждой записи = цена в тенге / общая площадь. Медиана района — середина ряда этих значений по всем корректным архивным предложениям о продаже квартир в районе. Она не зависит от страницы каталога, видимой части карты и вашего бюджета.',
        )}
      </p>
      <p>
        {t(
          'Отклонение = (цена за м² квартиры / медиана района − 1) × 100 %, округляется в конце до десятых. Если район неизвестен или в районе меньше 5 корректных записей, мы пишем «Недостаточно данных».',
        )}
      </p>
      <p>
        {t(
          'Исключаются записи с площадью меньше 10 или больше 1 000 м² и с ценой за м² меньше 50 000 или больше 10 000 000 ₸. Объявление продавца сравнивается с архивом своего района.',
        )}
      </p>
      <p>
        {t(
          'Сравниваются цены предложений, а не сделок. Более низкая цена сама по себе не доказывает, что покупка выгодна: важны состояние, документы и дом.',
        )}
      </p>
      <p className="muted">
        {t('На карте цвет группы точек показывает среднюю цену за м² этих точек. Это не медиана района.')}
      </p>
    </div>
  );
}
export function MethodLink() {
  const [open, show] = useState(false);
  return (
    <>
      <button type="button" className="link method-link" onClick={() => show(true)}>
        <Info size={15} />
        {t('Как мы считаем?')}
      </button>
      {open && (
        <Modal title={t('Как мы считаем?')} close={() => show(false)}>
          <Method />
        </Modal>
      )}
    </>
  );
}
/** "Цена на фоне района" (US-04). */
export function MarketBox({ m }: { m: Market }) {
  const Icon = m.status === 'below' ? TrendingDown : m.status === 'above' ? TrendingUp : Minus;
  return (
    <section className="market-box" aria-label={t('Цена на фоне района')}>
      <h3>{t('Цена на фоне района')}</h3>
      <p className={'verdict ' + m.status}>
        <Icon size={18} />
        {verdict(m)}
      </p>
      {m.status === 'insufficient' && <p className="muted small">{why(m)}</p>}
      <dl>
        <div>
          <dt>{t('Цена за м²')}</dt>
          <dd>{m.ppm ? fmt(m.ppm) + ' ₸' : t('Нет данных')}</dd>
        </div>
        <div>
          <dt>{t('Медиана района')}</dt>
          <dd>{m.median ? fmt(m.median) + ' ₸/м²' : '—'}</dd>
        </div>
        <div>
          <dt>{t('Записей в районе')}</dt>
          <dd>{m.district ? fmt(m.count) : '—'}</dd>
        </div>
      </dl>
      <p className="muted small">
        {m.district ? t(m.district) + '. ' : ''}
        {m.own_source === 'seller' ? t('Объявление продавца сравнивается с архивом района.') + ' ' : ''}
        <SourceLine s={m.source} />
      </p>
      <MethodLink />
    </section>
  );
}
