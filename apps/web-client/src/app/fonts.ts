import { Newsreader, Source_Sans_3 } from 'next/font/google';

/** UI text. Variable font, self-hosted by next/font (no request to Google at runtime). */
export const sans = Source_Sans_3({
  subsets: ['latin'],
  variable: '--font-source-sans',
  display: 'swap',
});

/** Editorial serif, used only for large headlines on the sign-in showcase. */
export const display = Newsreader({
  subsets: ['latin'],
  variable: '--font-newsreader',
  weight: ['500'],
  display: 'swap',
});
