import { newId } from '@recruit/contracts';
import { expect, test } from '@playwright/test';
import { textPdf } from '../support/pdf';
import {
  createLiveJob,
  createUser,
  db,
  setCandidateMethods,
  URLS,
  waitForMail,
} from '../support/stack';

test.describe('Candidate offer', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a candidate accepts their offer and uploads a joining document', async ({ page }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const title = `Store Manager ${run}`;
    const job = await createLiveJob({
      title,
      clientName: `Lumen ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });

    const email = `meera.${run}@example.com`;
    await page.goto(`${URLS.candidate}/login`);
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('6-digit code').fill((await waitForMail(email)).slice(0, 6));
    await expect(page).toHaveURL(`${URLS.candidate}/account`);
    await expect
      .poll(() => db().candidate.count({ where: { user: { email } } }), { timeout: 15_000 })
      .toBe(1);
    const profile = await db().candidate.findFirstOrThrow({
      where: { user: { email } },
      select: { id: true, orgId: true },
    });
    const applicationId = newId();
    await db().application.create({
      data: {
        id: applicationId,
        orgId: profile.orgId,
        jobId: job.id,
        candidateId: profile.id,
        clientOrgId,
        source: 'applied',
        stage: 'offered',
        ownerRecruiterId: recruiter.id,
      },
    });
    await db().offer.create({
      data: {
        id: newId(),
        orgId: profile.orgId,
        applicationId,
        jobId: job.id,
        candidateId: profile.id,
        clientOrgId,
        offeredCtcPaise: 12_00_000_00n,
        offerDate: new Date(),
        createdBy: recruiter.id,
        createdByType: 'internal',
      },
    });

    await page.goto(`${URLS.candidate}/account/applications`);
    const offer = page.getByRole('region', { name: 'Your offer' });
    await expect(offer.getByText('Let us know your answer.')).toBeVisible();
    await offer.getByRole('button', { name: 'Accept offer' }).click();
    await expect(page.getByText('Offer accepted. Congratulations!')).toBeVisible();
    await expect(offer.getByRole('heading', { name: 'Documents for joining' })).toBeVisible();

    await offer.getByLabel('Document type').selectOption('id_proof');
    await offer.getByLabel('Choose a document').setInputFiles({
      name: 'pan.pdf',
      mimeType: 'application/pdf',
      buffer: textPdf(['PAN card']),
    });
    await expect(page.getByText('Document uploaded')).toBeVisible();
    const doc = offer.getByRole('listitem').filter({ hasText: /pan\.pdf/ });
    await expect(doc.getByText('ID proof (PAN, Aadhaar, passport)')).toBeVisible();
    await expect
      .poll(() => db().joiningDocument.count({ where: { candidateId: profile.id } }))
      .toBe(1);
  });
});
