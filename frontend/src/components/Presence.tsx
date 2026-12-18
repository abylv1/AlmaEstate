import { useEffect } from 'react';
import { useSession } from '../hooks/session';

function ping(online: boolean) {
  // keepalive lets the «offline» signal leave even while the tab is closing.
  void fetch('/api/presence', {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'X-Alma': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ online }),
  }).catch(() => {});
}

/** Tells the server whether this user has the site open and visible («в сети»). */
export function Presence() {
  const { user } = useSession();
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let timer = 0;
    const start = () => {
      ping(true);
      clearInterval(timer);
      timer = window.setInterval(() => ping(true), 15000);
    };
    const stop = () => {
      clearInterval(timer);
      ping(false);
    };
    const change = () => (document.visibilityState === 'visible' ? start() : stop());
    change();
    document.addEventListener('visibilitychange', change);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', change);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', change);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', change);
    };
  }, [id]);
  return null;
}
