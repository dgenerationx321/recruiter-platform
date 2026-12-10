import { CmsHomeSchema, type PublicCmsPage, type PublicSiteContent } from '@recruit/contracts';
import { publicEnv } from '../env';

/** Seconds CMS content may be reused by the page cache (FR-ADM-11). */
const REVALIDATE = 60;

const EMPTY: PublicSiteContent = { home: CmsHomeSchema.parse({}), banners: [], footer: [] };

/** Home content, banners and footer links; the built-in defaults if the API is unreachable. */
export async function getSiteContent(): Promise<PublicSiteContent> {
  try {
    const res = await fetch(new URL('/public/site', publicEnv.NEXT_PUBLIC_API_URL), {
      headers: { accept: 'application/json' },
      next: { revalidate: REVALIDATE },
    });
    if (!res.ok) return EMPTY;
    return (await res.json()) as PublicSiteContent;
  } catch {
    return EMPTY;
  }
}

/** A published page, or null when there is none. */
export async function getSitePage(slug: string): Promise<PublicCmsPage | null> {
  try {
    const res = await fetch(
      new URL(`/public/site/pages/${encodeURIComponent(slug)}`, publicEnv.NEXT_PUBLIC_API_URL),
      { headers: { accept: 'application/json' }, next: { revalidate: REVALIDATE } },
    );
    if (!res.ok) return null;
    return (await res.json()) as PublicCmsPage;
  } catch {
    return null;
  }
}
