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

test.describe('Conversations', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a candidate asks a question and the recruiter answers from the drawer', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const job = await createLiveJob({
      title: `Platform Engineer ${run}`,
      clientName: `Orbit ${run}`,
      recruiterId: recruiter.id,
    });
    const { clientOrgId } = await db().job.findUniqueOrThrow({ where: { id: job.id } });

    const candidate = await browser.newPage();
    const email = `dev.${run}@example.com`;
    await signUp(candidate, email);
    await expect
      .poll(() => db().candidate.count({ where: { user: { email } } }), { timeout: 15_000 })
      .toBe(1);
    const profile = await db().candidate.findFirstOrThrow({
      where: { user: { email } },
      select: { id: true, orgId: true },
    });
    const appId = newId();
    await db().application.create({
      data: {
        id: appId,
        orgId: profile.orgId,
        jobId: job.id,
        candidateId: profile.id,
        clientOrgId,
        source: 'applied',
        ownerRecruiterId: recruiter.id,
      },
    });

    // ── Candidate: from the application card to the conversation ──
    await candidate.goto(`${URLS.candidate}/account/applications`);
    await candidate.getByRole('link', { name: 'Message recruiter' }).click();
    await candidate
      .getByLabel('Message', { exact: true })
      .fill('Is the role open to people in Pune?');
    await candidate.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(candidate.getByText('Is the role open to people in Pune?')).toBeVisible();

    // ── Recruiter: reads and replies in the drawer ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}/pipeline?open=${appId}`);
    await expect(team.getByText('Is the role open to people in Pune?')).toBeVisible();
    await team.getByLabel('Message', { exact: true }).fill('Yes, hybrid from Pune works.');
    await team.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(team.getByText('Yes, hybrid from Pune works.', { exact: true })).toBeVisible();

    // ── Candidate: sees the reply ──
    await candidate.reload();
    await expect(
      candidate.getByText('Yes, hybrid from Pune works.', { exact: true }),
    ).toBeVisible();
    await expect(candidate.getByText('Kavya Nair')).toBeVisible();
  });
});
