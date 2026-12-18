import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, Search, SlidersHorizontal, X, RotateCcw } from 'lucide-react';
import type { Filters } from '../types';
import { clean, useOptions, short, price } from '../services/api';
import type { Options } from '../types';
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
    ...new Set(o?.microdistricts.filter(([d]) => !f.district || (d || '__unknown') === f.district).map(([, m]) => m)),
  ];
  function pickMicro(m: string) {
    const d = !f.district && o?.microdistricts.find(([, x]) => x === m)?.[0];
    if (d) change('district', d);
    change('microdistrict', m);
  }
  function select(k: string, list: string[], unknown = false) {
    return (
      <label>
        {labels[k]}
        <select
          value={f[k] || ''}
          onChange={(e) => (k === 'microdistrict' ? pickMicro(e.target.value) : change(k, e.target.value))}
        >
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
  return clean({
    ...f,
    [key]: value,
    ...(key === 'district' ? { microdistrict: '' } : {}),
    page: '',
  });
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
        <AreaSearch
          value={f}
          options={o}
          type={(text) => change('q', text)}
          pick={(district, microdistrict) => {
            const next = clean({
              ...f,
              district,
              microdistrict,
              q: '',
              page: '',
            });
            set(next);
            apply(next);
          }}
          submit={submit}
        />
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

type Area = { district: string; microdistrict: string };
type AreaProps = {
  value: Filters;
  options?: Options;
  type: (text: string) => void;
  pick: (district: string, microdistrict: string) => void;
  submit: () => void;
};
const norm = (v: string) => v.toLocaleLowerCase('ru').replace(/ё/g, 'е');
// Search field: pick a district, then either the whole district or one of its microdistricts.
// Typing filters both lists at once ("Район" and "Район, микрорайон").
type Row = Area & { kind: 'district' | 'whole' | 'micro' | 'back' | 'match' };
function AreaSearch({ value: f, options: o, type, pick, submit }: AreaProps) {
  const [open, show] = useState(false),
    [active, point] = useState(-1),
    [step, enter] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function close(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) show(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const text = norm((f.q || '').trim());
  const inside = (d: string) => (o?.microdistricts || []).filter(([x]) => x === d).map(([, m]) => m);
  const rows: Row[] = [];
  if (text) {
    for (const d of o?.districts || []) {
      const all = norm(d).includes(text);
      if (all) rows.push({ kind: 'match', district: d, microdistrict: '' });
      for (const m of inside(d))
        if (all || norm(m).includes(text)) rows.push({ kind: 'match', district: d, microdistrict: m });
    }
  } else if (step) {
    rows.push({ kind: 'back', district: '', microdistrict: '' });
    rows.push({ kind: 'whole', district: step, microdistrict: '' });
    for (const m of inside(step)) rows.push({ kind: 'micro', district: step, microdistrict: m });
  } else {
    for (const d of o?.districts || []) rows.push({ kind: 'district', district: d, microdistrict: '' });
  }
  const chosen =
    f.district && f.district !== '__unknown' ? [f.district, f.microdistrict].filter(Boolean).join(', ') : '';
  function openMenu() {
    enter(f.district && f.district !== '__unknown' ? f.district : '');
    point(-1);
    show(true);
  }
  function choose(r: Row) {
    point(-1);
    if (r.kind === 'back') return enter('');
    if (r.kind === 'district') return enter(r.district);
    pick(r.district, r.microdistrict);
    show(false);
  }
  function label(r: Row) {
    if (r.kind === 'back') return <span className="area-back">← Все районы</span>;
    if (r.kind === 'district')
      return (
        <>
          <span>{r.district}</span>
          <small>{inside(r.district).length} мкр. ›</small>
        </>
      );
    if (r.kind === 'whole') return <b>Весь {r.district}</b>;
    if (r.kind === 'micro') return <span>{r.microdistrict}</span>;
    return r.microdistrict ? (
      <span>
        <small>{r.district}, </small>
        {r.microdistrict}
      </span>
    ) : (
      <b>{r.district}</b>
    );
  }
  return (
    <div className="area-search" ref={box}>
      <label className="search-text">
        <MapPin size={21} />
        <input
          aria-label="Поиск квартир"
          role="combobox"
          aria-expanded={open}
          aria-controls="area-list"
          autoComplete="off"
          className={chosen && !f.q ? 'picked' : ''}
          placeholder={(!f.q && chosen) || 'Район, микрорайон или адрес'}
          maxLength={120}
          value={f.q || ''}
          onFocus={openMenu}
          onClick={() => !open && openMenu()}
          onChange={(e) => {
            type(e.target.value);
            show(true);
            point(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              show(true);
              const by = e.key === 'ArrowDown' ? 1 : -1;
              point((i) => Math.max(-1, Math.min(rows.length - 1, i + by)));
            } else if (e.key === 'Enter' && open && active >= 0 && rows[active]) {
              e.preventDefault();
              choose(rows[active]);
            } else if (e.key === 'Escape') show(false);
          }}
        />
        {chosen && (
          <button type="button" className="area-clear" aria-label="Убрать район" onClick={() => pick('', '')}>
            <X size={16} />
          </button>
        )}
      </label>
      {open && rows.length > 0 && (
        <ul className="area-menu" id="area-list" role="listbox">
          {step && !text && <li className="area-title">{step}</li>}
          {rows.map((r, i) => {
            const on =
              r.kind !== 'district' &&
              r.kind !== 'back' &&
              f.district === r.district &&
              (f.microdistrict || '') === r.microdistrict;
            return (
              <li
                key={r.kind + '|' + r.district + '|' + r.microdistrict}
                role="option"
                aria-selected={on}
                className={r.kind + (i === active ? ' active' : '') + (on ? ' on' : '')}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => point(i)}
                onClick={() => choose(r)}
              >
                {label(r)}
              </li>
            );
          })}
        </ul>
      )}
      {open && text && !rows.length && (
        <div className="area-menu empty">
          Нет такого района или микрорайона. Нажмите «Найти», чтобы искать по адресу.
          <button type="button" className="link" onClick={submit}>
            Найти «{f.q}»
          </button>
        </div>
      )}
    </div>
  );
}
