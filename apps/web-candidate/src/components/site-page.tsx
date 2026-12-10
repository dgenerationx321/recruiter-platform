import type { PublicCmsPage } from '@recruit/contracts';
import { JobDescription } from '@recruit/jobs-ui';

/** A CMS page: its title and the sanitised body (the API keeps formatting tags only). */
export function SitePage({ page }: { page: PublicCmsPage }) {
  const updated = new Date(page.updatedAt).toLocaleDateString('en-IN', { dateStyle: 'long' });
  return (
    <article className="mx-auto grid max-w-3xl gap-6 px-4 py-12 sm:px-6">
      <header className="grid gap-2">
        <h1 className="font-display text-4xl font-medium tracking-[-0.01em]">{page.title}</h1>
        <p className="text-sm text-muted-foreground">Last updated {updated}</p>
      </header>
      <JobDescription html={page.bodyHtml} />
    </article>
  );
}
