import { expect, test } from '@playwright/test';
import { createUser, db, signInThroughUi, URLS } from '../support/stack';

test.describe('Integrations', () => {
  test('a super admin connects a CRM webhook for new leads', async ({ page }) => {
    const run = Date.now().toString(36);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Nisha Rao' });
    const name = `Enterbase ${run}`;

    await signInThroughUi(page, URLS.internal, admin);
    await page.goto(`${URLS.internal}/admin/integrations`);
    await expect(page.getByRole('heading', { name: 'Integrations' })).toBeVisible();
    await page.getByRole('button', { name: 'Add webhook' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add a webhook' });
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Address (URL)').fill(`https://crm.example.com/hooks/${run}`);
    // lead.created is picked by default; add conversions too.
    await dialog.getByRole('checkbox', { name: 'lead.converted' }).click();
    await dialog.getByRole('button', { name: 'Add webhook' }).click();

    const secret = page.getByLabel('Signing secret');
    await expect(secret).toHaveText(/^whsec_/);
    await page.getByRole('button', { name: 'I have stored it' }).click();
    await expect(secret).toBeHidden();

    const card = page.getByRole('listitem').filter({ hasText: name });
    await expect(card.getByText('lead.created')).toBeVisible();
    await expect(card.getByText('lead.converted')).toBeVisible();
    await expect(card.getByText('No deliveries yet')).toBeVisible();
    const row = await db().webhookEndpoint.findFirstOrThrow({ where: { name } });
    expect(row.events).toEqual(['lead.created', 'lead.converted']);

    await card.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete webhook' }).click();
    await expect(card).toBeHidden();
  });
});
