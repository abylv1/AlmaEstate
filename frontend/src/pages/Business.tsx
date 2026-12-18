import { Link } from 'react-router-dom';
import { Building2, ClipboardCheck, MessageSquareText, BarChart3, Plus, LayoutDashboard, LogIn } from 'lucide-react';
import { useSession } from '../hooks/session';

import { t } from '../i18n';
const perks = [
  {
    icon: Building2,
    title: t('Объекты на карте Алматы'),
    text: t('Ваше объявление появляется в каталоге и на карте рядом с объектами из базы, с районом и микрорайоном.'),
  },
  {
    icon: ClipboardCheck,
    title: t('Проверка перед публикацией'),
    text: t(
      'Администратор AlmaEstate проверяет каждое объявление. Если что-то не так, вы увидите причину и сможете исправить.',
    ),
  },
  {
    icon: MessageSquareText,
    title: t('Заявки покупателей'),
    text: t('Вопросы по объектам приходят в кабинет. Отвечайте и отмечайте обработанные заявки в одном месте.'),
  },
  {
    icon: BarChart3,
    title: t('Статистика'),
    text: t('В кабинете видно, сколько объектов опубликовано, на проверке и сколько раз их посмотрели.'),
  },
];

const steps = [
  t('Зарегистрируйтесь как продавец: имя, почта и телефон для связи.'),
  t('Добавьте объект: цена, площадь, комнаты, фото и точка на карте.'),
  t('Дождитесь проверки администратором, после неё объект появится в каталоге.'),
  t('Отвечайте на заявки покупателей и обновляйте статус объекта в кабинете.'),
];

export default function Business() {
  const { user } = useSession();
  const seller = user?.role === 'seller';
  return (
    <main className="wrap stack business">
      <section className="hero biz-hero">
        <div>
          <span className="biz-tag">{t('AlmaEstate для бизнеса')}</span>
          <h1>{t('Продавайте недвижимость в Алматы через AlmaEstate')}</h1>
          <p>{t('Для агентств, застройщиков, риелторов и собственников. Размещение и кабинет продавца бесплатны.')}</p>
          <div className="row biz-cta">
            {seller ? (
              <>
                <Link className="btn" to="/seller">
                  <LayoutDashboard size={17} />

                  {t('Открыть кабинет')}
                </Link>
                <Link className="btn outline" to="/sell">
                  <Plus size={17} />

                  {t('Добавить объект')}
                </Link>
              </>
            ) : user ? (
              <p className="biz-note">
                {t('Вы вошли как')} {user.role === 'admin' ? t('администратор') : t('покупатель')}
                {t('. Для кабинета продавца выйдите и зарегистрируйте аккаунт продавца.')}
              </p>
            ) : (
              <>
                <Link className="btn" to="/auth?mode=seller">
                  <Plus size={17} />

                  {t('Подключиться бесплатно')}
                </Link>
                <Link className="btn outline" to="/auth" state={{ from: '/seller' }}>
                  <LogIn size={17} />

                  {t('Войти в кабинет')}
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      <h2>{t('Что вы получаете')}</h2>
      <div className="biz-grid">
        {perks.map(({ icon: Icon, title, text }) => (
          <article key={title} className="biz-card">
            <Icon size={26} />
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>

      <h2>{t('Как это работает')}</h2>
      <ol className="biz-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <b>{i + 1}</b>
            <span>{s}</span>
          </li>
        ))}
      </ol>

      <div className="biz-bottom">
        <h2>{t('Готовы разместить первый объект?')}</h2>
        <Link className="btn" to={seller ? '/sell' : '/auth?mode=seller'}>
          {seller ? t('Добавить объект') : t('Зарегистрироваться как продавец')}
        </Link>
      </div>
    </main>
  );
}
