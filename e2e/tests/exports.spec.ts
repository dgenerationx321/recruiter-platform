import { newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import { createLiveJob, createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Exports', () => {
  test('a recruiter exports a pipeline to Excel and finds it under their exports', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const title = `Staff Nurse ${run}`;
    const job = await createLiveJob({
      title,
      clientName: `Lumen ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId, orgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });
    for (const name of [`Meera Pillai ${run}`, `Anil Das ${run}`]) {
      const candidateId = newId();
      await db().candidate.create({
        data: { id: candidateId, orgId, fullName: name, source: 'manual' },
      });
      await db().application.create({
        data: {
          id: newId(),
          orgId,
          jobId: job.id,
          candidateId,
          clientOrgId,
          source: 'sourced',
          stage: 'new',
          ownerRecruiterId: recruiter.id,
        },
      });
    }

    await signInThroughUi(page, URLS.internal, recruiter);
    await page.goto(`${URLS.internal}/jobs/${job.id}/pipeline`);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Export to Excel' }).click();
    await expect(page.getByRole('button', { name: 'Download (2 rows)' })).toBeVisible({
      timeout: 30_000,
    });

    await page.goto(`${URLS.internal}/account/security`);
    const card = page.getByRole('listitem').filter({ hasText: `Pipeline: ${title}` });
    await expect(card.getByText('Ready')).toBeVisible();
    await expect(card.getByRole('button', { name: `Download Pipeline: ${title}` })).toBeVisible();
  });
});
