import { useEffect, useState } from 'react';
import { IntlProvider, FormattedMessage } from 'react-intl';
import { Button } from 'react-aria-components';
import '@divyang/shared';
import enMessages from './i18n/en.json';
import hiMessages from './i18n/hi.json';

const MESSAGES = {
  en: enMessages,
  hi: hiMessages,
};

export function App({ initialLocale = 'en' }) {
  const [locale, setLocale] = useState(initialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <IntlProvider locale={locale} messages={MESSAGES[locale]} defaultLocale="en">
      <div className="min-h-screen bg-white text-slate-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-slate-900 focus:px-4 focus:py-3 focus:text-white"
        >
          <FormattedMessage id="app.skipToContent" />
        </a>

        <header className="border-b border-slate-200 px-4 py-4">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
            <span className="text-lg font-semibold">
              <FormattedMessage id="app.title" />
            </span>

            <nav aria-label={MESSAGES[locale]['app.languageLabel']} className="flex gap-2">
              <Button
                type="button"
                onPress={() => setLocale('en')}
                aria-pressed={locale === 'en'}
                className="min-h-11 min-w-11 rounded border border-slate-400 px-4 py-2 text-sm font-medium"
              >
                English
              </Button>
              <Button
                type="button"
                onPress={() => setLocale('hi')}
                aria-pressed={locale === 'hi'}
                lang="hi"
                className="min-h-11 min-w-11 rounded border border-slate-400 px-4 py-2 text-sm font-medium"
              >
                हिन्दी
              </Button>
            </nav>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-8">
          <h1 className="text-2xl font-bold tracking-tight">
            <FormattedMessage id="app.title" />
          </h1>
          <p className="mt-4 text-base text-slate-700">
            <FormattedMessage id="app.phase0Notice" />
          </p>
        </main>
      </div>
    </IntlProvider>
  );
}
