import { useState, useEffect, FormEvent, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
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
import type { Detail } from '../types';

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
          <button className="icon prev" aria-label="Предыдущее фото" onClick={() => turn(-1)}>
            <ChevronLeft />
          </button>
          <button className="icon next" aria-label="Следующее фото" onClick={() => turn(1)}>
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
          alt={p.title + ' · фото ' + (selected + 1)}
          onClick={() => overlay.current?.showModal()}
        />
        {controls()}
        <button
          className="icon fullscreen"
          aria-label="Развернуть фото"
          onClick={() => overlay.current?.showModal()}
        >
          <Maximize2 size={18} />
        </button>
      </div>
      {len > 1 && (
        <div className="thumbs">
          {p.images.map((img, i) => (
            <button key={img.id} className={i === selected ? 'selected' : ''} onClick={() => show(i)}>
              <img src={img.url + '?small=true'} alt={'Фото ' + (i + 1)} />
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
        <img key={selected} src={p.images[selected].url} alt={'Фото ' + (selected + 1)} />
        {controls()}
        <button className="icon fullscreen" onClick={() => overlay.current?.close()} aria-label="Закрыть">
          <X />
        </button>
      </dialog>
    </div>
  );
}

export default function PropertyPage() {
  const { id } = useParams(),
    { user, requireUser, notify } = useSession(),
    loc = useLocation();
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
      await api(
        '/properties/' + id + '/' + mode,
        'POST',
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      notify(mode === 'reports' ? 'Жалоба отправлена на проверку' : 'Сообщение отправлено продавцу');
      open(null);
    } catch (err) {
      setSendError(errorOf(err));
    } finally {
      wait(false);
    }
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: p?.title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        notify('Ссылка скопирована');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') open('share');
    }
  }
  if (error)
    return (
      <main className="wrap stack">
        <Problem error={error} />
        <Link to="/catalog">К каталогу</Link>
      </main>
    );
  if (!p) return <Loading />;
  const mine = user && (user.id === p.seller_id || user.role === 'admin');
  const details = [
    ['Комнаты', p.rooms],
    ['Общая площадь', fmt(p.area) + ' м²'],
    ['Этаж', (p.floor || '—') + ' из ' + (p.floors || '—')],
    ['Год постройки', p.year],
    ['Тип дома', p.building],
    ['Ремонт', p.renovation],
    ['Мебель', p.furniture],
    ['Санузел', p.bathroom],
    ['Ипотека', p.mortgage],
    ['Район', p.district],
    ['Микрорайон', p.microdistrict],
    ['Адрес', p.address],
    ...(p.source === 'csv'
      ? [
          ['Жилой комплекс', p.complex_code],
          ['Общежитие', p.dorm],
        ]
      : []),
  ];
  const back = loc.state?.from;
  return (
    <main className="wrap detail stack">
      <div className="row between">
        <Link className="link" to={back || '/catalog'}>
          <ArrowLeft size={17} />
          {back?.startsWith('/map')
            ? 'К карте'
            : back && !back.startsWith('/catalog') && back !== '/'
              ? 'Назад'
              : 'К каталогу'}
        </Link>
        <div className="row">
          <button className="btn outline" onClick={share}>
            <Share2 size={17} />
            Поделиться
          </button>
          <Like item={p} />
        </div>
      </div>
      <div className="row">
        <Source item={p} />
        <span className="muted">
          № {p.id} {p.source === 'seller' ? ' · ' + when(p.created_at) : ' · запись ' + p.line}
        </span>
        {mine && (
          <>
            <span className={'badge ' + p.status}>{statuses[p.status]}</span>
            <Link className="link" to={'/edit/' + id}>
              <PenLine size={16} />
              Изменить
            </Link>
          </>
        )}
      </div>
      <h1>{p.title}</h1>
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
              {p.inconsistent && 'В данных этаж выше этажности дома. '}
              {p.outside && 'Координаты выходят за пределы зоны Алматы. '}Уточните сведения.
            </div>
          )}
          <h2>Характеристики</h2>
          <dl className="facts">
            {details.map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{v || 'Не указано'}</dd>
              </div>
            ))}
          </dl>
          {p.source === 'csv' && (
            <small>Для части полей нет словаря значений. Коды показаны в исходном виде.</small>
          )}
          {p.description && (
            <>
              <h2>Описание</h2>
              <p className="multiline">{p.description}</p>
            </>
          )}
          {p.lat != null && p.lon != null && (
            <>
              <h2>Расположение</h2>
              <MiniMap value={[p.lat, p.lon]} ident={p.id} />
              <small>
                Координаты · {p.lat}, {p.lon}
              </small>
            </>
          )}
          {p.original && (
            <details>
              <summary>Исходная строка CSV</summary>
              <pre>{JSON.stringify(p.original, null, 2)}</pre>
            </details>
          )}
        </div>
        <aside className="surface price-box stack">
          <div>
            <h2>{price(p.price)}</h2>
            <p className="muted">{price(Math.round(p.price / p.area))} за м²</p>
          </div>
          <div className="traits">
            <span>{p.rooms}-комн.</span>
            <span>{p.area} м²</span>
            <span>
              {p.floor ?? '—'}/{p.floors ?? '—'} этаж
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
                  <small>Профиль продавца</small>
                </span>
              </button>
              {p.seller.phone && (
                <a className="btn outline" href={'tel:' + p.seller.phone.replace(/[^+0-9]/g, '')}>
                  <Phone size={17} />
                  {p.seller.phone}
                </a>
              )}
              {p.seller.id !== user?.id && p.status === 'published' && (
                <button className="btn" onClick={() => requireUser() && open('inquiries')}>
                  <MessageCircle size={17} />
                  Написать продавцу
                </button>
              )}
            </>
          ) : (
            <>
              <b>Данные для сравнения</b>
              <p className="muted">В исходном файле нет контактов и фотографий. Продажа не подтверждена.</p>
              <Link to="/catalog?source=seller" className="link">
                Объявления от продавцов <ChevronRight size={16} />
              </Link>
            </>
          )}
          {p.note && <p className="warning">{p.note}</p>}
          {p.status === 'published' && (
            <button className="link muted" onClick={() => requireUser() && open('reports')}>
              <Flag size={15} />
              Сообщить об ошибке
            </button>
          )}
        </aside>
      </div>
      {!!p.similar.length && (
        <>
          <h2>Похожие квартиры</h2>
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
              profile: 'Профиль продавца',
              share: 'Ссылка на квартиру',
              reports: 'Сообщить об ошибке',
              inquiries: 'Написать продавцу',
            }[mode]
          }
        >
          {mode === 'profile' ? (
            <div className="stack">
              <h3>{p.seller?.name}</h3>
              <p>{p.seller?.bio || 'Продавец на AlmaEstate'}</p>
              <p>{p.seller?.phone}</p>
              <Link className="btn" to={'/catalog?seller_id=' + p.seller_id}>
                Объявления продавца
              </Link>
            </div>
          ) : mode === 'share' ? (
            <input readOnly onFocus={(e) => e.target.select()} value={location.href} />
          ) : (
            <form className="stack" onSubmit={send}>
              <label>
                {mode === 'reports' ? 'Опишите ошибку или причину жалобы' : 'Ваше сообщение'}
                <textarea name="message" required minLength={3} maxLength={1600} rows={5} />
              </label>
              {mode === 'inquiries' && <small>Ответ появится в вашем профиле в разделе «Сообщения».</small>}
              {sendError && <Problem error={sendError} />}
              <button className="btn" disabled={busy}>
                Отправить
              </button>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
