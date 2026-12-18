import { Link, useLocation } from 'react-router-dom';
import { Check, X, Trash2, Eye, Heart, MessageCircle, PenLine, Pause, Play } from 'lucide-react';
import type { Item } from '../types';
import { api, errorOf, fmt, price, statuses } from '../services/api';
import { useSession } from '../hooks/session';
import { place } from './Cards';
import { Empty } from './UI';

import { confirmAsk, promptAsk } from './Ask';
import { t } from '../i18n';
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
      !(await confirmAsk({
        title: t('Удалить объявление?'),
        text: t('Удалить объект № ') + p.id + t(', фотографии и обращения? Это действие нельзя отменить.'),
        ok: t('Удалить'),
        danger: true,
      }))
    )
      return;
    if (status === 'rejected') {
      note = await promptAsk({
        title: t('Почему объявление отклонено?'),
        text: t('Продавец увидит эту причину и сможет исправить объявление.'),
        ok: t('Отклонить'),
        danger: true,
        input: { placeholder: t('Например, нет фото квартиры') },
      });
      if (!note?.trim()) return;
    }
    try {
      if (status === 'delete') await api(url + '?version=' + p.revision, 'DELETE', {});
      else await api(url + '/status', 'PATCH', { status, note, revision: p.revision });
      refresh();
      notify(t('Изменения сохранены'));
    } catch (e) {
      notify(errorOf(e));
    }
  }
  if (!items.length) return <Empty title={t('Здесь пока нет объявлений')} />;
  return (
    <div className="manage">
      {items.map((p) => (
        <div key={p.id} className="manage-row">
          <div className="listing-row">
            <div className="row">
              <span className={'badge ' + p.status}>{statuses[p.status]}</span>
              <small>
                № {p.id} · {p.source === 'csv' ? 'CSV' : t('Продавец № ') + p.seller_id}
              </small>
            </div>
            <Link className="row-title" to={'/property/' + p.id} state={{ from: loc.pathname + loc.search }}>
              {t(p.title)} · {price(p.price)}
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

                {t('Одобрить')}
              </button>
            )}
            {admin && p.status !== 'rejected' && (
              <button className="btn outline" onClick={() => action(p, 'rejected')}>
                <X size={15} />

                {t('Отклонить')}
              </button>
            )}
            {['published', 'pending'].includes(p.status) && (
              <button
                className="icon"
                title={t('Снять с публикации')}
                aria-label={t('Снять с публикации')}
                onClick={() => action(p, 'inactive')}
              >
                <Pause size={16} />
              </button>
            )}
            {!admin && p.status === 'inactive' && (
              <button className="btn outline" onClick={() => action(p, 'pending')}>
                <Play size={16} />

                {t('На проверку')}
              </button>
            )}
            <Link aria-label={t('Изменить')} title={t('Изменить')} className="icon" to={'/edit/' + p.id}>
              <PenLine size={16} />
            </Link>
            <button
              className="icon danger"
              aria-label={t('Удалить')}
              title={t('Удалить')}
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
