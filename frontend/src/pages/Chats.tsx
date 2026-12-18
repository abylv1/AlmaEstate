import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  EllipsisVertical,
  MessagesSquare,
  SendHorizontal,
  Trash2,
} from 'lucide-react';
import { api, errorOf, useGet } from '../services/api';
import { useSession } from '../hooks/session';
import { Empty, Loading, Problem } from '../components/UI';
import { confirmAsk } from '../components/Ask';
import { t, locale } from '../i18n';
import type { ChatMessage, ChatSummary, ChatThread } from '../types';

const time = (s: string) =>
  new Date(s).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' });
const day = (s: string) =>
  new Date(s).toLocaleDateString(locale, { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' });
function stamp(s: string) {
  const d = new Date(s);
  return Date.now() - d.getTime() < 20 * 3600 * 1000 ? time(s) : day(s);
}
/** «в сети» or «был(-а) сегодня в 14:05», measured against the server clock. */
function presence(seen: string | null, serverNow: string) {
  if (!seen) return '';
  const ago = new Date(serverNow).getTime() - new Date(seen).getTime();
  if (ago < 100 * 1000) return t('в сети');
  const key = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' });
  const today = new Date(serverNow),
    yesterday = new Date(today.getTime() - 86400000),
    at = key(new Date(seen));
  if (at === key(today)) return t('был(-а) сегодня в') + ' ' + time(seen);
  if (at === key(yesterday)) return t('был(-а) вчера в') + ' ' + time(seen);
  return t('был(-а)') + ' ' + day(seen);
}
function preview(m: ChatMessage | null) {
  if (!m) return t('Нет сообщений');
  if (m.deleted) return t('Сообщение удалено');
  return (m.mine ? t('Вы: ') : '') + m.text;
}

export default function Chats() {
  const { id } = useParams();
  const { data, error, refetch } = useGet<ChatSummary[]>('/chats', true, 0);
  useEffect(() => {
    const timer = setInterval(() => void refetch(), 8000);
    return () => clearInterval(timer);
  }, [refetch]);
  const open = id ? Number(id) : null;
  return (
    <main className={'wrap chats' + (open ? ' has-open' : '')}>
      <aside className="chat-list surface">
        <h1>{t('Чаты')}</h1>
        {error ? (
          <Problem error={error} />
        ) : !data ? (
          <Loading />
        ) : !data.length ? (
          <div className="chat-empty">
            <MessagesSquare size={30} />
            <p>{t('Здесь появятся переписки с продавцами и покупателями.')}</p>
            <Link className="btn" to="/catalog">
              {t('Выбрать квартиру')}
            </Link>
          </div>
        ) : (
          <ul>
            {data.map((c) => (
              <li key={c.id}>
                <Link to={'/chats/' + c.id} className={'chat-item' + (c.id === open ? ' on' : '')}>
                  <span className="chat-cover">
                    {c.cover ? <img src={c.cover} alt="" /> : <MessagesSquare size={20} />}
                  </span>
                  <span className="chat-meta">
                    <span className="row between">
                      <b>{c.peer || t('Пользователь')}</b>
                      <small>{stamp(c.last?.created_at || c.updated_at)}</small>
                    </span>
                    <small className="chat-title">
                      {c.role === 'seller' ? t('Покупатель') : t('Продавец')} · {t(c.title)}
                    </small>
                    <span className="row between">
                      <span className={'chat-preview' + (c.last?.deleted ? ' gone' : '')}>{preview(c.last)}</span>
                      {c.unread > 0 && <span className="chat-badge">{c.unread}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className="chat-pane surface">
        {open ? (
          <Thread key={open} id={open} />
        ) : (
          <div className="chat-empty">
            <MessagesSquare size={34} />
            <p>{t('Выберите чат слева')}</p>
          </div>
        )}
      </section>
    </main>
  );
}

function Thread({ id }: { id: number }) {
  const { notify } = useSession(),
    nav = useNavigate(),
    client = useQueryClient();
  const { data, error, refetch } = useGet<ChatThread>('/chats/' + id, true, 0);
  const [text, setText] = useState(''),
    [busy, wait] = useState(false),
    [menu, toggle] = useState(false);
  const end = useRef<HTMLDivElement>(null),
    count = data?.messages.length || 0;
  // Poll for new messages while the chat is open.
  useEffect(() => {
    const timer = setInterval(() => void refetch(), 4000);
    return () => clearInterval(timer);
  }, [refetch]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  useEffect(() => {
    void client.invalidateQueries({ queryKey: ['/chats'] });
    void client.invalidateQueries({ queryKey: ['/chats/unread'] });
  }, [data?.messages.at(-1)?.id]);
  async function send(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    wait(true);
    try {
      await api('/chats/' + id + '/messages', 'POST', { text: body });
      setText('');
      await refetch();
    } catch (err) {
      notify(errorOf(err));
    } finally {
      wait(false);
    }
  }
  async function remove(m: ChatMessage) {
    if (
      !(await confirmAsk({
        title: t('Удалить сообщение у всех?'),
        text: t('Собеседник увидит «Сообщение удалено».'),
        ok: t('Удалить'),
        danger: true,
      }))
    )
      return;
    try {
      await api('/chats/' + id + '/messages/' + m.id, 'DELETE', {});
      await refetch();
    } catch (err) {
      notify(errorOf(err));
    }
  }
  async function clear() {
    toggle(false);
    if (
      !(await confirmAsk({
        title: t('Очистить чат?'),
        text: t('Сообщения исчезнут только у вас. Когда чат очистят оба, переписка удалится навсегда.'),
        ok: t('Очистить'),
        danger: true,
      }))
    )
      return;
    try {
      const res = await api<{ removed: boolean }>('/chats/' + id + '/clear', 'POST', {});
      notify(t('Чат очищен'));
      void client.invalidateQueries({ queryKey: ['/chats'] });
      if (res.removed) nav('/chats');
      else await refetch();
    } catch (err) {
      notify(errorOf(err));
    }
  }
  if (error) return <Problem error={error} />;
  if (!data) return <Loading />;
  const c = data.chat;
  let lastDay = '';
  return (
    <>
      <header className="chat-head">
        <Link className="icon chat-back" to="/chats" aria-label={t('Назад')}>
          <ArrowLeft size={19} />
        </Link>
        <div className="chat-who">
          <b>{c.peer || t('Пользователь')}</b>
          {data.peer_seen && (
            <small className={'chat-presence' + (presence(data.peer_seen, data.now) === t('в сети') ? ' online' : '')}>
              {presence(data.peer_seen, data.now)}
            </small>
          )}
          {c.property_id ? (
            <Link to={'/property/' + c.property_id} className="chat-title">
              {t(c.title)}
            </Link>
          ) : (
            <small className="chat-title">{t(c.title)}</small>
          )}
        </div>
        <div className="chat-menu">
          <button className="icon" aria-label={t('Меню')} aria-expanded={menu} onClick={() => toggle(!menu)}>
            <EllipsisVertical size={19} />
          </button>
          {menu && (
            <ul className="area-menu dropdown-menu right">
              <li onClick={clear}>
                <Trash2 size={16} /> {t('Очистить чат')}
              </li>
            </ul>
          )}
        </div>
      </header>
      <div className="chat-body">
        {!data.messages.length && <p className="chat-hint">{t('Напишите первое сообщение.')}</p>}
        {data.messages.map((m) => {
          const d = day(m.created_at),
            sep = d !== lastDay;
          lastDay = d;
          return (
            <div key={m.id} className="chat-row-wrap">
              {sep && <div className="chat-day">{d}</div>}
              <div className={'bubble' + (m.mine ? ' mine' : '') + (m.deleted ? ' gone' : '')}>
                {m.deleted ? (
                  <span className="gone-text">
                    <Ban size={14} /> {m.mine ? t('Вы удалили это сообщение') : t('Сообщение удалено')}
                  </span>
                ) : (
                  <span className="multiline">{m.text}</span>
                )}
                <span className="bubble-time">
                  {time(m.created_at)}
                  {m.mine &&
                    !m.deleted &&
                    (m.id <= data.peer_read_id ? <CheckCheck size={14} className="read" /> : <Check size={14} />)}
                </span>
                {m.mine && !m.deleted && (
                  <button className="bubble-del" aria-label={t('Удалить сообщение')} onClick={() => remove(m)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <textarea
          rows={1}
          maxLength={2000}
          value={text}
          placeholder={t('Сообщение')}
          aria-label={t('Сообщение')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="btn send" disabled={busy || !text.trim()} aria-label={t('Отправить')}>
          <SendHorizontal size={19} />
        </button>
      </form>
    </>
  );
}
