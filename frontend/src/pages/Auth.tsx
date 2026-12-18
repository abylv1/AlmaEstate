import { useState, FormEvent } from 'react';
import { Link, useSearchParams, useLocation, Navigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, errorOf } from '../services/api';
import type { User } from '../types';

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
    const target =
      typeof dest === 'string' && /^\/(?!\/)/.test(dest) && !(dest === '/sell' && user.role !== 'seller')
        ? dest
        : user.role === 'admin'
          ? '/admin'
          : user.role === 'seller'
            ? sell
              ? '/sell'
              : '/seller'
            : '/account';
    return <Navigate to={target} replace />;
  }
  return (
    <main className="wrap auth">
      <div className="auth-art">
        <h1>
          Алматы
          <br />
          ближе, чем кажется.
        </h1>
      </div>
      <form onSubmit={submit} className="stack">
        <h2>
          {create
            ? sell
              ? 'Аккаунт продавца'
              : 'Создать аккаунт'
            : typeof dest === 'string' && dest.startsWith('/admin')
              ? 'Вход в панель управления'
              : typeof dest === 'string' && dest.startsWith('/seller')
                ? 'Вход в кабинет продавца'
                : 'Войти в AlmaEstate'}
        </h2>
        {create && (
          <>
            <div className="tabs">
              {['buyer', 'seller'].map((r) => (
                <button type="button" key={r} className={role === r ? 'on' : ''} onClick={() => choose(r)}>
                  {r === 'seller' ? 'Продавец' : 'Покупатель'}
                </button>
              ))}
            </div>
            <label>
              Имя
              <input required minLength={2} maxLength={90} name="name" autoComplete="name" />
            </label>
            {role === 'seller' && (
              <label>
                Телефон для объявлений
                <input name="phone" type="tel" placeholder="+7 700 000 00 00" />
                <small>Если заполнить, номер будет виден всем.</small>
              </label>
            )}
          </>
        )}
        <label>
          Электронная почта
          <input required type="email" name="email" autoComplete="email" />
        </label>
        <label>
          Пароль
          <input
            required
            name="password"
            type="password"
            minLength={10}
            maxLength={128}
            autoComplete={create ? 'new-password' : 'current-password'}
            placeholder="От 10 символов"
          />
        </label>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          <LogIn size={17} />
          {create ? 'Зарегистрироваться' : 'Войти'}
        </button>
        <button
          className="link"
          type="button"
          onClick={() => {
            set(!create);
            fail('');
          }}
        >
          {create ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'}
        </button>
        <Link className="muted" to="/">
          Вернуться на главную
        </Link>
      </form>
    </main>
  );
}
