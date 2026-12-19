import { useState, useEffect, FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight, Search, Trash2 } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, clean, fmt, href, when, errorOf, roles, statuses, useGet, price, useOptions } from '../services/api';
import { Dropdown, Empty, Loading, Pages, Problem } from '../components/UI';
import { Metrics, Manage } from '../components/Manage';
import { Settings } from './Account';
import type { Page, Item, User, Overview, Report, Log, Filters, AdminChat } from '../types';

import { confirmAsk, tellAsk } from '../components/Ask';
import { t, locale } from '../i18n';
const tabs: Filters = {
  overview: t('Обзор'),
  users: t('Пользователи'),
  properties: t('Объявления'),
  pending: t('На проверке'),
  reports: t('Жалобы'),
  chats: t('Чаты'),
  logs: t('Журнал'),
  settings: t('Настройки'),
};
const titles: Filters = {
  registrations: t('Регистрации'),
  listings: t('Новые объявления продавцов'),
  districts: t('Квартиры по районам'),
  prices: t('Средняя цена по районам'),
  rooms: t('Количество комнат'),
  unit: t('Средняя цена за м²'),
};
function Chart({ name, rows }: { name: string; rows: [string | number, number][] }) {
  const [selected, pick] = useState(0),
    daily = ['registrations', 'listings'].includes(name);
  const maximum = Math.max(...rows.map((r) => r[1]), 1);
  const show = (n: number) => (['prices', 'unit'].includes(name) ? price(n) : fmt(n));
  const label = (v: string | number) =>
    daily
      ? String(v).split('-').reverse().join('.')
      : name === 'rooms'
        ? v + t('-комн.')
        : t(String(v)).replace(' район', '');
  const i = Math.min(selected, rows.length - 1);
  return (
    <section className="surface chart">
      <h3>{titles[name]}</h3>
      {i < 0 ? (
        <p>{t('Нет данных')}</p>
      ) : (
        <>
          <div className="row between">
            <small>{label(rows[i][0])}</small>
            <b>{show(rows[i][1])}</b>
          </div>
          <div className={daily ? 'bars' : 'ranks'}>
            {rows.map(([t, n], j) => (
              <button
                key={t}
                className={i === j ? 'selected' : ''}
                onClick={() => pick(j)}
                onMouseOver={() => pick(j)}
                onFocus={() => pick(j)}
                aria-label={label(t) + ' · ' + show(n)}
                title={label(t) + ' · ' + show(n)}
              >
                {!daily && <span>{label(t)}</span>}
                <i style={{ [daily ? 'height' : 'width']: Math.max(0, (n / maximum) * 100) + '%' }} />
                {!daily && <strong>{show(n)}</strong>}
              </button>
            ))}
          </div>
          {daily && (
            <div className="row between">
              <small>{label(rows[0][0])}</small>
              <small>{label(rows.at(-1)![0])}</small>
            </div>
          )}
        </>
      )}
    </section>
  );
}
function Analytics() {
  const [days, set] = useState('30');
  const { data: d, error } = useGet<Overview>('/admin/overview?days=' + days, true, 0);
  if (error) return <Problem error={error} />;
  if (!d) return <Loading />;
  return (
    <div className="stack">
      <Metrics
        values={Object.entries({
          users: t('Пользователи'),
          active: t('Онлайн за 5 мин'),
          sellers: t('Продавцы'),
          properties: t('Все объекты'),
          published: t('В каталоге'),
          pending: t('На проверке'),
          views: t('Просмотры'),
          reports: t('Открытые жалобы'),
          new: t('Новые за ') + days + t(' дн.'),
        }).map(([k, v]) => [v, Number(d[k])])}
      />
      <div className="row between">
        <h2>{t('Аналитика')}</h2>
        <Dropdown
          className="pill"
          align="right"
          label={t('Период')}
          value={days}
          onChange={set}
          choices={['7', '30', '90'].map((n) => ({ value: n, label: t('За') + ' ' + n + ' ' + t('дней') }))}
        />
      </div>
      <small>
        {t(
          'Период применяется к регистрациям и новым объявлениям продавцов. Цены и распределения рассчитаны по текущему каталогу, включая записи CSV.',
        )}
      </small>
      <div className="charts">
        {Object.entries(d.charts).map(([k, v]) => (
          <Chart key={k} name={k} rows={v} />
        ))}
      </div>
    </div>
  );
}

function Table({ tab }: { tab: string }) {
  const [params, set] = useSearchParams(),
    { notify, refresh } = useSession();
  const f = Object.fromEntries(params),
    [search, type] = useState(f.q || '');
  const isListings = tab === 'properties' || tab === 'pending';
  function change(k: string, v: string) {
    set(clean({ ...f, page: '', [k]: v }), { replace: true });
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== (f.q || '')) change('q', search);
    }, 350);
    return () => clearTimeout(timer);
  }, [search, params]);
  const url = href('/admin/' + (tab === 'pending' ? 'properties' : tab), {
    ...f,
    tab: '',
    ...(tab === 'pending' ? { status: 'pending' } : {}),
  });
  const { data, error } = useGet<Page<User | Item | Log | Report | AdminChat>>(url, true, 0);
  function filter(k: string, options: Filters, title: string) {
    return (
      <Dropdown
        className="pill"
        label={title}
        value={f[k] || ''}
        onChange={(v) => change(k, v)}
        choices={[
          ...(k !== 'sort' ? [{ value: '', label: title }] : []),
          ...Object.entries(options).map(([key, value]) => ({ value: key, label: value })),
        ]}
      />
    );
  }
  async function update(path: string, body: unknown = {}) {
    try {
      await api(path, 'PATCH', body);
      refresh();
      notify(t('Изменения сохранены'));
    } catch (e) {
      notify(errorOf(e));
    }
  }
  async function newPassword(u: User) {
    if (
      !(await confirmAsk({
        title: t('Выдать новый пароль для ') + u.email + '?',
        text: t('Старый пароль перестанет работать, пользователь выйдет со всех устройств.'),
        ok: t('Выдать пароль'),
      }))
    )
      return;
    try {
      const r = await api<{ email: string; password: string }>('/admin/users/' + u.id + '/password', 'POST', {});
      refresh();
      await tellAsk({
        title: t('Новый пароль'),
        text:
          t('Логин: ') +
          r.email +
          '. ' +
          t('Передайте пароль пользователю. Он показывается только сейчас, потом его можно сменить в профиле.'),
        show: r.password,
        ok: t('Готово'),
      });
    } catch (e) {
      notify(errorOf(e));
    }
  }
  async function dropUser(u: User) {
    if (
      !(await confirmAsk({
        title: t('Удалить пользователя ') + u.email + '?',
        text: t('Аккаунт, его объявления, фото, чаты и избранное удалятся навсегда. Восстановить нельзя.'),
        ok: t('Удалить'),
        danger: true,
      }))
    )
      return;
    try {
      await api('/admin/users/' + u.id, 'DELETE', {});
      refresh();
      notify(t('Пользователь удалён'));
    } catch (e) {
      notify(errorOf(e));
    }
  }
  async function dropChat(c: AdminChat) {
    if (
      !(await confirmAsk({
        title: t('Удалить чат?'),
        text:
          t('Удалить чат № ') +
          c.id +
          t(' у обоих участников? Содержимое удаляется без просмотра, восстановить нельзя.'),
        ok: t('Удалить'),
        danger: true,
      }))
    )
      return;
    try {
      await api('/admin/chats/' + c.id, 'DELETE', {});
      refresh();
      notify(t('Чат удалён'));
    } catch (e) {
      notify(errorOf(e));
    }
  }
  return (
    <section className="stack">
      <div className="row between">
        <h2>{tabs[tab]}</h2>
        <b>{data ? fmt(data.total) : ''}</b>
      </div>
      {tab === 'chats' && (
        <p className="muted">
          {t('Администратор видит только участников и количество сообщений. Текст переписки недоступен.')}
        </p>
      )}
      <div className="row management-tools">
        <label className="search-text">
          <Search size={16} />
          <input
            aria-label={t('Поиск')}
            placeholder={t('Поиск')}
            maxLength={120}
            value={search}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        {tab === 'properties' && filter('status', statuses, t('Все статусы'))}
        {tab === 'reports' && filter('status', { open: t('Открытые'), resolved: t('Решённые') }, t('Все статусы'))}
        {(tab === 'users' || tab === 'logs') && filter('role', roles, t('Все роли'))}
        {tab === 'users' &&
          filter(
            'state',
            { online: t('Сейчас онлайн'), enabled: t('Доступ открыт'), disabled: t('Заблокированы') },
            t('Все аккаунты'),
          )}
        {isListings &&
          filter('source', { seller: t('Продавцы'), csv: 'CSV', flagged: t('Отметки импорта') }, t('Все источники'))}
        {tab !== 'chats' &&
          filter(
            'sort',
            {
              new: t('Сначала новые'),
              old: t('Сначала старые'),
              ...(isListings ? { low: t('Сначала дешевле'), high: t('Сначала дороже') } : {}),
              ...(tab === 'users' ? { name: t('По имени') } : {}),
            },
            t('Сортировка'),
          )}
      </div>
      {error ? (
        <Problem error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {!data.items.length ? (
            <Empty title={t('Записей нет')} />
          ) : isListings ? (
            <Manage admin items={data.items as Item[]} />
          ) : (
            <div className="scroll-table">
              <table>
                <thead>
                  <tr>
                    {(tab === 'users'
                      ? [t('Пользователь'), t('Роль'), t('Регистрация'), t('Последний вход или визит'), t('Действия')]
                      : tab === 'reports'
                        ? [t('Автор'), t('Дата'), t('Объект'), t('Причина'), t('Статус')]
                        : tab === 'chats'
                          ? [t('Объект'), t('Покупатель'), t('Продавец'), t('Сообщений'), t('Последняя активность'), '']
                          : [t('Время'), t('Пользователь'), t('Роль'), t('Событие'), t('Объект')]
                    ).map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tab === 'users'
                    ? (data.items as User[]).map((u) => (
                        <tr key={u.id}>
                          <td>
                            <b>{u.name}</b>
                            <small>{u.email}</small>
                          </td>
                          <td>{roles[u.role]}</td>
                          <td>{when(u.created_at)}</td>
                          <td>{u.last_seen ? new Date(u.last_seen).toLocaleString(locale) : '—'}</td>
                          <td>
                            {u.role === 'admin' ? (
                              t('Администратор')
                            ) : (
                              <div className="user-actions">
                                {!u.enabled && <span className="badge rejected">{t('Заблокирован')}</span>}
                                <button
                                  className={u.enabled ? 'link danger' : 'link'}
                                  onClick={async () => {
                                    if (
                                      await confirmAsk({
                                        title: (u.enabled ? t('Заблокировать ') : t('Активировать ')) + u.email + '?',
                                        text: u.enabled
                                          ? t('Пользователь не сможет войти, его объявления скроются из каталога.')
                                          : t('Пользователь снова сможет входить на сайт.'),
                                        ok: u.enabled ? t('Заблокировать') : t('Активировать'),
                                        danger: u.enabled,
                                      })
                                    )
                                      void update('/admin/users/' + u.id, { enabled: !u.enabled });
                                  }}
                                >
                                  {u.enabled ? t('Заблокировать') : t('Разблокировать')}
                                </button>
                                <button className="link plain" onClick={() => void newPassword(u)}>
                                  {t('Новый пароль')}
                                </button>
                                <button className="link danger" onClick={() => void dropUser(u)}>
                                  {t('Удалить')}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    : tab === 'reports'
                      ? (data.items as Report[]).map((r) => (
                          <tr key={r.id}>
                            <td>{r.author}</td>
                            <td>{when(r.created_at)}</td>
                            <td>
                              {r.property_id ? (
                                <Link
                                  className="link"
                                  to={'/property/' + r.property_id}
                                  state={{ from: '/admin?tab=reports' }}
                                >
                                  № {r.property_id}
                                  <ArrowUpRight size={14} />
                                </Link>
                              ) : (
                                t('Удалён')
                              )}
                            </td>
                            <td>{r.message}</td>
                            <td>
                              <button
                                className="link"
                                onClick={() =>
                                  update(
                                    '/admin/reports/' + r.id + '?status=' + (r.status === 'open' ? 'resolved' : 'open'),
                                  )
                                }
                              >
                                {r.status === 'open' ? t('Закрыть жалобу') : t('Открыть снова')}
                              </button>
                            </td>
                          </tr>
                        ))
                      : tab === 'chats'
                        ? (data.items as AdminChat[]).map((c) => (
                            <tr key={c.id}>
                              <td>
                                {c.property_id ? (
                                  <Link className="link" to={'/property/' + c.property_id}>
                                    № {c.property_id}
                                    <ArrowUpRight size={14} />
                                  </Link>
                                ) : (
                                  t('Удалён')
                                )}
                                <small>
                                  {t(c.title)}
                                  {c.status ? ' · ' + (statuses[c.status as keyof typeof statuses] || c.status) : ''}
                                </small>
                              </td>
                              <td>
                                <b>{c.buyer}</b>
                                <small>{c.buyer_email}</small>
                              </td>
                              <td>
                                <b>{c.seller}</b>
                                <small>{c.seller_email}</small>
                              </td>
                              <td>{c.messages}</td>
                              <td>{new Date(c.updated_at).toLocaleString(locale)}</td>
                              <td>
                                <button className="link danger" onClick={() => dropChat(c)}>
                                  <Trash2 size={15} /> {t('Удалить чат')}
                                </button>
                              </td>
                            </tr>
                          ))
                        : (data.items as Log[]).map((r) => (
                            <tr key={r.id}>
                              <td>{new Date(r.created_at).toLocaleString(locale)}</td>
                              <td>
                                № {r.actor} · {r.name}
                              </td>
                              <td>{roles[r.role]}</td>
                              <td>{r.action.split(' · ').map(t).join(' · ')}</td>
                              <td>{r.target}</td>
                            </tr>
                          ))}
                </tbody>
              </table>
            </div>
          )}
          <Pages {...data} onPage={(n) => change('page', String(n))} />
        </>
      )}
    </section>
  );
}
function SiteSettings() {
  const { data, error } = useOptions(),
    { notify, refresh } = useSession();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await api('/admin/settings', 'PUT', {
        notice: form.get('notice') || null,
        support_email: form.get('support_email') || null,
      });
      refresh();
      notify(t('Настройки сайта обновлены'));
    } catch (err) {
      notify(errorOf(err));
    }
  }
  if (error) return <Problem error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <form className="surface stack" onSubmit={submit}>
        <h2>{t('Настройки сайта')}</h2>
        <label>
          {t('Сообщение над каталогом')}
          <textarea name="notice" rows={3} maxLength={250} defaultValue={data.notice || ''} />
        </label>
        <label>
          {t('Почта поддержки на странице «О проекте»')}
          <input name="support_email" type="email" defaultValue={data.support_email || ''} />
        </label>
        <small>{t('Оставьте поле пустым, чтобы скрыть его.')}</small>
        <button className="btn">{t('Сохранить настройки')}</button>
      </form>
      <Settings />
    </>
  );
}
export default function Admin() {
  const [params, set] = useSearchParams(),
    value = params.get('tab') || 'overview';
  const tab = Object.hasOwn(tabs, value) ? value : 'overview';
  return (
    <main className="wrap dashboard stack">
      <div className="row">
        <ShieldCheck className="emerald" size={32} />
        <h1>{t('Управление AlmaEstate')}</h1>
      </div>
      <div className="tabline">
        {Object.entries(tabs).map(([k, v]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => set({ tab: k })}>
            {v}
          </button>
        ))}
      </div>
      {tab === 'settings' ? <SiteSettings /> : tab === 'overview' ? <Analytics /> : <Table key={tab} tab={tab} />}
    </main>
  );
}
