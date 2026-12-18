import { useContext, createContext, useState, useRef, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, useGet } from '../services/api';
import type { User } from '../types';
import { useNavigate, useLocation } from 'react-router-dom';
import { t } from '../i18n';
type State = {
  user: User | null;
  busy: boolean;
  notify: (s: string) => void;
  requireUser: (seller?: boolean) => boolean;
  refresh: (u?: User | null) => void;
  logout: () => Promise<void>;
};
const Context = createContext<State>(null!);
export const useSession = () => useContext(Context);
export function Session({ children }: { children: ReactNode }) {
  const me = useGet<User | null>('/auth/me', true, 30000);
  const [message, show] = useState(''),
    timer = useRef<number>(0);
  const nav = useNavigate(),
    loc = useLocation(),
    cache = useQueryClient();
  function notify(s: string) {
    show(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => show(''), 3200);
  }
  function refresh(u?: User | null) {
    if (u !== undefined) {
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== '/auth/me' });
      cache.setQueryData(['/auth/me'], u);
    }
    void cache.invalidateQueries();
  }
  function requireUser(seller = false) {
    if (me.data) return true;
    nav('/auth' + (seller ? '?mode=seller' : ''), {
      state: { from: seller ? '/sell' : loc.pathname + loc.search },
    });
    return false;
  }
  async function logout() {
    await api('/auth/logout', 'POST', {});
    refresh(null);
    nav('/');
    notify(t('Вы вышли из аккаунта'));
  }
  return (
    <Context.Provider value={{ user: me.data ?? null, busy: me.isLoading, notify, requireUser, refresh, logout }}>
      {children}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </Context.Provider>
  );
}
