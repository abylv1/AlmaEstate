import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, SearchX, X, LoaderCircle } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../hooks/session';
import { errorOf } from '../services/api';
import type { Role } from '../types';

import { t } from '../i18n';
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" />

      {t('Загрузка…')}
    </div>
  );
}
export function Problem({ error }: { error: unknown }) {
  return (
    <p role="alert" className="problem">
      {errorOf(error)}
    </p>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <SearchX size={33} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label={t('Закрыть')} type="button">
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Pages({
  page,
  total,
  size,
  onPage,
}: {
  page: number;
  total: number;
  size: number;
  onPage: (n: number) => void;
}) {
  const max = Math.ceil(total / size);
  if (max <= 1 && page === 1) return null;
  const numbers = [...new Set([1, page - 1, page, page + 1, max])].filter((n) => n > 0 && n <= Math.max(1, max));
  return (
    <div className="pages row">
      <button
        className="icon"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        aria-label={t('Предыдущая страница')}
      >
        <ChevronLeft />
      </button>
      {numbers.map((n, i) => (
        <span key={n}>
          {n - numbers[i - 1] > 1 && <small>…</small>}
          <button
            className={n === page ? 'icon active' : 'icon'}
            onClick={() => onPage(n)}
            aria-current={n === page ? 'page' : undefined}
          >
            {n}
          </button>
        </span>
      ))}
      <button
        className="icon"
        disabled={page >= max}
        onClick={() => onPage(page + 1)}
        aria-label={t('Следующая страница')}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, busy } = useSession(),
    loc = useLocation();
  if (busy) return <Loading />;
  if (!user)
    return (
      <Navigate
        replace
        to={loc.pathname === '/sell' ? '/auth?mode=seller' : '/auth'}
        state={{ from: loc.pathname + loc.search }}
      />
    );
  if (roles && !roles.includes(user.role))
    return (
      <Empty title={t('Раздел недоступен для этой роли')}>
        {roles.includes('seller') && (
          <p>{t('Для размещения нужен аккаунт продавца. Выйдите и зарегистрируйтесь как продавец.')}</p>
        )}
        <Link to="/account" className="btn">
          {t('Мой профиль')}
        </Link>
      </Empty>
    );
  return <>{children}</>;
}

export type Choice = { value: string; label: ReactNode; short?: ReactNode };
/** A styled single-choice dropdown that matches the district search menu. */
export function Dropdown({
  value: controlled,
  defaultValue = '',
  choices,
  onChange,
  label,
  className = '',
  icon,
  align = 'left',
  name,
  required,
}: {
  value?: string;
  defaultValue?: string;
  choices: Choice[];
  onChange?: (v: string) => void;
  label: string;
  className?: string;
  icon?: ReactNode;
  align?: 'left' | 'right';
  name?: string;
  required?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const [open, setOpen] = useState(false),
    [active, point] = useState(-1),
    box = useRef<HTMLDivElement>(null),
    menu = useRef<HTMLUListElement>(null);
  const current = choices.find((c) => c.value === value) || choices[0];
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  // Keep the open menu fully on screen: nudge it sideways if it would spill past an edge.
  useLayoutEffect(() => {
    const m = menu.current;
    if (!open || !m) return;
    m.style.transform = '';
    const r = m.getBoundingClientRect(),
      edge = 8,
      w = document.documentElement.clientWidth;
    const dx = r.right > w - edge ? w - edge - r.right : r.left < edge ? edge - r.left : 0;
    if (dx) m.style.transform = `translateX(${Math.round(Math.max(dx, edge - r.left))}px)`;
  }, [open]);
  function choose(v: string) {
    setOpen(false);
    if (v === value) return;
    setOwn(v);
    onChange?.(v);
  }
  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') return setOpen(false);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        point(choices.indexOf(current));
        return;
      }
      const d = e.key === 'ArrowDown' ? 1 : -1;
      point((i) => (i + d + choices.length) % choices.length);
    }
    if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      choose(choices[active].value);
    }
  }
  return (
    <div className={'dropdown ' + className} ref={box} onKeyDown={key}>
      <button
        type="button"
        className={'dropdown-btn' + (value ? '' : ' blank')}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          setOpen(!open);
          point(choices.indexOf(current));
        }}
      >
        {icon}
        <span>{current?.short ?? current?.label}</span>
        <ChevronDown size={16} className={open ? 'flip' : ''} />
      </button>
      {name && (
        <input
          className="dropdown-value"
          name={name}
          required={required}
          value={value}
          onChange={() => {}}
          tabIndex={-1}
          aria-hidden
        />
      )}
      {open && (
        <ul ref={menu} className={'area-menu dropdown-menu ' + align} role="listbox" aria-label={label}>
          {choices.map((c, i) => (
            <li
              key={c.value}
              role="option"
              aria-selected={c.value === value}
              className={(c.value === value ? 'on ' : '') + (i === active ? 'active' : '')}
              onMouseEnter={() => point(i)}
              onClick={(e) => {
                e.preventDefault();
                choose(c.value);
              }}
            >
              {c.label}
              {c.value === value && <Check size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
