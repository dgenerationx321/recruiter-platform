import { expect, type Page, test } from '@playwright/test';
import { textPdf } from '../support/pdf';
import { setCandidateMethods, URLS, waitForMail } from '../support/stack';

async function signUp(page: Page, email: string) {
  await page.goto(`${URLS.candidate}/login`);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  const code = (await waitForMail(email)).slice(0, 6);
  await page.getByLabel('6-digit code').fill(code);
  await expect(page).toHaveURL(`${URLS.candidate}/account`);
}

test.describe('Candidate portal profile', () => {
  test.beforeAll(async () => {
    await setCandidateMethods({ smsOtp: false, emailOtp: true });
  });

  test('a candidate uploads a resume, confirms what was read, edits and hides their profile', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const email = `meera.${run}@example.com`;
    // The parser title-cases names, so keep this one plain; the email makes the run unique.
    const name = 'Meera Pillai';
    await signUp(page, email);

    // ── An empty profile starts with the resume ──
    await expect(page.getByRole('heading', { name: 'Start with your resume' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await page.getByLabel('Resume file').setInputFiles({
      name: 'meera-cv.pdf',
      mimeType: 'application/pdf',
      buffer: textPdf([
        name.toUpperCase(),
        `${email} | Pune`,
        'Summary',
        '5 years of professional experience building data platforms in Python.',
        'Skills: Python, Kafka, Docker',
      ]),
    });

    // ── Read in the background; nothing reaches the profile until confirmed ──
    await expect(page.getByText('We have read your resume')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText('meera-cv.pdf')).toBeVisible();
    await expect(page.getByText('No skills yet.')).toBeVisible();
    await page.getByRole('link', { name: 'Review details' }).first().click();

    await expect(
      page.getByRole('heading', { name: 'Check the details from your resume' }),
    ).toBeVisible();
    // Details that fill a gap start ticked.
    const experience = page.getByRole('checkbox', { name: /Total experience/ });
    await expect(experience).toBeChecked();
    await expect(page.getByRole('checkbox', { name: /Python/ })).toBeChecked();
    // Untick one skill: it stays off the profile.
    await page.getByRole('checkbox', { name: /Docker/ }).uncheck();
    await page.getByRole('button', { name: /^Add \d+ items? to profile$/ }).click();

    await expect(page).toHaveURL(`${URLS.candidate}/account`);
    await expect(page.getByText('Your profile has been updated')).toBeVisible();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('5 yrs')).toBeVisible();
    const skills = page.getByRole('main').getByRole('listitem');
    await expect(skills.filter({ hasText: /^Python/ })).toHaveCount(1);
    await expect(skills.filter({ hasText: /^Docker/ })).toHaveCount(0);
    await expect(page.getByText('We have read your resume')).toHaveCount(0);

    // ── Visibility saves at once ──
    await page.getByRole('radio', { name: /Hidden/ }).check();
    await expect(page.getByText('Profile visibility: Hidden')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('radio', { name: /Hidden/ })).toBeChecked();

    // ── Edit by hand ──
    await page.getByRole('link', { name: 'Edit profile' }).click();
    await expect(page.getByRole('heading', { name: 'Edit your profile' })).toBeVisible();
    // Email and mobile are the sign-in, so the form does not offer them.
    await expect(page.getByLabel('Email')).toHaveCount(0);
    await page.getByLabel('Headline').fill('Data engineer, streaming');
    await page.getByLabel('Notice period (days)').fill('30');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile saved')).toBeVisible();
    await expect(page.getByText('Data engineer, streaming')).toBeVisible();
    await expect(page.getByText('30 days')).toBeVisible();

    // ── Sign-in settings live on their own tab ──
    await page.getByRole('link', { name: 'Sign-in and security' }).click();
    await expect(page.getByRole('heading', { name: 'Sign-in and security' })).toBeVisible();
  });
});
