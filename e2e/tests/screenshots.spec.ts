import { expect, type Page, test } from '@playwright/test';
import { createUser, PASSWORD, setCandidateMethods, totp, URLS } from '../support/stack';

/**
 * Design review captures: every auth screen at phone, tablet and desktop widths, saved to
 * e2e/screenshots (git-ignored). Run with `pnpm --filter @recruit/e2e screenshots`.
 */
const WIDTHS = [
  { name: 'mobile', width: 360, height: 780 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function shoot(page: Page, name: string) {
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(250);
    // No horizontal scrolling at any width.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${name} overflows at ${size.width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/${name}-${size.name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test('capture auth screens', async ({ page }) => {
  test.setTimeout(240_000);
  await setCandidateMethods({ smsOtp: true, emailOtp: true });

  await page.goto(`${URLS.internal}/login`);
  await shoot(page, 'internal-login');

  await page.getByRole('button', { name: 'Continue' }).click();
  await shoot(page, 'internal-login-errors');

  const fresh = await createUser({ roleKey: 'recruiter', mfa: false });
  await page.getByLabel('Work email').fill(fresh.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  await shoot(page, 'internal-2fa-setup');

  const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
  await page.context().clearCookies();
  await page.goto(`${URLS.internal}/login`);
  await page.getByLabel('Work email').fill(admin.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  await shoot(page, 'internal-2fa-code');
  await page.getByLabel('Verification code').fill(totp(admin.totpSecret as string));
  await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
  await shoot(page, 'internal-home');

  await page.goto(`${URLS.internal}/account/security`);
  await expect(page.getByText('This device')).toBeVisible();
  await shoot(page, 'internal-account-security');

  await page.goto(`${URLS.internal}/admin/settings/sign-in`);
  await expect(page.getByRole('switch', { name: /SMS code/ })).toBeVisible();
  await shoot(page, 'internal-sign-in-methods');

  await page.goto(`${URLS.internal}/forgot-password`);
  await shoot(page, 'internal-forgot-password');

  await page.goto(`${URLS.client}/login`);
  await shoot(page, 'client-login');

  await page.goto(`${URLS.candidate}/`);
  await shoot(page, 'candidate-home');

  await page.goto(`${URLS.candidate}/login`);
  await expect(page.getByRole('tab', { name: 'Mobile' })).toBeVisible();
  await shoot(page, 'candidate-login');

  await page.getByRole('tab', { name: 'Email' }).click();
  await page.getByLabel('Email address').fill(`shots.${Date.now()}@example.com`);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code' })).toBeVisible();
  await shoot(page, 'candidate-code');

  await setCandidateMethods({ smsOtp: false, emailOtp: true });
});
