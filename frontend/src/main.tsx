import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Menu, UserRound, Plus, X, MapPin, Globe, Moon, Sun, MessageCircle, ChevronDown } from 'lucide-react';
import '@fontsource-variable/manrope';
import 'leaflet/dist/leaflet.css';
import './styles/main.css';
import './styles/pages.css';
import './styles/mobile.css';
import './styles/market.css';

// Scrolling with a mouse wheel or trackpad over a focused number field must scroll
// the page, not silently change the number.
document.addEventListener(
  'wheel',
  (e) => {
    const el = e.target;
    if (el instanceof HTMLInputElement && el.type === 'number' && el === document.activeElement) el.blur();
  },
  { passive: true },
);
import { Session, useSession } from './hooks/session';
import { Guard, Empty, Loading, Dropdown } from './components/UI';
import { AskHost } from './components/Ask';
import { Presence } from './components/Presence';
import { CompareHost, CompareLink } from './components/Compare';
import { Catalog, About } from './pages/Catalog';
import { Auth } from './pages/Auth';
import { ApiError, useGet } from './services/api';
import { t, lang, langs, setLang, type Lang } from './i18n';
const PropertyPage = lazy(() => import('./pages/Property'));
const MapPage = lazy(() => import('./pages/MapPage'));
const Account = lazy(() => import('./pages/Account'));
const Editor = lazy(() => import('./pages/Editor'));
const Admin = lazy(() => import('./pages/Admin'));
const Business = lazy(() => import('./pages/Business'));
const Chats = lazy(() => import('./pages/Chats'));
const Compare = lazy(() => import('./pages/Compare'));
const Analytics = lazy(() => import('./pages/Analytics'));

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // The free backend host sleeps when idle and needs up to a minute to wake up.
      retry: (count, error) => count < 6 && (!(error instanceof ApiError) || error.status >= 500),
      retryDelay: (count) => Math.min(2000 * 2 ** count, 15000),
      refetchOnWindowFocus: true,
    },
  },
});
function Brand() {
  return (
    <Link to="/" className="brand">
      <img width="36" height="36" src="/brand.svg" alt="" />
      <span>
        Alma<b>Estate</b>
      </span>
    </Link>
  );
}
function ThemeSwitch() {
  const [dark, set] = useState(document.documentElement.dataset.theme === 'dark');
  function flip() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* ignore */
    }
    set(!dark);
  }
  const title = dark ? t('Светлая тема') : t('Тёмная тема');
  return (
    <button type="button" className="icon theme-btn" aria-label={title} title={title} onClick={flip}>
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
function ChatLink() {
  const { data, refetch } = useGet<{ unread: number }>('/chats/unread', true, 0);
  useEffect(() => {
    const timer = setInterval(() => void refetch(), 15000);
    return () => clearInterval(timer);
  }, [refetch]);
  const n = data?.unread || 0;
  return (
    <Link aria-label={t('Чаты')} title={t('Чаты')} className="icon chat-link" to="/chats">
      <MessageCircle size={20} />
      {n > 0 && <span className="chat-badge">{n > 99 ? '99+' : n}</span>}
    </Link>
  );
}
function LangSwitch() {
  return (
    <Dropdown
      className="lang"
      align="right"
      label={t('Язык')}
      icon={<Globe size={17} />}
      value={lang}
      onChange={(v) => setLang(v as Lang)}
      choices={langs.map((l) => ({
        value: l.code,
        label: l.name,
        short: l.label,
      }))}
    />
  );
}
/** Secondary pages live in a small "Ещё" menu (and in the footer). */
function More() {
  const [open, show] = useState(false),
    box = useRef<HTMLDivElement>(null),
    loc = useLocation();
  useEffect(() => show(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => box.current && !box.current.contains(e.target as Node) && show(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="dropdown more-menu" ref={box} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={'more-btn' + (['/business', '/about'].includes(loc.pathname) ? ' active' : '')}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => show(!open)}
        onKeyDown={(e) => e.key === 'Escape' && show(false)}
      >
        {t('Ещё')}
        <ChevronDown size={15} className={open ? 'flip' : ''} />
      </button>
      {open && (
        <ul className="area-menu dropdown-menu" role="menu">
          <li role="none">
            <Link role="menuitem" to="/business">
              {t('Для бизнеса')}
            </Link>
          </li>
          <li role="none">
            <Link role="menuitem" to="/about">
              {t('О проекте')}
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}
function Header() {
  const { user } = useSession(),
    [open, toggle] = useState(false),
    loc = useLocation();
  useEffect(() => {
    toggle(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <header className="site-header">
      <div className="wrap nav">
        <Brand />
        <nav className={open ? 'open' : ''} onClick={() => toggle(false)}>
          <NavLink to="/map">{t('Карта цен')}</NavLink>
          <NavLink to="/catalog">{t('Каталог')}</NavLink>
          <NavLink to="/analytics">{t('Аналитика')}</NavLink>
          <NavLink to="/compare" className="compare-link">
            <CompareLink />
          </NavLink>
          <NavLink to="/favorites">{t('Избранное')}</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">{t('Управление')}</NavLink>}
          {user?.role === 'seller' && <NavLink to="/seller">{t('Мои объекты')}</NavLink>}
          <More />
          <NavLink className="mobile-extra" to="/business">
            {t('Для бизнеса')}
          </NavLink>
          <NavLink className="mobile-extra" to="/about">
            {t('О проекте')}
          </NavLink>
          {user?.role !== 'admin' && (
            <Link className="mobile-sell" to="/sell">
              {t('Подать объявление')}
            </Link>
          )}
        </nav>
        <div className="row nav-actions">
          <LangSwitch />
          <ThemeSwitch />
          {user && user.role !== 'admin' && <ChatLink />}
          {user?.role !== 'admin' && (
            <Link className="btn outline add" to="/sell">
              <Plus size={18} />

              {t('Подать объявление')}
            </Link>
          )}
          <Link className="login" aria-label={user ? t('Мой профиль') : t('Войти')} to={user ? '/account' : '/auth'}>
            <UserRound size={19} />
            <span>{user?.name || t('Войти')}</span>
          </Link>
          <button aria-label={t('Меню')} aria-expanded={open} className="icon hamb" onClick={() => toggle(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
function App() {
  const loc = useLocation();
  return (
    <Session>
      <Header />
      <AskHost />
      <CompareHost />
      <Presence />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Catalog />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/about" element={<About />} />
          <Route path="/business" element={<Business />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/property/:id" element={<PropertyPage key={loc.pathname} />} />
          <Route
            path="/favorites"
            element={
              <Guard>
                <Catalog favorites />
              </Guard>
            }
          />
          {['/chats', '/chats/:id'].map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <Guard roles={['buyer', 'seller']}>
                  <Chats />
                </Guard>
              }
            />
          ))}
          <Route
            path="/account"
            element={
              <Guard>
                <Account />
              </Guard>
            }
          />
          <Route
            path="/seller"
            element={
              <Guard roles={['seller']}>
                <Account seller />
              </Guard>
            }
          />
          <Route
            path="/sell"
            element={
              <Guard roles={['seller']}>
                <Editor />
              </Guard>
            }
          />
          <Route
            path="/edit/:id"
            element={
              <Guard roles={['seller', 'admin']}>
                <Editor key={loc.pathname} />
              </Guard>
            }
          />
          <Route
            path="/admin"
            element={
              <Guard roles={['admin']}>
                <Admin />
              </Guard>
            }
          />
          <Route
            path="*"
            element={
              <Empty title={t('Страница не найдена')}>
                <Link className="btn" to="/">
                  {t('На главную')}
                </Link>
              </Empty>
            }
          />
        </Routes>
      </Suspense>
      {loc.pathname !== '/map' && (
        <footer>
          <div className="wrap row between">
            <Brand />
            <div className="row">
              <MapPin size={15} />

              {t('Алматы, Казахстан')}
            </div>
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a>
            <span className="row footer-links">
              <Link to="/about">{t('О проекте и источники')}</Link>
              <Link to="/business">{t('Для бизнеса')}</Link>
            </span>
          </div>
        </footer>
      )}
    </Session>
  );
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
