import { useState, FormEvent } from 'react';
import { Link, useSearchParams, useLocation, Navigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, errorOf } from '../services/api';
import type { User } from '../types';

import { t } from '../i18n';
export function Auth() {
  const { user, refresh } = useSession(),
    [params] = useSearchParams(),
    loc = useLocation();
  const sell = params.get('mode') === 'seller';
  const [create, set] = useState(sell || params.get('mode') === 'register');
  const [role, choose] = useState(sell ? 'seller' : 'buyer');
  const [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const dest = loc.state?.from;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    fail('');
    const raw = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const u = await api<User>(
        '/auth/' + (create ? 'register' : 'login'),
        'POST',
        create ? { ...raw, role, phone: raw.phone || null } : raw,
      );
      refresh(u);
    } catch (err) {
      fail(errorOf(err));
    } finally {
      wait(false);
    }
  }
  if (user) {
    // After sign-in or registration open the page the visitor came from, or the home page.
    const target =
      typeof dest === 'string' && /^\/(?!\/)/.test(dest) && !(dest === '/sell' && user.role !== 'seller')
        ? dest
        : sell && user.role === 'seller'
          ? '/sell'
          : '/';
    return <Navigate to={target} replace />;
  }
  return (
    <main className="wrap auth">
      <div className="auth-art">
        <h1>
          {t('Алматы')}
          <br />

          {t('ближе, чем кажется.')}
        </h1>
      </div>
      <form onSubmit={submit} className="stack">
        <h2>
          {create
            ? sell
              ? t('Аккаунт продавца')
              : t('Создать аккаунт')
            : typeof dest === 'string' && dest.startsWith('/admin')
              ? t('Вход в панель управления')
              : typeof dest === 'string' && dest.startsWith('/seller')
                ? t('Вход в кабинет продавца')
                : t('Войти в AlmaEstate')}
        </h2>
        {create && (
          <>
            <div className="tabs">
              {['buyer', 'seller'].map((r) => (
                <button type="button" key={r} className={role === r ? 'on' : ''} onClick={() => choose(r)}>
                  {r === 'seller' ? t('Продавец') : t('Покупатель')}
                </button>
              ))}
            </div>
            <label>
              {t('Имя')}
              <input required minLength={2} maxLength={90} name="name" autoComplete="name" />
            </label>
            {role === 'seller' && (
              <label>
                {t('Телефон для объявлений')}
                <input name="phone" type="tel" placeholder="+7 700 000 00 00" />
                <small>{t('Если заполнить, номер будет виден всем.')}</small>
              </label>
            )}
          </>
        )}
        <label>
          {t('Электронная почта')}
          <input required type="email" name="email" autoComplete="email" />
        </label>
        <label>
          {t('Пароль')}
          <input
            required
            name="password"
            type="password"
            minLength={10}
            maxLength={128}
            autoComplete={create ? 'new-password' : 'current-password'}
            placeholder={t('От 10 символов')}
          />
        </label>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          <LogIn size={17} />
          {create ? t('Зарегистрироваться') : t('Войти')}
        </button>
        <button
          className="link"
          type="button"
          onClick={() => {
            set(!create);
            fail('');
          }}
        >
          {create ? t('Уже есть аккаунт? Войти') : t('Нет аккаунта? Зарегистрироваться')}
        </button>
        <Link className="muted" to="/">
          {t('Вернуться на главную')}
        </Link>
      </form>
    </main>
  );
}
