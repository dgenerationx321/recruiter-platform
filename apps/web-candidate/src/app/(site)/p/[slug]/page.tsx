import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SitePage } from '../../../../components/site-page';
import { getSitePage } from '../../../../lib/site-content';

type Params = Promise<{ slug: string }>;

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await getSitePage((await params).slug);
  return page ? { title: page.title } : { title: 'Page not found', robots: { index: false } };
}

/** FR-ADM-11: a page admins wrote in the CMS. */
export default async function Page({ params }: { params: Params }) {
  const page = await getSitePage((await params).slug);
  if (!page) notFound();
  return <SitePage page={page} />;
}
