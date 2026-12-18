import { FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, LogOut, Heart, UserRound, ArrowUpRight } from 'lucide-react';
import { api, roles, useGet, href, errorOf, when, statuses } from '../services/api';
import { useSession } from '../hooks/session';
import { display, labels } from '../components/Filters';
import { Manage, Metrics } from '../components/Manage';
import { Empty, Loading, Problem, Pages } from '../components/UI';
import type { Filters, Inquiry, Page, Item, Rollup, User } from '../types';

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
  const { data, error } = useGet<Inquiry[]>('/inquiries', true, 0),
    { refresh, notify } = useSession();
  async function update(id: number, status: string, reply?: string) {
    try {
      await api('/inquiries/' + id, 'PATCH', { status, reply });
      refresh();
      notify(t('Обращение обновлено'));
    } catch (e) {
      notify(errorOf(e));
    }
  }
  if (error) return <Problem error={error} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title={t('Сообщений пока нет')} />;
  return (
    <div className="stack">
      {data.map((i) => (
        <section className="stack surface" key={i.id}>
          <div className="row between">
            <small>
              {i.incoming ? t('От · ') + i.author : t('Ваше сообщение')} · {when(i.created_at)}
            </small>
            <span className="badge">
              {{ new: t('Новое'), answered: t('Есть ответ'), closed: t('Закрыто') }[i.status]}
            </span>
          </div>
          <Link className="row-title" to={'/property/' + i.property_id}>
            {t(i.title)}
          </Link>
          <p className="multiline">{i.message}</p>
          {i.reply && (
            <div className="reply multiline">
              <b>{t('Ответ продавца')}</b>
              <p>{i.reply}</p>
            </div>
          )}
          {i.incoming && i.status !== 'closed' && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void update(i.id, 'answered', String(new FormData(e.currentTarget).get('reply')));
              }}
            >
              <textarea
                name="reply"
                required
                maxLength={1600}
                rows={2}
                placeholder={t('Ответить покупателю')}
                defaultValue={i.reply || ''}
              />
              <div className="row">
                <button className="btn">{t('Отправить ответ')}</button>
                <button className="link" type="button" onClick={() => update(i.id, 'closed')}>
                  {t('Закрыть обращение')}
                </button>
              </div>
            </form>
          )}
          {i.incoming && i.status === 'closed' && (
            <button className="link" onClick={() => update(i.id, 'new')}>
              {t('Открыть снова')}
            </button>
          )}
        </section>
      ))}
    </div>
  );
}
function History() {
  const { data, error } = useGet<{ id: number; filters: Filters; created_at: string }[]>('/history', true, 0),
    { refresh, notify } = useSession();
  async function clear() {
    if (!confirm(t('Очистить историю поиска?'))) return;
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
        <select
          aria-label={t('Статус')}
          className="auto"
          value={state}
          onChange={(e) => set({ status: e.target.value })}
        >
          <option value="">{t('Все статусы')}</option>
          {Object.entries(statuses).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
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
        {Object.entries({ profile: t('Профиль'), messages: t('Сообщения'), history: t('История поиска') }).map(
          ([k, v]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => set({ tab: k })}>
              {v}
            </button>
          ),
        )}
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
