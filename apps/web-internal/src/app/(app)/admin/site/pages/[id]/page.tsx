'use client';

import { SitePageEditor } from '@recruit/jobs-ui';
import { useParams, useSearchParams } from 'next/navigation';

export default function SitePageEditPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  return (
    <SitePageEditor
      id={id}
      basePath="/admin/site/pages"
      suggested={{
        slug: search.get('slug') ?? undefined,
        title: search.get('title') ?? undefined,
      }}
    />
  );
}
