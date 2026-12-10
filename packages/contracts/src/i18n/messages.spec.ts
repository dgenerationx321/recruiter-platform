import { isLocale, LOCALES, translate } from './messages';

describe('messages', () => {
  it('has Hindi for the job board frame', () => {
    expect(translate('hi', 'nav.jobs')).toBe('नौकरियाँ');
    expect(translate('en', 'nav.jobs')).toBe('Jobs');
  });

  it('accepts only known languages', () => {
    expect(LOCALES.filter((l) => isLocale(l))).toEqual(['en', 'hi']);
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
