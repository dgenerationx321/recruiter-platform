import { expect, type Page, test } from '@playwright/test';
import { createClient, createUser, signInThroughUi, URLS } from '../support/stack';

/** Picks an option from a SearchCombobox: type, then choose the exact match. */
async function pick(page: Page, label: string | RegExp, text: string, option = text) {
  const input = page.getByRole('combobox', { name: label });
  await input.fill(text);
  await page
    .getByRole('option', { name: new RegExp(`^${option}`) })
    .first()
    .click();
}

async function fillRequisition(page: Page, title: string) {
  await page.getByLabel('Job title').fill(title);
  await page.getByLabel('Openings').fill('2');
  await page.getByRole('radio', { name: 'Hybrid' }).check({ force: true });
  const editor = page.getByRole('textbox', { name: 'Job description' });
  await editor.click();
  await editor.pressSequentially(
    'Build and run payment APIs in Java and Spring Boot for a fintech platform used across India.',
  );
  await page.getByLabel('Minimum experience').fill('4');
  await page.getByLabel('Maximum experience').fill('8');
  await page.getByLabel('Minimum annual ctc').fill('18');
  await page.getByLabel('Maximum annual ctc').fill('28');
  await pick(page, 'Skills', 'Java');
  await pick(page, 'Skills', 'Spring', 'Spring Boot');
  await pick(page, 'Cities', 'Pune');
}

test.describe('Jobs', () => {
  test('client posts a job, our admin approves it and assigns a recruiter', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const run = Date.now().toString(36);
    const clientId = await createClient(`Orion Fintech ${run}`);
    const manager = await createUser({
      roleKey: 'hiring_manager',
      userType: 'client',
      orgId: clientId,
      fullName: 'Kavya Rao',
    });
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await createUser({ roleKey: 'recruiter', fullName: `Rohan Iyer ${run}` });

    // ── Client portal: write and submit the requisition ──
    await signInThroughUi(page, URLS.client, manager);
    await page.getByRole('navigation').getByRole('link', { name: 'Jobs' }).first().click();
    await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await page.getByRole('link', { name: 'New job' }).first().click();

    // Submitting an empty form explains what is missing, next to each field.
    await page.getByRole('button', { name: 'Submit for approval' }).first().click();
    await expect(page.getByText('Some details need attention')).toBeVisible();
    await expect(page.getByText('Add at least one skill')).toBeVisible();

    const title = `Senior Java Developer ${run}`;
    await fillRequisition(page, title);
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.getByLabel('Question', { exact: true }).fill('Can you join within 30 days?');
    await page.getByText('Knockout question').click();
    await page.getByRole('button', { name: 'Submit for approval' }).first().click();

    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Waiting for approval')).toBeVisible();
    await expect(page.getByText('Pending approval').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);

    // ── Workspace: approve from the queue and assign ──
    const staff = await browser.newPage();
    await signInThroughUi(staff, URLS.internal, admin);
    await staff.goto(`${URLS.internal}/jobs/approvals`);
    const card = staff.getByRole('listitem').filter({ hasText: title });
    await expect(card.getByText('From client')).toBeVisible();
    await card.getByRole('link', { name: 'Review' }).click();
    await expect(staff.getByRole('heading', { name: title })).toBeVisible();
    await staff.getByRole('button', { name: 'Approve and publish' }).click();
    await staff.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
    await expect(staff.getByText('Approved. The job is live.')).toBeVisible();
    await expect(staff.getByText('Approved and published')).toBeVisible();

    await staff.getByRole('button', { name: 'Assign' }).click();
    const dialog = staff.getByRole('dialog');
    await pick(staff, 'Add a recruiter', `Rohan Iyer ${run}`);
    await dialog.getByRole('button', { name: 'Save team' }).click();
    await expect(staff.getByText('Team updated')).toBeVisible();
    await expect(staff.getByText(`Rohan Iyer ${run}`).first()).toBeVisible();

    // The client sees it live.
    await page.reload();
    await expect(page.getByText('Live').first()).toBeVisible();
    await staff.close();
  });

  test('an internal draft is saved, edited and withdrawn', async ({ page }) => {
    test.setTimeout(120_000);
    const run = Date.now().toString(36);
    await createClient(`Nimbus Retail ${run}`);
    const admin = await createUser({ roleKey: 'super_admin', fullName: 'Aarav Mehta' });
    await signInThroughUi(page, URLS.internal, admin);

    await page.goto(`${URLS.internal}/jobs/new`);
    await pick(page, 'Client', `Nimbus Retail ${run}`);
    const title = `Store Operations Manager ${run}`;
    await fillRequisition(page, title);
    await page.getByLabel('Priority').selectOption('urgent');
    await page.getByRole('button', { name: 'Save draft' }).first().click();
    await expect(page.getByText('Draft saved')).toBeVisible();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Urgent')).toBeVisible();

    // Edit keeps what was entered.
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.getByLabel('Job title')).toHaveValue(title);
    await expect(page.getByLabel('Selected skills').getByText('Spring Boot')).toBeVisible();
    await page.getByLabel('Openings').fill('3');
    await page.getByRole('button', { name: 'Save draft' }).first().click();
    await expect(page.getByText('Changes saved')).toBeVisible();
    await expect(page.getByText('3', { exact: true }).first()).toBeVisible();

    // Withdraw from the menu with a reason.
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Withdraw job' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close job' }).click();
    await expect(dialog.getByText('Choose why the job is closing')).toBeVisible();
    await dialog.getByLabel('Reason').selectOption({ label: 'Position cancelled' });
    await dialog.getByRole('button', { name: 'Close job' }).click();
    await expect(page.getByText('Job closed')).toBeVisible();
    await expect(page.getByText('Cancelled').first()).toBeVisible();
    await expect(page.getByText('Position cancelled')).toBeVisible();
  });
});
