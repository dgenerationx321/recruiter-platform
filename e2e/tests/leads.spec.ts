import { expect, test } from '@playwright/test';
import { createUser, signInThroughUi, URLS } from '../support/stack';

test.describe('BD leads', () => {
  test('an employer asks us to hire, and BD takes the lead and works it', async ({ browser }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    const company = `Saffron Retail ${run}`;

    const visitor = await browser.newPage();
    await visitor.goto(`${URLS.candidate}/hire`);
    await expect(visitor.getByRole('heading', { level: 1 })).toContainText('Hire the people');
    await visitor.getByRole('button', { name: 'Send' }).click();
    await expect(visitor.getByText('Enter the company name')).toBeVisible();
    await visitor.getByLabel('Company').fill(company);
    await visitor.getByLabel('Your name').fill('Dev Malhotra');
    await visitor.getByLabel('Work email').fill(`dev.${run}@saffron.example`);
    await visitor
      .getByLabel('Roles you are hiring for (optional)')
      .fill('Six store managers in Delhi NCR.');
    await visitor.getByRole('button', { name: 'Send' }).click();
    await expect(
      visitor.getByRole('heading', { name: 'Thanks, we have your details' }),
    ).toBeVisible();

    const bd = await createUser({ roleKey: 'bd', fullName: 'Isha Kapoor' });
    const page = await browser.newPage();
    await signInThroughUi(page, URLS.internal, bd);
    await page.getByRole('link', { name: 'Leads' }).first().click();
    await page.getByLabel('Search leads').fill(company);
    await page
      .getByRole('link', { name: new RegExp(company) })
      .first()
      .click();
    await expect(page.getByText('Six store managers in Delhi NCR.')).toBeVisible();
    await page.getByRole('button', { name: 'Take this lead' }).click();
    await expect(page.locator('#lead-owner')).toHaveText('Isha Kapoor');
    await page.getByLabel('Stage').selectOption('contacted');
    await expect(page.getByText('Moved to Contacted')).toBeVisible();
    await page.getByLabel('Add a note').fill('Spoke to Dev; sending a proposal.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByText('Spoke to Dev; sending a proposal.')).toBeVisible();
  });
});
