'use client';

import {
  type Locale,
  LOCALE_COOKIE,
  LOCALE_NAME,
  LOCALES,
  type MessageKey,
  translate,
} from '@recruit/contracts';
import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useContext, useId } from 'react';

const LocaleContext = createContext<Locale>('en');

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/** `t('nav.jobs')` in the visitor's language. */
export function useT() {
  const locale = useContext(LocaleContext);
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars);
}

/** English ⇄ हिन्दी. Remembered for a year; the page re-renders in place. */
export function LocaleSwitcher() {
  const locale = useContext(LocaleContext);
  const router = useRouter();
  const t = useT();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {t('nav.language')}
      </label>
      <select
        id={id}
        value={locale}
        onChange={(e) => {
          document.cookie = `${LOCALE_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
        className="h-9 cursor-pointer rounded-md border bg-card px-2 text-sm"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} lang={l}>
            {LOCALE_NAME[l]}
          </option>
        ))}
      </select>
    </>
  );
}
