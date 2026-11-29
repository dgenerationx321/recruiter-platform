'use client';

import { MastersManager } from '@recruit/admin-ui';
import { PageHeading } from '@recruit/auth-ui';
import { MasterTypeSchema } from '@recruit/contracts';
import { notFound, useParams } from 'next/navigation';

export default function MastersPage() {
  const params = useParams<{ type: string }>();
  const type = MasterTypeSchema.safeParse(params.type);
  if (!type.success) notFound();
  return (
    <>
      <PageHeading
        title="Master data"
        description="The shared lists behind every picker: skills, titles, industries, locations and reasons."
      />
      {/* Keyed so filters reset when switching type. */}
      <MastersManager key={type.data} type={type.data} />
    </>
  );
}
