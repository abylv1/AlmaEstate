import kk from './kk.json';
import en from './en.json';
import ru from './ru.json';

export type Lang = 'ru' | 'kk' | 'en';
export const langs: { code: Lang; label: string; name: string }[] = [
  { code: 'ru', label: 'Рус', name: 'Русский' },
  { code: 'kk', label: 'Қаз', name: 'Қазақша' },
  { code: 'en', label: 'Eng', name: 'English' },
];

const saved = (() => {
  try {
    return localStorage.getItem('lang');
  } catch {
    return null;
  }
})();
export const lang: Lang = saved === 'kk' || saved === 'en' ? saved : 'ru';
export const locale = lang === 'en' ? 'en-GB' : lang === 'kk' ? 'kk-KZ' : 'ru-RU';
// ru.json only tidies data values (microdistrict names); interface text is written in Russian.
const dict: Record<string, string> = lang === 'kk' ? kk : lang === 'en' ? en : ru;
/** Number format: Kazakh uses the same grouping as Russian (65 000 000). */
export const numberLocale = lang === 'en' ? 'en-GB' : 'ru-RU';
if (typeof document !== 'undefined') {
  document.documentElement.lang = lang;
  if (lang === 'kk') document.title = 'AlmaEstate · Алматыдағы пәтерлер';
  if (lang === 'en') document.title = 'AlmaEstate · Apartments in Almaty';
}

// Generated values from the CSV import ("Код 3", "2-комнатная квартира, 54 м²").
function pattern(s: string): string | undefined {
  if (lang === 'ru') return undefined;
  let m = s.match(/^Код (\d+)$/);
  if (m) return (lang === 'en' ? 'Code ' : 'Код ') + m[1];
  m = s.match(/^(\d+)-комнатная квартира, ([\d.,]+) м²$/);
  if (m) return lang === 'en' ? m[1] + '-room apartment, ' + m[2] + ' m²' : m[1] + ' бөлмелі пәтер, ' + m[2] + ' м²';
  m = s.match(/^Проверьте данные (.+)$/);
  if (m) return (lang === 'en' ? 'Check the field ' : 'Деректерді тексеріңіз: ') + m[1];
  m = s.match(/^Проверьте поле (.+)$/);
  if (m) return (lang === 'en' ? 'Check the field ' : 'Өрісті тексеріңіз: ') + m[1];
  return undefined;
}

/** Translate a Russian source string. Missing keys fall back to Russian. */
export function t(s: string): string {
  if (!s) return s;
  const key = s.trim();
  const hit = dict[key] ?? pattern(key);
  if (hit === undefined) return s;
  return s.slice(0, s.indexOf(key)) + hit + s.slice(s.indexOf(key) + key.length);
}

export function setLang(l: Lang) {
  if (l === lang) return;
  try {
    localStorage.setItem('lang', l);
  } catch {
    /* ignore */
  }
  location.reload();
}
