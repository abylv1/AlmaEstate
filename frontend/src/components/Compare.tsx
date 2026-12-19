import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Scale, Check, X } from 'lucide-react';
import { add, clear, remove, useCompare, LIMIT } from '../services/compare';
import { price, useGet } from '../services/api';
import { useSession } from '../hooks/session';
import { Modal } from './UI';
import type { CompareResult } from '../types';
import { t } from '../i18n';

let ask: ((id: number) => void) | null = null;

/** "Сравнить" toggle. Works without signing in and independently of favourites. */
export function CompareButton({ id, wide = false }: { id: number; wide?: boolean }) {
  const ids = useCompare(),
    { notify } = useSession();
  const on = ids.includes(id);
  function toggle() {
    if (on) {
      remove(id);
      notify(t('Убрано из сравнения'));
    } else if (add(id)) notify(t('Добавлено в сравнение') + ` · ${ids.length + 1}/${LIMIT}`);
    else ask?.(id);
  }
  const title = on ? t('Убрать из сравнения') : t('Сравнить');
  return (
    <button
      type="button"
      className={(wide ? 'btn outline compare-btn' : 'icon compare-toggle') + (on ? ' on' : '')}
      aria-pressed={on}
      aria-label={title}
      title={title}
      onClick={toggle}
    >
      {on ? <Check size={wide ? 17 : 18} /> : <Scale size={wide ? 17 : 18} />}
      {wide && <span>{on ? t('В сравнении') : t('Сравнить')}</span>}
    </button>
  );
}

/** Floating "Сравнить 2/3" button at the bottom of the screen while flats are selected. */
export function CompareDock() {
  const ids = useCompare(),
    loc = useLocation();
  if (!ids.length || loc.pathname === '/compare' || loc.pathname.startsWith('/chats')) return null;
  return (
    <div
      className={'compare-dock no-print' + (loc.pathname === '/map' ? ' on-map' : '')}
      role="region"
      aria-label={t('Сравнение')}
    >
      <Link className="btn primary" to="/compare" state={{ from: loc.pathname + loc.search }}>
        <Scale size={18} />
        <span className="dock-label">{t('Сравнить')}</span>
        <span className="dock-count">
          {ids.length}/{LIMIT}
        </span>
      </Link>
      <button
        type="button"
        className="icon"
        aria-label={t('Очистить сравнение')}
        title={t('Очистить сравнение')}
        onClick={clear}
      >
        <X size={17} />
      </button>
    </div>
  );
}

/** Asked when a fourth flat is added: the person removes one; nothing is replaced automatically. */
export function CompareHost() {
  const [pending, set] = useState<number | null>(null);
  const ids = useCompare(),
    { notify } = useSession();
  useEffect(() => {
    ask = set;
    return () => {
      ask = null;
    };
  }, []);
  const { data } = useGet<CompareResult>('/compare?ids=' + ids.join(','), pending !== null && ids.length > 0);
  if (pending === null) return null;
  function swap(out: number) {
    remove(out);
    add(pending!);
    notify(t('Добавлено в сравнение'));
    set(null);
  }
  return (
    <Modal title={t('Сравнение заполнено')} close={() => set(null)}>
      <div className="stack">
        <p>{t('Уберите одну из выбранных квартир, чтобы добавить новую.')}</p>
        <ul className="swap-list">
          {ids.map((i) => {
            const item = data?.items.find((x) => x.id === i);
            return (
              <li key={i} className="row between">
                <span>
                  <b>{item ? price(item.price) : '№ ' + i}</b>
                  <small>{item ? `${t(item.title)} · № ${i}` : t('Объект недоступен')}</small>
                </span>
                <button type="button" className="btn outline" onClick={() => swap(i)}>
                  <X size={15} />
                  {t('Убрать')}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="row between">
          <Link className="link" to="/compare" onClick={() => set(null)}>
            {t('Открыть сравнение')}
          </Link>
          <button type="button" className="btn" onClick={() => set(null)}>
            {t('Отмена')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
