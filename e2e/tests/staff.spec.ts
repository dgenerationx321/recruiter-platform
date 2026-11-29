import { expect, test } from '@playwright/test';
import { createUser, PASSWORD, totp, URLS } from '../support/stack';

test.describe('Internal workspace sign-in', () => {
  test('first sign-in walks through 2FA setup, then lands on the workspace', async ({ page }) => {
    const user = await createUser({ roleKey: 'recruiter', fullName: 'Kabir Malhotra', mfa: false });

    await page.goto(`${URLS.internal}/account/security`);
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fsecurity/);

    await page.getByLabel('Work email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Set up two-step verification' })).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'QR code for your authenticator app' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Enter a setup key instead' }).click();
    const secret = (await page.locator('code').innerText()).replace(/\s/g, '');
    await page.getByLabel('Code from your authenticator app').fill(totp(secret));

    // Returns to the page that was asked for.
    await expect(page).toHaveURL(`${URLS.internal}/account/security`);
    await expect(page.getByRole('heading', { name: 'Account security' })).toBeVisible();
    await expect(page.getByText('This device')).toBeVisible();
  });

  test('wrong password shows one generic error and keeps the email', async ({ page }) => {
    const user = await createUser({ roleKey: 'screener' });
    await page.goto(`${URLS.internal}/login`);
    await page.getByLabel('Work email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      'Email or password is incorrect',
    );
    await expect(page.getByLabel('Work email')).toHaveValue(user.email);
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  });

  test('field validation runs before calling the API', async ({ page }) => {
    await page.goto(`${URLS.internal}/login`);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Enter your work email')).toBeVisible();
    await expect(page.getByText('Enter your password')).toBeVisible();
    await expect(page.getByLabel('Work email')).toHaveAttribute('aria-invalid', 'true');
  });

  test('returning user signs in with a code, then signs out', async ({ page }) => {
    const user = await createUser({ roleKey: 'team_lead', fullName: 'Ananya Rao' });
    await page.goto(`${URLS.internal}/login`);
    await page.getByLabel('Work email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'Two-step verification' })).toBeVisible();
    await page.getByLabel('Verification code').fill(totp(user.totpSecret as string));

    await expect(
      page.getByRole('heading', { name: /Good (morning|afternoon|evening), Ananya/ }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByText('Team lead', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto(`${URLS.internal}/`);
    await expect(page).toHaveURL(/\/login/);
  });

  test('admins can switch candidate SMS sign-in on and off', async ({ page }) => {
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await page.goto(`${URLS.internal}/login`);
    await page.getByLabel('Work email').fill(admin.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Verification code').fill(totp(admin.totpSecret as string));

    await page.getByRole('link', { name: 'Admin' }).click();
    await page
      .getByRole('navigation', { name: 'Admin' })
      .getByRole('link', { name: 'Sign-in methods' })
      .click();
    await expect(page.getByRole('heading', { name: 'Sign-in methods' })).toBeVisible();

    const sms = page.getByRole('switch', { name: /SMS code/ });
    const email = page.getByRole('switch', { name: /Email code/ });
    await expect(email).toBeChecked();
    // Only one method on: it cannot be switched off.
    if (!(await sms.isChecked())) await expect(email).toBeDisabled();

    await sms.click();
    await expect(page.getByText('Candidate sign-in methods saved')).toBeVisible();
    await expect(sms).toBeChecked();
    await expect(email).toBeEnabled();

    const methods = await (await fetch(`${URLS.api}/public/auth/methods`)).json();
    expect(methods).toEqual({ candidate: { smsOtp: true, emailOtp: true } });

    await sms.click();
    await expect(sms).not.toBeChecked();
  });

  test('a recruiter does not see admin settings', async ({ page }) => {
    const user = await createUser({ roleKey: 'recruiter' });
    await page.goto(`${URLS.internal}/login`);
    await page.getByLabel('Work email').fill(user.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Verification code').fill(totp(user.totpSecret as string));
    await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  });
});

test.describe('Client portal sign-in', () => {
  test('client users sign in to their own portal only', async ({ page }) => {
    const client = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      fullName: 'Amit Verma',
    });

    // Staff portal refuses client accounts with the same generic message.
    await page.goto(`${URLS.internal}/login`);
    await page.getByLabel('Work email').fill(client.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      'Email or password is incorrect',
    );

    await page.goto(`${URLS.client}/login`);
    await expect(page.getByRole('heading', { name: 'Sign in to the client portal' })).toBeVisible();
    await page.getByLabel('Work email').fill(client.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Verification code').fill(totp(client.totpSecret as string, 1));
    await expect(
      page.getByRole('heading', { name: /Good (morning|afternoon|evening), Amit/ }),
    ).toBeVisible();
    await expect(page.getByRole('main').getByText('Client admin')).toBeVisible();
  });
});

test.describe('One session, three portals', () => {
  test('each portal only treats its own kind of account as signed in', async ({ page }) => {
    const client = await createUser({
      roleKey: 'client_admin',
      userType: 'client',
      fullName: 'Amit Verma',
    });
    await page.goto(`${URLS.client}/login`);
    await page.getByLabel('Work email').fill(client.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Verification code').fill(totp(client.totpSecret as string));
    await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();

    // Same browser, staff workspace: the client session is not accepted there.
    await page.goto(`${URLS.internal}/`);
    await expect(
      page.getByRole('heading', { name: 'This page is for a different account' }),
    ).toBeVisible();
    await expect(page.getByText(/signed in as Amit Verma on the client portal/)).toBeVisible();

    // Candidate site: the visitor is not a signed-in candidate.
    await page.goto(`${URLS.candidate}/`);
    const account = page.getByRole('navigation', { name: 'Account' });
    await expect(account.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(account.getByRole('link', { name: 'My account' })).toHaveCount(0);

    await page.goto(`${URLS.internal}/`);
    await page.getByRole('button', { name: 'Sign out and continue' }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
