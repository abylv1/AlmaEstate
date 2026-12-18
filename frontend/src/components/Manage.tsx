import { Link, useLocation } from 'react-router-dom';
import { Check, X, Trash2, Eye, Heart, MessageCircle, PenLine, Pause, Play } from 'lucide-react';
import type { Item } from '../types';
import { api, errorOf, fmt, price, statuses } from '../services/api';
import { useSession } from '../hooks/session';
import { place } from './Cards';
import { Empty } from './UI';

export function Metrics({ values }: { values: [string, number][] }) {
  return (
    <div className="metrics">
      {values.map(([label, n]) => (
        <div key={label}>
          <small>{label}</small>
          <b>{fmt(n)}</b>
        </div>
      ))}
    </div>
  );
}
export function Manage({ items, admin = false }: { items: Item[]; admin?: boolean }) {
  const { notify, refresh } = useSession(),
    loc = useLocation();
  async function action(p: Item, status: string) {
    const url = '/properties/' + p.id;
    let note = null;
    if (
      status === 'delete' &&
      !confirm('Удалить объект № ' + p.id + ', фотографии и обращения? Это действие нельзя отменить.')
    )
      return;
    if (status === 'rejected') {
      note = prompt('Почему объявление отклонено?');
      if (!note?.trim()) return;
    }
    try {
      if (status === 'delete') await api(url + '?version=' + p.revision, 'DELETE', {});
      else await api(url + '/status', 'PATCH', { status, note, revision: p.revision });
      refresh();
      notify('Изменения сохранены');
    } catch (e) {
      notify(errorOf(e));
    }
  }
  if (!items.length) return <Empty title="Здесь пока нет объявлений" />;
  return (
    <div className="manage">
      {items.map((p) => (
        <div key={p.id} className="manage-row">
          <div className="listing-row">
            <div className="row">
              <span className={'badge ' + p.status}>{statuses[p.status]}</span>
              <small>
                № {p.id} · {p.source === 'csv' ? 'CSV' : 'Продавец № ' + p.seller_id}
              </small>
            </div>
            <Link
              className="row-title"
              to={'/property/' + p.id}
              state={{ from: loc.pathname + loc.search }}
            >
              {p.title} · {price(p.price)}
            </Link>
            <small>{place(p)}</small>
            {p.note && <p className="warning">{p.note}</p>}
            <div className="row muted">
              <Eye size={15} />
              {p.views}
              <Heart size={15} />
              {p.likes}
              <MessageCircle size={15} />
              {p.inquiries}
            </div>
          </div>
          <div className="row actions">
            {admin && p.status !== 'published' && (
              <button className="btn" onClick={() => action(p, 'published')}>
                <Check size={15} />
                Одобрить
              </button>
            )}
            {admin && p.status !== 'rejected' && (
              <button className="btn outline" onClick={() => action(p, 'rejected')}>
                <X size={15} />
                Отклонить
              </button>
            )}
            {['published', 'pending'].includes(p.status) && (
              <button
                className="icon"
                title="Снять с публикации"
                aria-label="Снять с публикации"
                onClick={() => action(p, 'inactive')}
              >
                <Pause size={16} />
              </button>
            )}
            {!admin && p.status === 'inactive' && (
              <button className="btn outline" onClick={() => action(p, 'pending')}>
                <Play size={16} />
                На проверку
              </button>
            )}
            <Link aria-label="Изменить" title="Изменить" className="icon" to={'/edit/' + p.id}>
              <PenLine size={16} />
            </Link>
            <button
              className="icon danger"
              aria-label="Удалить"
              title="Удалить"
              onClick={() => action(p, 'delete')}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
