import { ReactNode, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, SearchX, X, LoaderCircle } from 'lucide-react';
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
