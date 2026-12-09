import { useTranslation } from 'react-i18next';

export function Disclaimer() {
  const { t } = useTranslation();
  return (
    <aside className="disclaimer" aria-label={t('app.disclaimer')}>
      <p>{t('app.disclaimer')}</p>
      <p>{t('disclaimer.full')}</p>
    </aside>
  );
}
