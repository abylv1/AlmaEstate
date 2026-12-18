import { FormEvent, useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Upload, Star, X, Send } from 'lucide-react';
import { useSession } from '../hooks/session';
import { api, errorOf, useGet, useOptions } from '../services/api';
import { Empty, Loading, Problem } from '../components/UI';
import { MiniMap } from '../components/Geo';
import type { Detail, Point } from '../types';

type Photo = { id?: number; file?: File; url: string };
const choices: Record<string, [string, string[]]> = {
  building: ['Тип дома', ['Монолитный', 'Кирпичный', 'Панельный', 'Каркасный', 'Другой']],
  renovation: [
    'Ремонт',
    ['Хороший', 'Свежий ремонт', 'Требует ремонта', 'Черновая отделка', 'Чистовая отделка'],
  ],
  furniture: ['Мебель', ['Полностью меблирована', 'Частично меблирована', 'Без мебели']],
  bathroom: ['Санузел', ['Совмещённый', 'Раздельный', 'Два и более']],
  mortgage: ['Ипотека', ['Возможна', 'Не предусмотрена', 'Уточнить у продавца']],
};
export default function Editor() {
  const { id } = useParams(),
    { user } = useSession();
  const { data, error } = useGet<Detail>('/properties/' + id, !!id, 0);
  if (error) return <Problem error={error} />;
  if (id && !data) return <Loading />;
  if (id && user?.role !== 'admin' && data?.seller_id !== user?.id)
    return <Empty title="Нет права редактирования" />;
  return <EditForm p={data} />;
}
function EditForm({ p }: { p?: Detail }) {
  const { user, notify, refresh } = useSession(),
    nav = useNavigate(),
    { data: options } = useOptions();
  const admin = user?.role === 'admin',
    required = p?.source !== 'csv';
  const back = admin ? '/admin?tab=properties' : '/seller';
  const [point, locate] = useState<Point | null>(p?.lat != null && p.lon != null ? [p.lat, p.lon] : null);
  const [district, setDistrict] = useState(p?.district || ''),
    [micro, setMicro] = useState(p?.microdistrict || '');
  const [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [photos, setPhotos] = useState<Photo[]>(p?.images || []);
  const [main, cover] = useState(0),
    urls = useRef<string[]>([]),
    counter = useRef(0);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  async function pick(pt: Point) {
    locate(pt);
    const current = ++counter.current;
    try {
      const info = await api<{ district: string | null; microdistrict: string | null }>(
        '/locate?lat=' + pt[0] + '&lon=' + pt[1],
      );
      if (current === counter.current) {
        setDistrict(info.district || '');
        setMicro(info.microdistrict || '');
      }
    } catch {
      notify('Укажите район и микрорайон вручную');
    }
  }
  function add(list: FileList | null) {
    if (!list) return;
    const files = Array.from(list);
    if (photos.length + files.length > 12) {
      notify('Максимум 12 фотографий');
      return;
    }
    if (
      files.some(
        (f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 8 * 1024 * 1024,
      )
    ) {
      notify('Только JPEG, PNG и WebP до 8 МБ');
      return;
    }
    setPhotos([
      ...photos,
      ...files.map((file) => {
        const url = URL.createObjectURL(file);
        urls.current.push(url);
        return { file, url };
      }),
    ]);
  }
  function remove(i: number) {
    if (photos[i].file) URL.revokeObjectURL(photos[i].url);
    setPhotos(photos.filter((_, n) => i !== n));
    cover(main === i ? 0 : main > i ? main - 1 : main);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    fail('');
    if (!point) {
      fail('Отметьте квартиру на карте');
      return;
    }
    if (required && !photos.length) {
      fail('Добавьте фотографию квартиры');
      return;
    }
    const values = new FormData(e.currentTarget);
    const fields = [
      'title',
      'description',
      'price',
      'rooms',
      'area',
      'floor',
      'floors',
      'year',
      'district',
      'microdistrict',
      'address',
      ...Object.keys(choices),
    ];
    const raw = Object.fromEntries(fields.map((k) => [k, values.get(k)]));
    const payload = {
      ...Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v || null])),
      lat: point[0],
      lon: point[1],
      keep: photos.filter((a) => a.id).map((a) => a.id),
      main,
      revision: p?.revision,
    };
    const form = new FormData();
    form.append('payload', JSON.stringify(payload));
    for (const photo of photos) if (photo.file) form.append('files', photo.file);
    wait(true);
    try {
      await api(p ? '/properties/' + p.id : '/properties', p ? 'PUT' : 'POST', form);
      refresh();
      notify(admin ? 'Изменения сохранены' : 'Отправлено на проверку');
      nav(back);
    } catch (err) {
      fail(errorOf(err));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="wrap editor narrow stack">
      <Link className="link" to={back}>
        <ArrowLeft size={17} />К объявлениям
      </Link>
      <h1>{p ? 'Редактирование № ' + p.id : 'Подать объявление'}</h1>
      <form className="stack" onSubmit={submit}>
        <section className="surface stack">
          <h2>О квартире</h2>
          <label>
            Заголовок
            <input
              required
              name="title"
              minLength={4}
              maxLength={160}
              defaultValue={p?.title}
              placeholder="Например, светлая квартира у парка"
            />
          </label>
          <label>
            Описание
            <textarea
              name="description"
              required={required}
              rows={5}
              maxLength={6000}
              defaultValue={p?.description || ''}
            />
          </label>
          <div className="fields">
            {(
              [
                ['price', 'Цена, ₸', 10000000000000],
                ['area', 'Площадь, м²', 100000],
                ['rooms', 'Комнат', 100],
                ['year', 'Год постройки', new Date().getFullYear() + 10],
                ['floor', 'Этаж', 300],
                ['floors', 'Этажность дома', 300],
              ] as const
            ).map(([k, title, max], i) => (
              <label key={k}>
                {title}
                <input
                  required={required || i < 3}
                  type="number"
                  name={k}
                  min={k === 'year' ? 1800 : k === 'area' ? 0.01 : 1}
                  max={max}
                  step={k === 'area' ? 'any' : 1}
                  defaultValue={p?.[k] ?? ''}
                />
              </label>
            ))}
            {Object.entries(choices).map(([k, [title, items]]) => {
              const value = (p?.[k as keyof Detail] as string) || '';
              return (
                <label key={k}>
                  {title}
                  <select required={required} name={k} defaultValue={value}>
                    <option value="">Выберите</option>
                    {[...new Set([...items, value])].filter(Boolean).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </section>
        <section className="surface stack">
          <h2>Местоположение</h2>
          <p>Нажмите на карту или перетащите метку. Проверьте район и микрорайон.</p>
          <MiniMap value={point} pick={pick} />
          {point && (
            <small>
              {point[0]} · {point[1]}
            </small>
          )}
          <div className="fields">
            <label>
              Район
              <select
                required={required}
                name="district"
                value={district}
                onChange={(e) => {
                  counter.current++;
                  setDistrict(e.target.value);
                  setMicro('');
                }}
              >
                <option value="">Не указан</option>
                {options?.districts.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              Микрорайон
              <input
                name="microdistrict"
                list="micro"
                required={required}
                maxLength={100}
                value={micro}
                onChange={(e) => {
                  counter.current++;
                  setMicro(e.target.value);
                }}
              />
              <datalist id="micro">
                {options?.microdistricts
                  .filter(([d]) => d === district)
                  .map(([, m]) => (
                    <option key={m}>{m}</option>
                  ))}
              </datalist>
            </label>
          </div>
          <label>
            Адрес, если хотите его показать
            <input name="address" maxLength={220} defaultValue={p?.address || ''} />
          </label>
        </section>
        <section className="surface stack">
          <h2>Фотографии</h2>
          <p>Загрузите до 12 снимков квартиры. Звёздочкой отметьте обложку.</p>
          <label className="drop">
            <Upload />
            Выбрать фотографии<small>JPEG, PNG или WebP до 8 МБ каждый, до 24 Мп</small>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                add(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <div className="uploads">
            {photos.map((ph, i) => (
              <div key={ph.url}>
                <img src={ph.url} alt={'Фото ' + (i + 1)} />
                <button
                  className="icon"
                  type="button"
                  aria-label={'Удалить фото ' + (i + 1)}
                  onClick={() => remove(i)}
                >
                  <X size={17} />
                </button>
                <button
                  className="icon"
                  type="button"
                  aria-label={'Обложка ' + (i + 1)}
                  onClick={() => cover(i)}
                  aria-pressed={main === i}
                >
                  <Star fill={main === i ? 'currentColor' : 'none'} size={17} />
                </button>
              </div>
            ))}
          </div>
        </section>
        {error && <Problem error={error} />}
        <div className="row between">
          {!admin && <small>После изменений объявление проходит проверку.</small>}
          <button className="btn" disabled={busy}>
            <Send size={17} />
            {busy ? 'Сохраняем…' : admin ? 'Сохранить' : 'Отправить на проверку'}
          </button>
        </div>
      </form>
    </main>
  );
}
