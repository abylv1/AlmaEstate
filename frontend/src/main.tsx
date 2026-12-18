import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Heart, Menu, UserRound, Plus, X, MapPin } from 'lucide-react';
import '@fontsource-variable/manrope';
import 'leaflet/dist/leaflet.css';
import './styles/main.css';
import './styles/pages.css';
import './styles/mobile.css';

// Scrolling with a mouse wheel or trackpad over a focused number field must scroll
// the page, not silently change the number.
document.addEventListener(
  'wheel',
  (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'number' && t === document.activeElement) t.blur();
  },
  { passive: true },
);
import { Session, useSession } from './hooks/session';
import { Guard, Empty, Loading } from './components/UI';
import { Catalog, About } from './pages/Catalog';
import { Auth } from './pages/Auth';
import { ApiError } from './services/api';
const PropertyPage = lazy(() => import('./pages/Property'));
const MapPage = lazy(() => import('./pages/MapPage'));
const Account = lazy(() => import('./pages/Account'));
const Editor = lazy(() => import('./pages/Editor'));
const Admin = lazy(() => import('./pages/Admin'));
const Business = lazy(() => import('./pages/Business'));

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
function Header() {
  const { user } = useSession(),
    [open, toggle] = useState(false),
    loc = useLocation();
  useEffect(() => {
    toggle(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  return (
    <header>
      <div className="wrap nav">
        <Brand />
        <nav className={open ? 'open' : ''} onClick={() => toggle(false)}>
          <NavLink end to="/">
            Главная
          </NavLink>
          <NavLink to="/catalog">Каталог</NavLink>
          <NavLink to="/map">Карта</NavLink>
          <NavLink to="/business">Для бизнеса</NavLink>
          <NavLink to="/about">О проекте</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">Управление</NavLink>}
          {user?.role === 'seller' && <NavLink to="/seller">Мои объекты</NavLink>}
          {user?.role !== 'admin' && (
            <Link className="mobile-sell" to="/sell">
              Подать объявление
            </Link>
          )}
        </nav>
        <div className="row nav-actions">
          <Link aria-label="Избранное" className="icon" to="/favorites">
            <Heart size={21} />
          </Link>
          {user?.role !== 'admin' && (
            <Link className="btn add" to="/sell">
              <Plus size={18} />
              Подать объявление
            </Link>
          )}
          <Link
            className="login"
            aria-label={user ? 'Мой профиль' : 'Войти'}
            to={user ? '/account' : '/auth'}
          >
            <UserRound size={19} />
            <span>{user?.name || 'Войти'}</span>
          </Link>
          <button
            aria-label="Меню"
            aria-expanded={open}
            className="icon hamb"
            onClick={() => toggle(!open)}
          >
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
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Catalog />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/about" element={<About />} />
          <Route path="/business" element={<Business />} />
          <Route path="/map" element={<MapPage />} />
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
              <Empty title="Страница не найдена">
                <Link className="btn" to="/">
                  На главную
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
              Алматы, Казахстан
            </div>
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a>
            <Link to="/about">Источники данных</Link>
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
