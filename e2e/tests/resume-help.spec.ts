import { expect, test } from '@playwright/test';
import {
  createLiveJob,
  createUser,
  setCandidateMethods,
  URLS,
  waitForMail,
} from '../support/stack';

test.describe('Resume help', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a candidate checks their profile against a job and gets suggestions', async ({ page }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Kavya Nair' });
    const title = `Java Developer ${run}`;
    const job = await createLiveJob({
      title,
      clientName: `Orbit ${run}`,
      recruiterId: recruiter.id,
    });

    const email = `rahul.${run}@example.com`;
    await page.goto(`${URLS.candidate}/login`);
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('6-digit code').fill((await waitForMail(email)).slice(0, 6));
    await expect(page).toHaveURL(`${URLS.candidate}/account`);

    await page.goto(`${URLS.candidate}/jobs/${job.slug}`);
    await page.getByRole('link', { name: 'How well does my profile match this job?' }).click();
    await expect(page.getByRole('heading', { name: 'Resume help' })).toBeVisible();
    await page.getByRole('button', { name: `Check my profile for ${title}` }).click();

    // The worker counts the match and writes the suggestions (built-in when AI is off).
    await expect(page.getByRole('heading', { name: 'Suggested summary' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('meter', { name: 'Skills match' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    await expect(page.getByText('Java (must-have)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tips' })).toBeVisible();
  });
});
