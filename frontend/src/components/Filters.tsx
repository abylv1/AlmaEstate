import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MapPin, Search, SlidersHorizontal, X, RotateCcw } from 'lucide-react';
import type { Filters } from '../types';
import { clean, useOptions, short, price } from '../services/api';
import type { Options } from '../types';
import { Dropdown, Modal, Problem } from './UI';
import { t, locale } from '../i18n';
export const labels: Filters = {
  q: t('Поиск'),
  district: t('Район'),
  microdistrict: t('Микрорайон'),
  rooms: t('Комнат'),
  price_min: t('Цена от'),
  price_max: t('Цена до'),
  area_min: t('Площадь от'),
  area_max: t('Площадь до'),
  floor: t('Этаж'),
  floors: t('Этажность дома'),
  year: t('Год постройки'),
  building: t('Тип дома'),
  renovation: t('Ремонт'),
  source: t('Источник'),
  below_median: t('Цена за м²'),
  sort: t('Порядок'),
  seller_id: t('Продавец'),
};
export const display = (k: string, v: string) =>
  v === '__unknown'
    ? t('Не указан')
    : k.startsWith('price_')
      ? price(+v)
      : k.startsWith('area_')
        ? v + t(' м²')
        : k === 'rooms'
          ? roomLabel(v)
          : k === 'source'
            ? v === 'csv'
              ? t('Архивные предложения')
              : t('От продавца')
            : k === 'below_median'
              ? t('Ниже медианы района')
              : t(v);
type Props = { filters: Filters; apply: (next: Filters) => void };
type FieldsProps = { value: Filters; change: (k: string, v: string) => void };
const numberKeys = ['price_min', 'price_max', 'area_min', 'area_max', 'year', 'floor', 'floors'];
function roomValues() {
  return [1, 2, 3, 4, 5];
}
/** 5 means "5 rooms or more" in search filters. */
export const roomLabel = (v: string | number) => (+v >= 5 ? '5' + t(' и более комнат') : v + t('-комнатная'));
export function Fields({ value: f, change }: FieldsProps) {
  const { data: o, error } = useOptions();
  const sub = [
    ...new Set(o?.microdistricts.filter(([d]) => !f.district || (d || '__unknown') === f.district).map(([, m]) => m)),
  ].sort((a, b) => t(a).localeCompare(t(b), locale, { numeric: true }));
  function pickMicro(m: string) {
    const d = !f.district && o?.microdistricts.find(([, x]) => x === m)?.[0];
    if (d) change('district', d);
    change('microdistrict', m);
  }
  function select(k: string, list: string[], unknown = false) {
    return (
      <label>
        {labels[k]}
        <Dropdown
          className="field"
          label={labels[k]}
          value={f[k] || ''}
          onChange={(v) => (k === 'microdistrict' ? pickMicro(v) : change(k, v))}
          choices={[
            { value: '', label: t('Любой') },
            ...list.map((v) => ({ value: v, label: k === 'rooms' ? roomLabel(v) : t(v) })),
            ...(unknown ? [{ value: '__unknown', label: t('Не указан') }] : []),
          ]}
        />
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
          {k.startsWith('price') ? ', ₸' : k.startsWith('area') ? t(', м²') : ''}
          <input
            value={f[k] || ''}
            placeholder={k === 'year' ? t('Например, 2020') : t('Любое')}
            type="number"
            step={k.startsWith('area') ? 'any' : 1}
            min={k === 'year' ? 1800 : k === 'floor' || k === 'floors' ? 1 : 0}
            onChange={(e) => change(k, e.target.value)}
          />
        </label>
      ))}
      {select('rooms', roomValues().map(String))}
      {select('building', o?.buildings || [])}
      {select('renovation', o?.renovations || [])}
      <label>
        {t('Источник')}
        <Dropdown
          className="field"
          label={t('Источник')}
          value={f.source || ''}
          onChange={(v) => change('source', v)}
          choices={[
            { value: '', label: t('Все объекты') },
            { value: 'seller', label: t('От продавца') },
            { value: 'csv', label: t('Архивные предложения') },
          ]}
        />
      </label>
      <label className="check wide-field">
        <input
          type="checkbox"
          checked={f.below_median === 'true'}
          onChange={(e) => change('below_median', e.target.checked ? 'true' : '')}
        />
        <span>
          {t('Ниже медианы района')}
          <small>{t('Цена за м² ниже медианы архивных предложений своего района')}</small>
        </span>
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

        {t('Сбросить')}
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
  const range = [f.price_min && t('от ') + short(+f.price_min), f.price_max && t('до ') + short(+f.price_max)]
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
        <Dropdown
          className="room-select"
          label={t('Количество комнат')}
          value={f.rooms && +f.rooms >= 5 ? '5' : f.rooms || ''}
          onChange={(v) => change('rooms', v)}
          choices={[
            { value: '', label: t('Комнаты') },
            ...roomValues().map((n) => ({ value: String(n), label: roomLabel(n) })),
          ]}
        />
        <div className="money" ref={box}>
          <button type="button" className="price-btn" aria-expanded={money} onClick={() => toggle(!money)}>
            <span>{range || t('Цена, ₸')}</span>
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
                    placeholder={k === 'price_min' ? t('От') : t('До')}
                    onChange={(e) => change(k, e.target.value)}
                  />
                </label>
              ))}
              <button className="btn" type="button" onClick={() => toggle(false)}>
                {t('Готово')}
              </button>
            </div>
          )}
        </div>
        <button type="button" className="filter-open btn" onClick={() => show(true)}>
          <SlidersHorizontal size={19} />

          {t('Фильтры')}
        </button>
        <button type="submit" className="btn primary">
          <Search size={19} />

          {t('Найти')}
        </button>
      </form>
      {more && (
        <Modal
          title={t('Все фильтры')}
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

                {t('Сбросить')}
              </button>
              <button className="btn">{t('Применить фильтры')}</button>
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
  const byName = (a: string, b: string) => t(a).localeCompare(t(b), locale, { numeric: true });
  const inside = (d: string) =>
    (o?.microdistricts || [])
      .filter(([x]) => x === d)
      .map(([, m]) => m)
      .sort(byName);
  const districts = [...(o?.districts || [])].sort(byName);
  const has = (v: string) => norm(v).includes(text) || norm(t(v)).includes(text);
  const rows: Row[] = [];
  if (text) {
    for (const d of districts) {
      const all = has(d);
      if (all) rows.push({ kind: 'match', district: d, microdistrict: '' });
      for (const m of inside(d)) if (all || has(m)) rows.push({ kind: 'match', district: d, microdistrict: m });
    }
  } else if (step) {
    rows.push({ kind: 'back', district: '', microdistrict: '' });
    rows.push({ kind: 'whole', district: step, microdistrict: '' });
    for (const m of inside(step)) rows.push({ kind: 'micro', district: step, microdistrict: m });
  } else {
    for (const d of districts) rows.push({ kind: 'district', district: d, microdistrict: '' });
  }
  const chosen =
    f.district && f.district !== '__unknown'
      ? [t(f.district), f.microdistrict && t(f.microdistrict)].filter(Boolean).join(', ')
      : '';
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
    if (r.kind === 'back') return <span className="area-back">{t('← Все районы')}</span>;
    if (r.kind === 'district')
      return (
        <>
          <span>{t(r.district)}</span>
          <small>
            {inside(r.district).length} {t('мкр. ›')}
          </small>
        </>
      );
    if (r.kind === 'whole')
      return (
        <b>
          {t('Весь')} {t(r.district)}
        </b>
      );
    if (r.kind === 'micro') return <span>{t(r.microdistrict)}</span>;
    return r.microdistrict ? (
      <span>
        <small>{t(r.district)}, </small>
        {t(r.microdistrict)}
      </span>
    ) : (
      <b>{t(r.district)}</b>
    );
  }
  return (
    <div className="area-search" ref={box}>
      <label className="search-text">
        <MapPin size={21} />
        <input
          aria-label={t('Поиск квартир')}
          role="combobox"
          aria-expanded={open}
          aria-controls="area-list"
          autoComplete="off"
          className={chosen && !f.q ? 'picked' : ''}
          placeholder={(!f.q && chosen) || t('Район, микрорайон или адрес')}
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
          <button type="button" className="area-clear" aria-label={t('Убрать район')} onClick={() => pick('', '')}>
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
          {t('Нет такого района или микрорайона. Нажмите «Найти», чтобы искать по адресу.')}
          <button type="button" className="link" onClick={submit}>
            {t('Найти «')}
            {f.q}»
          </button>
        </div>
      )}
    </div>
  );
}
