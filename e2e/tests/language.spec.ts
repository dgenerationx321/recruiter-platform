import { expect, test } from '@playwright/test';
import { URLS } from '../support/stack';

test.describe('Language', () => {
  test('a visitor switches the job board to Hindi and back', async ({ page }) => {
    await page.goto(URLS.candidate);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
    await expect(page.getByRole('search', { name: 'Search jobs' })).toBeVisible();

    await page.getByLabel('Language').selectOption('hi');
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi-IN');
    await expect(page.getByRole('search', { name: 'नौकरियाँ खोजें' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'खोजें' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'नौकरियाँ', exact: true })).toBeVisible();

    // The choice is remembered on the next visit.
    await page.goto(`${URLS.candidate}/jobs`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi-IN');

    await page.getByLabel('भाषा').selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
  });
});
