import { useState, useEffect, FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight, Search } from 'lucide-react';
import { useSession } from '../hooks/session';
import {
  api,
  clean,
  fmt,
  href,
  when,
  errorOf,
  roles,
  statuses,
  useGet,
  price,
  useOptions,
} from '../services/api';
import { Empty, Loading, Pages, Problem } from '../components/UI';
import { Metrics, Manage } from '../components/Manage';
import { Settings } from './Account';
import type { Page, Item, User, Overview, Report, Log, Filters } from '../types';

const tabs: Filters = {
  overview: 'Обзор',
  users: 'Пользователи',
  properties: 'Объявления',
  pending: 'На проверке',
  reports: 'Жалобы',
  logs: 'Журнал',
  settings: 'Настройки',
};
const titles: Filters = {
  registrations: 'Регистрации',
  listings: 'Новые объявления продавцов',
  districts: 'Квартиры по районам',
  prices: 'Средняя цена по районам',
  rooms: 'Количество комнат',
  unit: 'Средняя цена за м²',
};
function Chart({ name, rows }: { name: string; rows: [string | number, number][] }) {
  const [selected, pick] = useState(0),
    daily = ['registrations', 'listings'].includes(name);
  const maximum = Math.max(...rows.map((r) => r[1]), 1);
  const show = (n: number) => (['prices', 'unit'].includes(name) ? price(n) : fmt(n));
  const label = (t: string | number) =>
    daily
      ? String(t).split('-').reverse().join('.')
      : name === 'rooms'
        ? t + '-комн.'
        : String(t).replace(' район', '');
  const i = Math.min(selected, rows.length - 1);
  return (
    <section className="surface chart">
      <h3>{titles[name]}</h3>
      {i < 0 ? (
        <p>Нет данных</p>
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
          users: 'Пользователи',
          active: 'Онлайн за 5 мин',
          sellers: 'Продавцы',
          properties: 'Все объекты',
          published: 'В каталоге',
          pending: 'На проверке',
          views: 'Просмотры',
          reports: 'Открытые жалобы',
          new: 'Новые за ' + days + ' дн.',
        }).map(([k, v]) => [v, Number(d[k])])}
      />
      <div className="row between">
        <h2>Аналитика</h2>
        <select className="auto" aria-label="Период" value={days} onChange={(e) => set(e.target.value)}>
          {['7', '30', '90'].map((n) => (
            <option value={n} key={n}>
              За {n} дней
            </option>
          ))}
        </select>
      </div>
      <small>
        Период применяется к регистрациям и новым объявлениям продавцов. Цены и распределения рассчитаны по
        текущему каталогу, включая записи CSV.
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
  const { data, error } = useGet<Page<User | Item | Log | Report>>(url, true, 0);
  function filter(k: string, options: Filters, title: string) {
    return (
      <select
        className="auto"
        aria-label={title}
        value={f[k] || ''}
        onChange={(e) => change(k, e.target.value)}
      >
        {k !== 'sort' && <option value="">{title}</option>}
        {Object.entries(options).map(([key, value]) => (
          <option key={key} value={key}>
            {value}
          </option>
        ))}
      </select>
    );
  }
  async function update(path: string, body: unknown = {}) {
    try {
      await api(path, 'PATCH', body);
      refresh();
      notify('Изменения сохранены');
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
      <div className="row management-tools">
        <label className="search-text">
          <Search size={16} />
          <input
            aria-label="Поиск"
            placeholder="Поиск"
            maxLength={120}
            value={search}
            onChange={(e) => type(e.target.value)}
          />
        </label>
        {tab === 'properties' && filter('status', statuses, 'Все статусы')}
        {tab === 'reports' && filter('status', { open: 'Открытые', resolved: 'Решённые' }, 'Все статусы')}
        {(tab === 'users' || tab === 'logs') && filter('role', roles, 'Все роли')}
        {tab === 'users' &&
          filter(
            'state',
            { online: 'Сейчас онлайн', enabled: 'Доступ открыт', disabled: 'Заблокированы' },
            'Все аккаунты',
          )}
        {isListings &&
          filter('source', { seller: 'Продавцы', csv: 'CSV', flagged: 'Отметки импорта' }, 'Все источники')}
        {filter(
          'sort',
          {
            new: 'Сначала новые',
            old: 'Сначала старые',
            ...(isListings ? { low: 'Сначала дешевле', high: 'Сначала дороже' } : {}),
            ...(tab === 'users' ? { name: 'По имени' } : {}),
          },
          'Сортировка',
        )}
      </div>
      {error ? (
        <Problem error={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {!data.items.length ? (
            <Empty title="Записей нет" />
          ) : isListings ? (
            <Manage admin items={data.items as Item[]} />
          ) : (
            <div className="scroll-table">
              <table>
                <thead>
                  <tr>
                    {(tab === 'users'
                      ? ['Пользователь', 'Роль', 'Регистрация', 'Последний вход или визит', 'Доступ']
                      : tab === 'reports'
                        ? ['Автор', 'Дата', 'Объект', 'Причина', 'Статус']
                        : ['Время', 'Пользователь', 'Роль', 'Событие', 'Объект']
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
                          <td>{u.last_seen ? new Date(u.last_seen).toLocaleString('ru-RU') : '—'}</td>
                          <td>
                            {u.role === 'admin' ? (
                              'Администратор'
                            ) : (
                              <button
                                className={u.enabled ? 'link danger' : 'link'}
                                onClick={() => {
                                  if (
                                    confirm(
                                      (u.enabled ? 'Заблокировать ' : 'Активировать ') + u.email + '?',
                                    )
                                  )
                                    void update('/admin/users/' + u.id, { enabled: !u.enabled });
                                }}
                              >
                                {u.enabled ? 'Заблокировать' : 'Активировать'}
                              </button>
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
                                'Удалён'
                              )}
                            </td>
                            <td>{r.message}</td>
                            <td>
                              <button
                                className="link"
                                onClick={() =>
                                  update(
                                    '/admin/reports/' +
                                      r.id +
                                      '?status=' +
                                      (r.status === 'open' ? 'resolved' : 'open'),
                                  )
                                }
                              >
                                {r.status === 'open' ? 'Закрыть жалобу' : 'Открыть снова'}
                              </button>
                            </td>
                          </tr>
                        ))
                      : (data.items as Log[]).map((r) => (
                          <tr key={r.id}>
                            <td>{new Date(r.created_at).toLocaleString('ru-RU')}</td>
                            <td>
                              № {r.actor} · {r.name}
                            </td>
                            <td>{roles[r.role]}</td>
                            <td>{r.action}</td>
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
      notify('Настройки сайта обновлены');
    } catch (err) {
      notify(errorOf(err));
    }
  }
  if (error) return <Problem error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <form className="surface stack" onSubmit={submit}>
        <h2>Настройки сайта</h2>
        <label>
          Сообщение над каталогом
          <textarea name="notice" rows={3} maxLength={250} defaultValue={data.notice || ''} />
        </label>
        <label>
          Почта поддержки на странице «О проекте»
          <input name="support_email" type="email" defaultValue={data.support_email || ''} />
        </label>
        <small>Оставьте поле пустым, чтобы скрыть его.</small>
        <button className="btn">Сохранить настройки</button>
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
        <h1>Управление AlmaEstate</h1>
      </div>
      <div className="tabline">
        {Object.entries(tabs).map(([k, v]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => set({ tab: k })}>
            {v}
          </button>
        ))}
      </div>
      {tab === 'settings' ? (
        <SiteSettings />
      ) : tab === 'overview' ? (
        <Analytics />
      ) : (
        <Table key={tab} tab={tab} />
      )}
    </main>
  );
}
