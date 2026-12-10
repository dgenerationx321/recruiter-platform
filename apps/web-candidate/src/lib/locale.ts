import { DEFAULT_LOCALE, isLocale, type Locale, LOCALE_COOKIE } from '@recruit/contracts';
import { cookies } from 'next/headers';

/** FR-PLT-10: the visitor's chosen language, from the cookie the switcher sets. */
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
