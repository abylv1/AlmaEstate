import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, Search, SlidersHorizontal, X, RotateCcw } from 'lucide-react';
import type { Filters } from '../types';
import { clean, useOptions, short, price } from '../services/api';
import { Modal, Problem } from './UI';
export const labels: Filters = {
  q: 'Поиск',
  district: 'Район',
  microdistrict: 'Микрорайон',
  rooms: 'Комнат',
  price_min: 'Цена от',
  price_max: 'Цена до',
  area_min: 'Площадь от',
  area_max: 'Площадь до',
  floor: 'Этаж',
  floors: 'Этажность дома',
  year: 'Год постройки',
  building: 'Тип дома',
  renovation: 'Ремонт',
  source: 'Источник',
  sort: 'Порядок',
  seller_id: 'Продавец',
};
export const display = (k: string, v: string) =>
  v === '__unknown'
    ? 'Не указан'
    : k.startsWith('price_')
      ? price(+v)
      : k.startsWith('area_')
        ? v + ' м²'
        : k === 'source'
          ? v === 'csv'
            ? 'Из базы CSV'
            : 'От продавца'
          : v;
type Props = { filters: Filters; apply: (next: Filters) => void };
type FieldsProps = { value: Filters; change: (k: string, v: string) => void };
const numberKeys = ['price_min', 'price_max', 'area_min', 'area_max', 'year', 'floor', 'floors'];
function roomValues(available: number[] = [], selected = '') {
  return [...new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...available, Number(selected)])]
    .filter((n) => n >= 1 && n <= 100)
    .sort((a, b) => a - b);
}
export function Fields({ value: f, change }: FieldsProps) {
  const { data: o, error } = useOptions();
  const sub = [
    ...new Set(
      o?.microdistricts.filter(([d]) => !f.district || (d || '__unknown') === f.district).map(([, m]) => m),
    ),
  ];
  function select(k: string, list: string[], unknown = false) {
    return (
      <label>
        {labels[k]}
        <select value={f[k] || ''} onChange={(e) => change(k, e.target.value)}>
          <option value="">Любой</option>
          {list.map((v) => (
            <option key={v}>{v}</option>
          ))}
          {unknown && <option value="__unknown">Не указан</option>}
        </select>
      </label>
    );
  }
  return (
    <div className="fields">
      {error && <Problem error={error} />}
      {select('district', o?.districts || [], true)}
      {select('microdistrict', sub, true)}
      {numberKeys.map((k) => (
        <label key={k}>
          {labels[k]}
          {k.startsWith('price') ? ', ₸' : k.startsWith('area') ? ', м²' : ''}
          <input
            value={f[k] || ''}
            placeholder={k === 'year' ? 'Например, 2020' : 'Любое'}
            type="number"
            step={k.startsWith('area') ? 'any' : 1}
            min={k === 'year' ? 1800 : k === 'floor' || k === 'floors' ? 1 : 0}
            onChange={(e) => change(k, e.target.value)}
          />
        </label>
      ))}
      {select('rooms', roomValues(o?.available_rooms, f.rooms).map(String))}
      {select('building', o?.buildings || [])}
      {select('renovation', o?.renovations || [])}
      <label>
        Источник
        <select value={f.source || ''} onChange={(e) => change('source', e.target.value)}>
          <option value="">Все объекты</option>
          <option value="seller">От продавца</option>
          <option value="csv">Из базы CSV</option>
        </select>
      </label>
    </div>
  );
}
export function changed(f: Filters, key: string, value: string) {
  return clean({ ...f, [key]: value, ...(key === 'district' ? { microdistrict: '' } : {}), page: '' });
}
export function Chips({ filters, apply }: Props) {
  const keys = Object.keys(filters).filter((k) => labels[k] && k !== 'sort' && filters[k]);
  if (!keys.length) return null;
  return (
    <div className="chips row">
      {keys.map((k) => (
        <button key={k} onClick={() => apply(changed(filters, k, ''))}>
          {labels[k]} · {display(k, filters[k])}
          <X size={14} />
        </button>
      ))}
      <button className="clear" onClick={() => apply({})}>
        <RotateCcw size={14} />
        Сбросить
      </button>
    </div>
  );
}
export function SearchBar({ filters, apply }: Props) {
  const [f, set] = useState(filters),
    [more, show] = useState(false),
    [money, toggle] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { data: o } = useOptions();
  useEffect(() => {
    set(filters);
  }, [filters]);
  useEffect(() => {
    function close(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) toggle(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const change = (key: string, value: string) => set((prev) => changed(prev, key, value));
  const submit = () => {
    apply(clean({ ...f, page: '' }));
    show(false);
    toggle(false);
  };
  const range = [f.price_min && 'от ' + short(+f.price_min), f.price_max && 'до ' + short(+f.price_max)]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <form
        className="searchbar"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="search-text">
          <MapPin size={21} />
          <input
            list="areas"
            aria-label="Поиск квартир"
            placeholder="Район, микрорайон или адрес"
            maxLength={120}
            value={f.q || ''}
            onChange={(e) => change('q', e.target.value)}
          />
        </label>
        <datalist id="areas">
          {o?.districts.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
        <div className="room-select">
          <select
            aria-label="Количество комнат"
            value={f.rooms || ''}
            onChange={(e) => change('rooms', e.target.value)}
          >
            <option value="">Комнаты</option>
            {roomValues(o?.available_rooms, f.rooms).map((n) => (
              <option value={n} key={n}>
                {n}-комнатная
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </div>
        <div className="money" ref={box}>
          <button type="button" className="price-btn" aria-expanded={money} onClick={() => toggle(!money)}>
            <span>{range || 'Цена, ₸'}</span>
            <ChevronDown size={16} />
          </button>
          {money && (
            <div className="flyout stack">
              {['price_min', 'price_max'].map((k) => (
                <label key={k}>
                  {labels[k]}, ₸
                  <input
                    type="number"
                    min="0"
                    value={f[k] || ''}
                    placeholder={k === 'price_min' ? 'От' : 'До'}
                    onChange={(e) => change(k, e.target.value)}
                  />
                </label>
              ))}
              <button className="btn" type="button" onClick={() => toggle(false)}>
                Готово
              </button>
            </div>
          )}
        </div>
        <button type="button" className="filter-open btn" onClick={() => show(true)}>
          <SlidersHorizontal size={19} />
          Фильтры
        </button>
        <button type="submit" className="btn primary">
          <Search size={19} />
          Найти
        </button>
      </form>
      {more && (
        <Modal
          title="Все фильтры"
          wide
          close={() => {
            set(filters);
            show(false);
          }}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Fields value={f} change={change} />
            <div className="row between sticky-bottom">
              <button className="link" type="button" onClick={() => set({})}>
                <RotateCcw size={15} />
                Сбросить
              </button>
              <button className="btn">Применить фильтры</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
