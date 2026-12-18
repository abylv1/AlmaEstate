import { FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, LogOut, Heart, UserRound, ArrowUpRight } from 'lucide-react';
import { api, roles, useGet, href, errorOf, when, statuses } from '../services/api';
import { useSession } from '../hooks/session';
import { display, labels } from '../components/Filters';
import { Manage, Metrics } from '../components/Manage';
import { Dropdown, Empty, Loading, Problem, Pages } from '../components/UI';
import type { Filters, Inquiry, Page, Item, Rollup, User } from '../types';

import { confirmAsk } from '../components/Ask';
import { t } from '../i18n';
export function Settings() {
  const { user, refresh, notify } = useSession();
  const [error, fail] = useState('');
  async function save(e: FormEvent<HTMLFormElement>, password = false) {
    e.preventDefault();
    fail('');
    const form = e.currentTarget,
      raw = Object.fromEntries(new FormData(form));
    try {
      if (password) {
        await api('/auth/password', 'PUT', raw);
        form.reset();
      } else refresh(await api<User>('/auth/me', 'PUT', { ...raw, phone: raw.phone || null }));
      notify(password ? t('Пароль изменён. Остальные сеансы завершены.') : t('Профиль сохранён'));
    } catch (err) {
      fail(errorOf(err));
    }
  }
  return (
    <div className="stack">
      <form className="stack surface" onSubmit={(e) => save(e)}>
        <h2>{t('Профиль')}</h2>
        <div className="fields">
          <label>
            {t('Имя')}
            <input name="name" required minLength={2} maxLength={90} defaultValue={user?.name} />
          </label>
          <label>
            {t('Телефон')}
            <input name="phone" type="tel" defaultValue={user?.phone || ''} />
          </label>
        </div>
        <label>
          {t('О себе')}
          <textarea rows={3} maxLength={1000} name="bio" defaultValue={user?.bio || ''} />
        </label>
        {user?.role === 'seller' && <small>{t('Имя, описание и телефон видны в ваших объявлениях.')}</small>}
        <button className="btn">{t('Сохранить профиль')}</button>
      </form>
      {error && <Problem error={error} />}
      <form className="stack surface" onSubmit={(e) => save(e, true)}>
        <h2>{t('Смена пароля')}</h2>
        <div className="fields">
          <label>
            {t('Текущий пароль')}
            <input
              type="password"
              name="current"
              required
              minLength={10}
              maxLength={128}
              autoComplete="current-password"
            />
          </label>
          <label>
            {t('Новый пароль')}
            <input
              type="password"
              name="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete="new-password"
            />
          </label>
        </div>
        <button className="btn outline">{t('Изменить пароль')}</button>
      </form>
    </div>
  );
}
function Messages() {
  return (
    <Empty title={t('Переписка теперь в чатах')}>
      <Link className="btn" to="/chats">
        {t('Открыть чаты')}
      </Link>
    </Empty>
  );
}
function History() {
  const { data, error } = useGet<{ id: number; filters: Filters; created_at: string }[]>('/history', true, 0),
    { refresh, notify } = useSession();
  async function clear() {
    if (!(await confirmAsk({ title: t('Очистить историю поиска?'), ok: t('Очистить'), danger: true }))) return;
    try {
      await api('/history', 'DELETE', {});
      refresh();
    } catch (e) {
      notify(errorOf(e));
    }
  }
  if (error) return <Problem error={error} />;
  if (!data) return <Loading />;
  if (!data.length)
    return (
      <Empty title={t('История поиска пуста')}>
        <Link className="link" to="/catalog">
          {t('Подобрать квартиру')}
        </Link>
      </Empty>
    );
  return (
    <div className="stack">
      <button className="link" onClick={clear}>
        {t('Очистить историю')}
      </button>
      {data.map((i) => (
        <Link key={i.id} className="surface row between" to={href('/catalog', i.filters)}>
          <div>
            <b>
              {Object.entries(i.filters)
                .map(([k, v]) => labels[k] + ' · ' + display(k, v))
                .join(', ')}
            </b>
            <small>{when(i.created_at)}</small>
          </div>
          <ArrowUpRight />
        </Link>
      ))}
    </div>
  );
}
function Seller() {
  const [params, set] = useSearchParams(),
    page = params.get('page') || '1',
    state = params.get('status') || '';
  const { data: stats, error: statError } = useGet<Rollup>('/seller/overview');
  const { data, error } = useGet<Page<Item>>(href('/seller/properties', { page, status: state }), true, 0);
  return (
    <div className="stack">
      {statError && <Problem error={statError} />}
      {stats && (
        <Metrics
          values={[
            [t('Все объекты'), stats.total],
            [t('Опубликовано'), stats.published],
            [t('На проверке'), stats.pending],
            [t('Просмотры'), stats.views],
            [t('В избранном'), stats.likes],
            [t('Обращения'), stats.inquiries],
          ]}
        />
      )}
      <div className="row between">
        <h2>{t('Мои объявления')}</h2>
        <Dropdown
          className="pill"
          align="right"
          label={t('Статус')}
          value={state}
          onChange={(v) => set({ status: v })}
          choices={[
            { value: '', label: t('Все статусы') },
            ...Object.entries(statuses).map(([k, v]) => ({ value: k, label: v })),
          ]}
        />
      </div>
      {error ? (
        <Problem error={error} />
      ) : data ? (
        <>
          <Manage items={data.items} />
          <Pages {...data} onPage={(n) => set({ page: String(n), status: state })} />
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}
export default function Account({ seller = false }: { seller?: boolean }) {
  const { user, logout, notify } = useSession(),
    [params, set] = useSearchParams();
  const tab = params.get('tab') || (seller ? 'properties' : 'profile');
  if (!user) return null;
  return (
    <main className="wrap dashboard stack">
      <div className="row between">
        <div className="row">
          <i className="avatar">
            <UserRound />
          </i>
          <div>
            <h2>{user.name}</h2>
            <small>
              {roles[user.role]} · {user.email}
            </small>
          </div>
        </div>
        <div className="row">
          {user.role === 'seller' && (
            <Link className="btn" to="/sell">
              <Plus size={17} />

              {t('Добавить квартиру')}
            </Link>
          )}
          {user.role === 'admin' && (
            <Link className="btn" to="/admin">
              {t('Панель управления')}
            </Link>
          )}
          <button className="btn outline" onClick={() => logout().catch((e) => notify(errorOf(e)))}>
            <LogOut size={16} />

            {t('Выйти')}
          </button>
        </div>
      </div>
      <div className="tabline">
        {user.role === 'seller' && (
          <Link className={tab === 'properties' ? 'on' : ''} to="/seller">
            {t('Мои объекты')}
          </Link>
        )}
        {user.role !== 'admin' && <Link to="/chats">{t('Чаты')}</Link>}
        {Object.entries({ profile: t('Профиль'), history: t('История поиска') }).map(([k, v]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => set({ tab: k })}>
            {v}
          </button>
        ))}
        <Link to="/favorites">
          <Heart size={15} />

          {t('Избранное')}
        </Link>
      </div>
      {tab === 'properties' && user.role === 'seller' ? (
        <Seller />
      ) : tab === 'messages' ? (
        <Messages />
      ) : tab === 'history' ? (
        <History />
      ) : (
        <Settings />
      )}
    </main>
  );
}
