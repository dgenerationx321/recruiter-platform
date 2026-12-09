import { expect, test } from '@playwright/test';
import { setCandidateMethods, URLS, waitForMail } from '../support/stack';

test.describe('Candidate sign-in', () => {
  test.afterEach(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('email code sign-in creates the account and opens it', async ({ page }) => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
    const email = `riya.${Date.now()}@example.com`;

    await page.goto(`${URLS.candidate}/`);
    await page.getByRole('link', { name: 'Create your profile' }).click();

    // Only email is enabled, so there is no channel switcher.
    await expect(page.getByRole('tab')).toHaveCount(0);
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();

    await expect(page.getByRole('heading', { name: 'Enter the code' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText(/Resend in 0:\d\d/)).toBeVisible();

    const subject = await waitForMail(email);
    const code = subject.slice(0, 6);
    await page.getByLabel('6-digit code').fill(code);

    await expect(page).toHaveURL(`${URLS.candidate}/account`);
    await expect(page.getByRole('heading', { name: 'Start with your resume' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('a wrong code says how many attempts are left', async ({ page }) => {
    const email = `wrong.${Date.now()}@example.com`;
    await page.goto(`${URLS.candidate}/login`);
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    const code = (await waitForMail(email)).slice(0, 6);
    await page.getByLabel('6-digit code').fill(code === '000000' ? '111111' : '000000');
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      'That code is not correct. 4 attempts left.',
    );
  });

  test('offers mobile and email when an admin has enabled SMS', async ({ page }) => {
    await setCandidateMethods({ smsOtp: true, emailOtp: true });
    await page.goto(`${URLS.candidate}/login`);
    await expect(page.getByRole('tab', { name: 'Mobile' })).toBeVisible();
    await expect(page.getByLabel('Mobile number')).toBeVisible();

    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(page.getByText('Enter a 10-digit Indian mobile number')).toBeVisible();

    await page.getByRole('tab', { name: 'Email' }).click();
    await expect(page.getByLabel('Email address')).toBeVisible();
  });

  test('the account page needs a session', async ({ page }) => {
    await page.goto(`${URLS.candidate}/account`);
    await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
  });
});
