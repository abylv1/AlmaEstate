import { t } from '../i18n'; // Fixed citywide price-per-m² colour bands (KZT), as agreed in the project documents.
export type Band = { id: number; label: string; min: number; color: string };
export const bands: Band[] = [
  { id: 5, label: t('от 1 000 000'), min: 1_000_000, color: '#d7263d' },
  { id: 4, label: '700 000 – 999 999', min: 700_000, color: '#f2994a' },
  { id: 3, label: '500 000 – 699 999', min: 500_000, color: '#f2c94c' },
  { id: 2, label: '200 000 – 499 999', min: 200_000, color: '#27ae60' },
  { id: 1, label: t('до 200 000'), min: 0, color: '#2f80ed' },
];
export const perMeter = (price: number, area: number) => (area > 0 && price > 0 ? price / area : 0);
// 0 means "no area": shown in grey.
export const bandOf = (ppm: number) => (ppm > 0 ? bands.find((b) => ppm >= b.min)!.id : 0);
