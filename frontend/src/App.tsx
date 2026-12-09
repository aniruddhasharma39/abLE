import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Disclaimer } from './components/Disclaimer';

const HomePage = lazy(async () => ({
  default: function HomePage() {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="home-heading">
        <h1 id="home-heading">{t('home.heading')}</h1>
        <p>{t('home.subtitle')}</p>
      </section>
    );
  },
}));

const AccessibilityPage = lazy(async () => ({
  default: function AccessibilityPage() {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="a11y-heading">
        <h1 id="a11y-heading">{t('accessibility.heading')}</h1>
        <p>{t('accessibility.conformance')}</p>
        <p>{t('accessibility.feedback')}</p>
      </section>
    );
  },
}));

const LegalPage = lazy(async () => ({
  default: function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'grievance' }) {
    const { t } = useTranslation();
    return (
      <section aria-labelledby="legal-heading">
        <h1 id="legal-heading">{t(`legal.${kind}Heading`)}</h1>
        <p>{t(`legal.${kind}Body`)}</p>
      </section>
    );
  },
}));

type TextSize = 'normal' | 'large' | 'xlarge';

export function AppShell() {
  const { t, i18n } = useTranslation();
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    return typeof window !== 'undefined' && window.localStorage.getItem('divyang_theme') === 'high-contrast';
  });
  const [textSize, setTextSize] = useState<TextSize>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_text_size') : null;
    return saved === 'large' || saved === 'xlarge' ? saved : 'normal';
  });

  useEffect(() => {
    if (highContrast) {
      document.documentElement.setAttribute('data-theme', 'high-contrast');
      window.localStorage.setItem('divyang_theme', 'high-contrast');
    } else {
      document.documentElement.removeAttribute('data-theme');
      window.localStorage.setItem('divyang_theme', 'normal');
    }
  }, [highContrast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-text-size', textSize);
    window.localStorage.setItem('divyang_text_size', textSize);
  }, [textSize]);

  const toggleLanguage = () => {
    const nextLng = i18n.language === 'hi' ? 'en' : 'hi';
    void i18n.changeLanguage(nextLng);
  };

  return (
    <BrowserRouter>
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>
      <header>
        <nav className="nav-bar" aria-label={t('app.title')}>
          <div className="nav-links">
            <Link to="/">{t('nav.home')}</Link>
            <Link to="/accessibility">{t('nav.accessibility')}</Link>
          </div>
          <div className="nav-links">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={t('nav.languageLabel')}
            >
              {i18n.language === 'hi' ? t('nav.switchToEnglish') : t('nav.switchToHindi')}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((prev) => !prev)}
              aria-pressed={highContrast}
            >
              {t('nav.highContrast')}
            </button>
            <label htmlFor="text-size-select">{t('nav.textSizeLabel')}</label>
            <select
              id="text-size-select"
              value={textSize}
              onChange={(e) => setTextSize(e.target.value as TextSize)}
            >
              <option value="normal">{t('nav.textNormal')}</option>
              <option value="large">{t('nav.textLarge')}</option>
              <option value="xlarge">{t('nav.textXLarge')}</option>
            </select>
          </div>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1}>
        <Suspense fallback={<p>{t('app.loading')}</p>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/accessibility" element={<AccessibilityPage />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/grievance" element={<LegalPage kind="grievance" />} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <div className="footer-inner">
          <div className="footer-links">
            <Link to="/accessibility">{t('nav.accessibility')}</Link>
            <Link to="/terms">{t('footer.terms')}</Link>
            <Link to="/privacy">{t('footer.privacy')}</Link>
            <Link to="/grievance">{t('footer.grievance')}</Link>
          </div>
          <Disclaimer />
        </div>
      </footer>
    </BrowserRouter>
  );
}

export default AppShell;
