import { useQuery } from '@tanstack/react-query';
import type { Filters, Options } from '../types';

import { t, locale, numberLocale } from '../i18n';
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    signal,
    headers: {
      'X-Alma': '1',
      ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw new ApiError(
      typeof data?.detail === 'string' ? data.detail.split(' · ').map(t).join(' · ') : t('Сервис временно недоступен'),
      res.status,
    );
  return data;
}
export function useGet<T>(url: string, enabled = true, staleTime = 15000) {
  return useQuery<T>({
    queryKey: [url],
    queryFn: ({ signal }) => api<T>(url, 'GET', undefined, signal),
    enabled,
    staleTime,
  });
}
export const useOptions = () => useGet<Options>('/options', true, 60000);
export const clean = (f: Filters) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v != null));
export const query = (f: Filters) => new URLSearchParams(clean(f)).toString();
export const href = (path: string, f: Filters) => path + (query(f) ? '?' + query(f) : '');
export const fmt = (n: number) => n.toLocaleString(numberLocale);
export const price = (n: number) => fmt(n) + ' ₸';
export const short = (n: number) => fmt(Math.round(n / 10000) / 100) + t(' млн');
export const when = (s: string) =>
  new Date(s).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Almaty',
  });
export const statuses = {
  pending: t('На проверке'),
  rejected: t('Отклонено'),
  inactive: t('Снято'),
  published: t('Опубликовано'),
};
export const roles = { buyer: t('Покупатель'), seller: t('Продавец'), admin: t('Администратор') };
export const errorOf = (error: unknown) =>
  typeof error === 'string' ? error : error instanceof Error ? error.message : t('Не удалось выполнить действие');
