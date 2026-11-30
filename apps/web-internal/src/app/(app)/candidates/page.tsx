'use client';

import { useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';
import { CandidateSearch } from '@recruit/candidates-ui';

/** FR-REC-05: the candidate database. */
export default function CandidatesPage() {
  const canAdd = useCan('candidates.candidate.manage');
  const canImport = useCan('candidates.candidate.import');
  return (
    <>
      <PageHeading
        title="Candidates"
        description="Search everyone in our database by skills, experience, pay and location."
      />
      <CandidateSearch basePath="/candidates" canAdd={canAdd} canImport={canImport} />
    </>
  );
}
