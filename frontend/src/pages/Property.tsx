import { useState, useEffect, FormEvent, useRef } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  MapPin,
  Share2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Phone,
  Flag,
  MessageCircle,
  ArrowLeft,
  UserRound,
  PenLine,
  X,
} from 'lucide-react';
import { api, errorOf, price, fmt, useGet, when, statuses } from '../services/api';
import { useSession } from '../hooks/session';
import { Grid, MapArt, Like, Source, place } from '../components/Cards';
import { Problem, Loading, Modal } from '../components/UI';
import { MiniMap } from '../components/Geo';
import { CompareButton } from '../components/Compare';
import { MarketBox, known } from '../components/Market';
import { NearbyBlock } from '../components/Nearby';
import type { Detail } from '../types';

import { t } from '../i18n';
function Gallery({ p }: { p: Detail }) {
  const [selected, show] = useState(0);
  const overlay = useRef<HTMLDialogElement>(null);
  const len = p.images.length;
  function turn(step: number) {
    show((s) => (s + step + len) % len);
  }
  if (!len)
    return (
      <div className="gallery">
        <MapArt item={p} large />
      </div>
    );
  function controls() {
    return (
      len > 1 && (
        <>
          <button className="icon prev" aria-label={t('Предыдущее фото')} onClick={() => turn(-1)}>
            <ChevronLeft />
          </button>
          <button className="icon next" aria-label={t('Следующее фото')} onClick={() => turn(1)}>
            <ChevronRight />
          </button>
          <span className="photo-note">
            {selected + 1} / {len}
          </span>
        </>
      )
    );
  }
  return (
    <div className="gallery">
      <div className="photo">
        <img
          key={selected}
          src={p.images[selected].url}
          alt={p.title + t(' · фото ') + (selected + 1)}
          onClick={() => overlay.current?.showModal()}
        />
        {controls()}
        <button
          className="icon fullscreen"
          aria-label={t('Развернуть фото')}
          onClick={() => overlay.current?.showModal()}
        >
          <Maximize2 size={18} />
        </button>
      </div>
      {len > 1 && (
        <div className="thumbs">
          {p.images.map((img, i) => (
            <button key={img.id} className={i === selected ? 'selected' : ''} onClick={() => show(i)}>
              <img src={img.url + '?small=true'} alt={t('Фото ') + (i + 1)} />
            </button>
          ))}
        </div>
      )}
      <dialog
        className="lightbox"
        ref={overlay}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') turn(1);
          if (e.key === 'ArrowLeft') turn(-1);
        }}
      >
        <img key={selected} src={p.images[selected].url} alt={t('Фото ') + (selected + 1)} />
        {controls()}
        <button className="icon fullscreen" onClick={() => overlay.current?.close()} aria-label={t('Закрыть')}>
          <X />
        </button>
      </dialog>
    </div>
  );
}

export default function PropertyPage() {
  const { id } = useParams(),
    { user, requireUser, notify } = useSession(),
    loc = useLocation(),
    nav = useNavigate();
  const { data: p, error } = useGet<Detail>('/properties/' + id, true, 0);
  const [mode, open] = useState<'reports' | 'inquiries' | 'profile' | 'share' | null>(null);
  const [busy, wait] = useState(false),
    [sendError, setSendError] = useState('');
  useEffect(() => {
    if (p?.status === 'published') void api('/properties/' + id + '/view', 'POST', {}).catch(() => {});
  }, [p?.id, p?.status]);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    setSendError('');
    try {
      await api('/properties/' + id + '/' + mode, 'POST', Object.fromEntries(new FormData(e.currentTarget)));
      notify(mode === 'reports' ? t('Жалоба отправлена на проверку') : t('Сообщение отправлено продавцу'));
      open(null);
    } catch (err) {
      setSendError(errorOf(err));
    } finally {
      wait(false);
    }
  }
  async function startChat() {
    if (!requireUser()) return;
    if (user?.role === 'admin') return notify(t('Администратор не участвует в переписке'));
    wait(true);
    try {
      const chat = await api<{ id: number }>('/chats', 'POST', { property_id: p?.id });
      nav('/chats/' + chat.id);
    } catch (err) {
      notify(errorOf(err));
    } finally {
      wait(false);
    }
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: p?.title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        notify(t('Ссылка скопирована'));
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') open('share');
    }
  }
  if (error)
    return (
      <main className="wrap stack">
        <Problem error={error} />
        <Link to="/catalog">{t('К каталогу')}</Link>
      </main>
    );
  if (!p) return <Loading />;
  const mine = user && (user.id === p.seller_id || user.role === 'admin');
  // Archive codes ("Код 2") have no confirmed dictionary: optional rows without a readable value are hidden.
  const details: [string, string | number | null, boolean?][] = [
    [t('Комнаты'), p.rooms],
    [t('Общая площадь'), fmt(p.area) + t(' м²')],
    [t('Этаж'), (p.floor || '—') + t(' из ') + (p.floors || '—')],
    [t('Год постройки'), p.year],
    [t('Тип дома'), known(p.building), true],
    [t('Ремонт'), known(p.renovation), true],
    [t('Мебель'), known(p.furniture), true],
    [t('Санузел'), known(p.bathroom), true],
    [t('Ипотека'), known(p.mortgage), true],
    [t('Район'), p.district],
    [t('Микрорайон'), p.microdistrict],
    [t('Адрес'), p.address, p.source === 'csv'],
  ];
  const back = loc.state?.from;
  return (
    <main className="wrap detail stack">
      <div className="row between">
        <Link className="link" to={back || '/catalog'}>
          <ArrowLeft size={17} />
          {back?.startsWith('/map')
            ? t('К карте')
            : back && !back.startsWith('/catalog') && back !== '/'
              ? t('Назад')
              : t('К каталогу')}
        </Link>
        <div className="row">
          <button className="btn outline" onClick={share}>
            <Share2 size={17} />

            {t('Поделиться')}
          </button>
          <CompareButton id={p.id} wide />
          <Like item={p} />
        </div>
      </div>
      <div className="row">
        <Source item={p} />
        <span className="muted">
          № {p.id} {p.source === 'seller' ? ' · ' + when(p.created_at) : t(' · запись ') + p.line}
        </span>
        {mine && (
          <>
            <span className={'badge ' + p.status}>{statuses[p.status]}</span>
            <Link className="link" to={'/edit/' + id}>
              <PenLine size={16} />

              {t('Изменить')}
            </Link>
          </>
        )}
      </div>
      <h1>{t(p.title)}</h1>
      <div className="place">
        <MapPin size={18} />
        {place(p)}
        {p.address ? ' · ' + p.address : ''}
      </div>
      <div className="detail-grid">
        <div className="stack detail-body">
          <Gallery p={p} />
          {(p.inconsistent || p.outside) && (
            <div className="warning">
              {p.inconsistent && t('В данных этаж выше этажности дома. ')}
              {p.outside && t('Координаты выходят за пределы зоны Алматы. ')}
              {t('Уточните сведения.')}
            </div>
          )}
          <h2>{t('Характеристики')}</h2>
          <dl className="facts">
            {details
              .filter(([, v, optional]) => v || !optional)
              .map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{v ? t(String(v)) : t('Не указано')}</dd>
                </div>
              ))}
          </dl>
          {p.description && (
            <>
              <h2>{t('Описание')}</h2>
              <p className="multiline">{p.description}</p>
            </>
          )}
          {p.lat != null && p.lon != null && (
            <>
              <h2>{t('Расположение')}</h2>
              <MiniMap value={[p.lat, p.lon]} ident={p.id} />
              <small>
                {t('Координаты ·')} {p.lat}, {p.lon}
              </small>
              <NearbyBlock id={p.id} />
            </>
          )}
          {p.original && (
            <details>
              <summary>{t('Исходная строка CSV')}</summary>
              <pre>{JSON.stringify(p.original, null, 2)}</pre>
            </details>
          )}
        </div>
        <aside className="surface price-box stack">
          <div>
            <h2>{price(p.price)}</h2>
            <p className="muted">
              {price(Math.round(p.price / p.area))} {t('за м²')}
            </p>
          </div>
          <MarketBox m={p.market} />
          <div className="traits">
            <span>
              {p.rooms}
              {t('-комн.')}
            </span>
            <span>
              {p.area} {t('м²')}
            </span>
            <span>
              {p.floor ?? '—'}/{p.floors ?? '—'} {t('этаж')}
            </span>
          </div>
          <hr />
          {p.seller ? (
            <>
              <button className="profile-link row" onClick={() => open('profile')}>
                <i className="avatar">
                  <UserRound />
                </i>
                <span>
                  {p.seller.name}
                  <small>{t('Профиль продавца')}</small>
                </span>
              </button>
              {p.seller.phone && (
                <a className="btn outline" href={'tel:' + p.seller.phone.replace(/[^+0-9]/g, '')}>
                  <Phone size={17} />
                  {p.seller.phone}
                </a>
              )}
              {p.seller.id !== user?.id && p.status === 'published' && (
                <button className="btn" onClick={startChat} disabled={busy}>
                  <MessageCircle size={17} />

                  {t('Написать продавцу')}
                </button>
              )}
            </>
          ) : (
            <>
              <b>{t('Архивное предложение')}</b>
              <p className="muted">
                {t(
                  'Запись из архива объявлений. Актуальность продажи не подтверждена, контактов и фотографий в архиве нет.',
                )}
              </p>
              <Link to="/catalog?source=seller" className="link">
                {t('Объявления от продавцов')} <ChevronRight size={16} />
              </Link>
            </>
          )}
          {p.note && <p className="warning">{p.note}</p>}
          {p.status === 'published' && (
            <button className="link muted" onClick={() => requireUser() && open('reports')}>
              <Flag size={15} />

              {t('Сообщить об ошибке')}
            </button>
          )}
        </aside>
      </div>
      {!!p.similar.length && (
        <>
          <h2>{t('Похожие квартиры')}</h2>
          <Grid items={p.similar} />
        </>
      )}
      {mode && (
        <Modal
          close={() => {
            open(null);
            setSendError('');
          }}
          title={
            {
              profile: t('Профиль продавца'),
              share: t('Ссылка на квартиру'),
              reports: t('Сообщить об ошибке'),
              inquiries: t('Написать продавцу'),
            }[mode]
          }
        >
          {mode === 'profile' ? (
            <div className="stack">
              <h3>{p.seller?.name}</h3>
              <p>{p.seller?.bio || t('Продавец на AlmaEstate')}</p>
              <p>{p.seller?.phone}</p>
              <Link className="btn" to={'/catalog?seller_id=' + p.seller_id}>
                {t('Объявления продавца')}
              </Link>
            </div>
          ) : mode === 'share' ? (
            <input readOnly onFocus={(e) => e.target.select()} value={location.href} />
          ) : (
            <form className="stack" onSubmit={send}>
              <label>
                {mode === 'reports' ? t('Опишите ошибку или причину жалобы') : t('Ваше сообщение')}
                <textarea name="message" required minLength={3} maxLength={1600} rows={5} />
              </label>
              {mode === 'inquiries' && <small>{t('Ответ появится в вашем профиле в разделе «Сообщения».')}</small>}
              {sendError && <Problem error={sendError} />}
              <button className="btn" disabled={busy}>
                {t('Отправить')}
              </button>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
