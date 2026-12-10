/**
 * FR-PLT-10: the UI is ready for more than one language. English is the source; Hindi covers
 * the public job board's frame (header, footer, home page, search). Each dictionary must have
 * every key, which TypeScript checks.
 */
export const LOCALES = ['en', 'hi'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'lang';

/** Each language named in itself, for the switcher. */
export const LOCALE_NAME: Record<Locale, string> = { en: 'English', hi: 'हिन्दी' };
/** For `<html lang>`. */
export const LOCALE_TAG: Record<Locale, string> = { en: 'en-IN', hi: 'hi-IN' };

export function isLocale(value: string | undefined | null): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? '');
}

const en = {
  'nav.jobs': 'Jobs',
  'nav.employers': 'For employers',
  'nav.account': 'My account',
  'nav.signIn': 'Sign in',
  'nav.signOut': 'Sign out',
  'nav.home': 'TalentBridge home',
  'nav.language': 'Language',
  'a11y.skip': 'Skip to content',
  'footer.hire': 'Hire with us',
  'footer.privacy': 'Privacy Notice',
  'footer.terms': 'Terms of Use',
  'home.headline': 'Jobs that fit you, and a clear answer every time.',
  'home.subline':
    'TalentBridge recruiters hire for leading employers across India. Create your profile once, apply in minutes and track every application.',
  'home.popular': 'Popular:',
  'home.latest': 'Latest jobs',
  'home.seeAll': 'See all jobs',
  'home.hiringNow': 'Hiring now',
  'home.why': 'Why TalentBridge',
  'home.point1.title': 'Know where you stand',
  'home.point1.body': 'Every application shows its stage, from screening to interview.',
  'home.point2.title': 'Hear back faster',
  'home.point2.body': 'Recruiters review your profile and tell you what happens next.',
  'home.point3.title': 'Your data, your call',
  'home.point3.body': 'Employers see your profile only after you agree to share it.',
  'home.profile.title': 'Let recruiters find you',
  'home.profile.body':
    'Upload your resume once. We read it, you check it, and matching jobs come to you.',
  'home.profile.cta': 'Create your profile',
  'search.label': 'Search jobs',
  'search.keywords': 'Job title, skill or company',
  'search.keywordsPlaceholder': 'Job title, skill or keyword',
  'search.place': 'City or state',
  'search.submit': 'Search',
} as const;

export type MessageKey = keyof typeof en;

const hi: Record<MessageKey, string> = {
  'nav.jobs': 'नौकरियाँ',
  'nav.employers': 'नियोक्ताओं के लिए',
  'nav.account': 'मेरा खाता',
  'nav.signIn': 'साइन इन करें',
  'nav.signOut': 'साइन आउट करें',
  'nav.home': 'TalentBridge होम',
  'nav.language': 'भाषा',
  'a11y.skip': 'मुख्य सामग्री पर जाएँ',
  'footer.hire': 'हमारे साथ भर्ती करें',
  'footer.privacy': 'गोपनीयता सूचना',
  'footer.terms': 'उपयोग की शर्तें',
  'home.headline': 'आपके लिए सही नौकरियाँ, और हर बार साफ़ जवाब।',
  'home.subline':
    'TalentBridge के रिक्रूटर पूरे भारत की प्रमुख कंपनियों के लिए भर्ती करते हैं। एक बार प्रोफ़ाइल बनाएँ, मिनटों में आवेदन करें और हर आवेदन की स्थिति देखें।',
  'home.popular': 'लोकप्रिय:',
  'home.latest': 'नई नौकरियाँ',
  'home.seeAll': 'सभी नौकरियाँ देखें',
  'home.hiringNow': 'अभी भर्ती कर रहे हैं',
  'home.why': 'TalentBridge क्यों',
  'home.point1.title': 'जानें आप कहाँ हैं',
  'home.point1.body': 'हर आवेदन का चरण दिखता है, स्क्रीनिंग से इंटरव्यू तक।',
  'home.point2.title': 'जल्दी जवाब पाएँ',
  'home.point2.body': 'रिक्रूटर आपकी प्रोफ़ाइल देखते हैं और बताते हैं कि आगे क्या होगा।',
  'home.point3.title': 'आपका डेटा, आपका फ़ैसला',
  'home.point3.body': 'कंपनियाँ आपकी प्रोफ़ाइल तभी देखती हैं जब आप साझा करने की अनुमति दें।',
  'home.profile.title': 'रिक्रूटर आपको ढूँढें',
  'home.profile.body':
    'अपना रिज़्यूमे एक बार अपलोड करें। हम उसे पढ़ते हैं, आप जाँचते हैं, और मिलती-जुलती नौकरियाँ आप तक आती हैं।',
  'home.profile.cta': 'अपनी प्रोफ़ाइल बनाएँ',
  'search.label': 'नौकरियाँ खोजें',
  'search.keywords': 'पद, कौशल या कंपनी',
  'search.keywordsPlaceholder': 'पद, कौशल या कीवर्ड',
  'search.place': 'शहर या राज्य',
  'search.submit': 'खोजें',
};

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { en, hi };

/** The message in a language, with `{name}` placeholders filled. Falls back to English. */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars: Record<string, string | number> = {},
): string {
  const text = DICTIONARIES[locale][key] ?? en[key];
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}
