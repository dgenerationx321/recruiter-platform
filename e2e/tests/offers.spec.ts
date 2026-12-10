import { newId } from '@recruit/contracts';
import { expect, type Page, test } from '@playwright/test';
import {
  createLiveJob,
  createUser,
  db,
  setCandidateMethods,
  signInThroughUi,
  URLS,
  waitForMail,
} from '../support/stack';

async function signUp(page: Page, email: string) {
  await page.goto(`${URLS.candidate}/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  const code = (await waitForMail(email)).slice(0, 6);
  await page.getByLabel('6-digit code').fill(code);
  await expect(page).toHaveURL(`${URLS.candidate}/account`);
}

test.describe('Offers and joining', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a recruiter records the offer, its acceptance, the joining and the first check-in', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const job = await createLiveJob({
      title: `Data Engineer ${run}`,
      clientName: `Helix ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });

    const candidate = await browser.newPage();
    const email = `sana.${run}@example.com`;
    await signUp(candidate, email);
    await expect
      .poll(() => db().candidate.count({ where: { user: { email } } }), { timeout: 15_000 })
      .toBe(1);
    const profile = await db().candidate.findFirstOrThrow({
      where: { user: { email } },
      select: { id: true, orgId: true },
    });
    const appId = newId();
    const consentId = newId();
    await db().$transaction([
      db().application.create({
        data: {
          id: appId,
          orgId: profile.orgId,
          jobId: job.id,
          candidateId: profile.id,
          clientOrgId,
          source: 'applied',
          stage: 'interview',
          ownerRecruiterId: recruiter.id,
        },
      }),
      db().consent.create({
        data: {
          id: consentId,
          orgId: profile.orgId,
          candidateId: profile.id,
          applicationId: appId,
          clientOrgId,
          jobId: job.id,
          status: 'accepted',
          noticeVersion: 'share-with-client@1',
          requestedBy: recruiter.id,
        },
      }),
      db().submission.create({
        data: {
          id: newId(),
          orgId: profile.orgId,
          applicationId: appId,
          clientOrgId,
          jobId: job.id,
          candidateId: profile.id,
          submittedBy: recruiter.id,
          consentId,
          summary: 'Five years building data pipelines on Spark.',
          keyPoints: ['Spark'],
          clientStatus: 'shortlisted',
          decidedAt: new Date(),
        },
      }),
    ]);

    // ── Recruiter: offer, accepted, joined ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    await team.getByRole('button', { name: 'Record offer' }).click();
    const form = team.getByRole('dialog', { name: 'Record the offer' });
    await form.getByLabel('Offered CTC (lakhs a year)').fill('28.5');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(team.getByText('Offer recorded')).toBeVisible();
    await expect(team.getByText('₹28.5 L').first()).toBeVisible();

    await candidate.goto(`${URLS.candidate}/account/applications`);
    await expect(candidate.getByText('Offer received').first()).toBeVisible();
    await expect(candidate.getByText(/Offer: ₹28\.5 L a year/)).toBeVisible();

    await team.getByRole('button', { name: 'Accepted', exact: true }).click();
    await expect(team.getByText('Marked as accepted')).toBeVisible();
    await team.getByRole('button', { name: 'Joined', exact: true }).click();
    await team
      .getByRole('dialog', { name: 'Record the joining' })
      .getByRole('button', { name: 'Record joining' })
      .click();
    await expect(team.getByText('Joining recorded; the guarantee has started')).toBeVisible();
    await expect(team.getByText(/Replacement guarantee until/).first()).toBeVisible();

    // ── The day 1 check-in ──
    await team.getByRole('button', { name: 'Record', exact: true }).first().click();
    const check = team.getByRole('dialog', { name: 'Day 1 check-in' });
    await check.getByLabel('Note (optional)').fill('Settled in well; laptop sorted.');
    await check.getByRole('button', { name: 'Save check-in' }).click();
    await expect(team.getByText('Day 1 check-in recorded')).toBeVisible();
    await expect(team.getByText(/Settled in: Settled in well/)).toBeVisible();

    await candidate.reload();
    await expect(candidate.getByText(/You joined: ₹28\.5 L a year/)).toBeVisible();
  });
});
