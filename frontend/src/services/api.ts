import { useQuery } from '@tanstack/react-query';
import type { Filters, Options } from '../types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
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
      typeof data?.detail === 'string' ? data.detail : 'Сервис временно недоступен',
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
export const clean = (f: Filters) =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v != null));
export const query = (f: Filters) => new URLSearchParams(clean(f)).toString();
export const href = (path: string, f: Filters) => path + (query(f) ? '?' + query(f) : '');
export const fmt = (n: number) => n.toLocaleString('ru-RU');
export const price = (n: number) => fmt(n) + ' ₸';
export const short = (n: number) => fmt(Math.round(n / 10000) / 100) + ' млн';
export const when = (s: string) =>
  new Date(s).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Almaty',
  });
export const statuses = {
  pending: 'На проверке',
  rejected: 'Отклонено',
  inactive: 'Снято',
  published: 'Опубликовано',
};
export const roles = { buyer: 'Покупатель', seller: 'Продавец', admin: 'Администратор' };
export const errorOf = (error: unknown) =>
  typeof error === 'string'
    ? error
    : error instanceof Error
      ? error.message
      : 'Не удалось выполнить действие';
