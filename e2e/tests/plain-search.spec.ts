import { expect, test } from '@playwright/test';
import { createUser, signInThroughUi, URLS } from '../support/stack';

test('a recruiter describes who they need and the filters fill in', async ({ page }) => {
  const recruiter = await createUser({ roleKey: 'recruiter', fullName: 'Tara Sen' });
  await signInThroughUi(page, URLS.internal, recruiter);
  await page.goto(`${URLS.internal}/candidates`);
  await page
    .getByLabel('Describe who you need')
    .fill('Java devs in Pune, 3–5 yrs, notice under 30 days');
  await page.getByRole('button', { name: 'Fill filters' }).click();
  const understood = page.locator('#plain-search-result');
  await expect(understood.getByText('Java', { exact: true })).toBeVisible();
  await expect(understood.getByText('3–5 years')).toBeVisible();
  await expect(understood.getByText('Notice up to 30 days')).toBeVisible();
  await expect(page.getByRole('heading', { name: /candidates?$/ })).toBeVisible();
});
