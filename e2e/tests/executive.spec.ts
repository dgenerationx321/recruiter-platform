import { expect, test } from '@playwright/test';
import { createUser, signInThroughUi, URLS } from '../support/stack';

test('a founder opens the business overview from reports', async ({ page }) => {
  const founder = await createUser({ roleKey: 'super_admin', fullName: 'Arjun Menon' });
  await signInThroughUi(page, URLS.internal, founder);
  await page.goto(`${URLS.internal}/reports`);
  await page.getByRole('link', { name: /Business overview/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Business overview' })).toBeVisible();
  await expect(page.getByText('Expected from joinings')).toBeVisible();
  await expect(page.getByText('Hires by month')).toBeVisible();
});
