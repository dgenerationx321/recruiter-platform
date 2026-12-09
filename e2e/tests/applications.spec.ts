import { expect, type Page, test } from '@playwright/test';
import { textPdf } from '../support/pdf';
import {
  createLiveJob,
  createUser,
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

test.describe('Applications', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a candidate applies and a recruiter moves them through the pipeline', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const title = `Support Lead ${run}`;
    const job = await createLiveJob({
      title,
      clientName: `Nimbus ${run}`,
      recruiterId: recruiter.id,
    });
    const name = `Rohit Das ${run}`;

    // ── Candidate: a profile with a name and a resume, then one-step apply ──
    const candidate = await browser.newPage();
    await signUp(candidate, `rohit.${run}@example.com`);
    await candidate.getByLabel('Resume file').setInputFiles({
      name: 'rohit-cv.pdf',
      mimeType: 'application/pdf',
      buffer: textPdf(['ROHIT DAS', 'Support lead with 6 years of experience.']),
    });
    await expect(candidate.getByText('rohit-cv.pdf')).toBeVisible();
    await candidate.getByRole('link', { name: 'Edit profile' }).click();
    await candidate.getByLabel('Full name').fill(name);
    await candidate.getByRole('button', { name: 'Save profile' }).click();
    await expect(candidate.getByText('Profile saved')).toBeVisible();

    await candidate.goto(`${URLS.candidate}/jobs/${job.slug}`);
    await candidate.getByRole('link', { name: 'Apply now' }).first().click();
    await expect(candidate.getByRole('heading', { name: `Apply: ${title}` })).toBeVisible();
    await expect(candidate.getByText(name)).toBeVisible();
    // The required question must be answered.
    await candidate.getByRole('button', { name: 'Send application' }).click();
    await expect(candidate.getByText('Answer this question')).toBeVisible();
    await candidate.getByRole('radio', { name: 'Yes' }).check();
    await candidate.getByRole('button', { name: 'Send application' }).click();
    await expect(candidate.getByRole('heading', { name: 'Application sent' })).toBeVisible();

    await candidate.getByRole('link', { name: 'Track your applications' }).click();
    await expect(candidate.getByRole('heading', { name: 'Your applications' })).toBeVisible();
    const item = candidate.getByRole('article').filter({ hasText: title });
    await expect(item.getByText('Applied', { exact: true }).first()).toBeVisible();
    // The job page now says so instead of offering a second apply.
    await candidate.goto(`${URLS.candidate}/jobs/${job.slug}`);
    await expect(candidate.getByRole('link', { name: /Applied · Applied/ }).first()).toBeVisible();

    // ── Recruiter: the pipeline for the job ──
    const team = await browser.newPage();
    await signInThroughUi(team, URLS.internal, recruiter);
    await team.goto(`${URLS.internal}/jobs/${job.id}`);
    await team.getByRole('main').getByRole('link', { name: 'Candidates' }).click();
    await expect(team).toHaveURL(`${URLS.internal}/jobs/${job.id}/pipeline`);
    await expect(team.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    const newColumn = team.getByRole('region', { name: /^New, 1$/ });
    await expect(newColumn.getByRole('button', { name, exact: true })).toBeVisible();

    // Move with the keyboard-friendly menu instead of dragging.
    await team.getByRole('button', { name: `Actions for ${name}` }).click();
    await team.getByRole('menuitem', { name: 'Shortlisted' }).click();
    await expect(team.getByRole('region', { name: /^Shortlisted, 1$/ })).toBeVisible();

    // Open it: answers and history; then reject with a reason.
    await team.getByRole('button', { name, exact: true }).click();
    const drawer = team.getByRole('dialog', { name });
    await expect(drawer.getByText('Can you join within 30 days?')).toBeVisible();
    await expect(drawer.getByText('Moved to Shortlisted')).toBeVisible();
    await drawer.getByRole('button', { name: 'Reject' }).click();
    const confirm = team.getByRole('dialog', { name: 'Reject this application?' });
    await confirm.getByRole('button', { name: 'Reject' }).click();
    await expect(confirm.getByText('Pick a reason to continue')).toBeVisible();
    await confirm.getByLabel('Reason').selectOption({ index: 1 });
    await confirm.getByRole('button', { name: 'Reject' }).click();
    await expect(team.getByText('Rejected', { exact: true }).first()).toBeVisible();
    await team.keyboard.press('Escape');
    await team.getByRole('button', { name: /^Rejected\s*1$/ }).click();
    await expect(team.getByRole('button', { name: new RegExp(name) })).toBeVisible();

    // ── The candidate is not told at once ──
    await candidate.goto(`${URLS.candidate}/account/applications`);
    await expect(
      candidate.getByRole('article').filter({ hasText: title }).getByText('Under review').first(),
    ).toBeVisible();
  });
});
